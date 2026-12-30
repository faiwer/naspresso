-- Databases made with `createdb` don't have it.
CREATE EXTENSION IF NOT EXISTS postgis;

-- The same names as `media::Hdr` has in the API.
CREATE TYPE hdr AS ENUM ('none', 'unknown', 'gain_map', 'pq', 'hlg', 'fake');

CREATE TABLE dirs (
    id        int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- NULL only for the root.
    parent_id int  REFERENCES dirs(id) ON DELETE CASCADE,
    -- `/photos/paris`; `/` for the root. "C" lets the unique index serve
    -- `starts_with(path, '/photos/')`.
    path      text COLLATE "C" NOT NULL UNIQUE,
    CHECK ((parent_id IS NULL) = (path = '/'))
);

CREATE INDEX dirs_parent_id_idx ON dirs (parent_id);

CREATE TABLE files (
    id          int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dir_id      int         NOT NULL REFERENCES dirs(id) ON DELETE CASCADE,
    name        text        NOT NULL,
    size        bigint      NOT NULL,
    mime        text        NOT NULL,
    modified_at timestamptz NOT NULL,
    -- NULL when the filesystem doesn't record it.
    created_at  timestamptz,
    -- These four are NULL for non-images.
    width       int,
    height      int,
    hdr         hdr,
    animated    boolean,
    -- The camera's local time; its time zone isn't known.
    taken_at    timestamp,
    -- NULL when there's no position, or it was too costly to read.
    geo         geometry(Point, 4326),
    -- `geo` in Web Mercator metres. Latitude is clamped to where the square
    -- world ends, because the projection is infinite at the poles.
    mercator    geometry(Point, 3857) GENERATED ALWAYS AS (
        ST_Transform(
            ST_SetSRID(
                ST_MakePoint(
                    ST_X(geo),
                    GREATEST(LEAST(ST_Y(geo), 85.05112877980659), -85.05112877980659)
                ),
                4326
            ),
            3857
        )
    ) STORED,
    UNIQUE (dir_id, name)
);

CREATE INDEX files_mercator_idx ON files USING gist (mercator);

-- How many photos each XYZ tile has, for z 3 to 17. Maintained by triggers on
-- `files`; never write to it directly. Empty tiles have no row.
CREATE TABLE geo_clusters (
    z       smallint NOT NULL,
    x       int      NOT NULL,
    y       int      NOT NULL,
    -- No CHECK (count > 0): the triggers upsert negative changes, and a CHECK
    -- sees the proposed row before the conflict is resolved.
    count   int      NOT NULL,
    -- Sums of whole Mercator metres. Divided by `count`, the average position.
    sum_x_m bigint   NOT NULL,
    sum_y_m bigint   NOT NULL,
    PRIMARY KEY (z, x, y)
);

-- The tile column holding `x_m` at `zoom`.
CREATE FUNCTION mercator_tile_x(x_m float8, zoom int) RETURNS int
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT LEAST(
        GREATEST(floor((0.5 + x_m / 40075016.685578488) * (1 << zoom)), 0),
        (1 << zoom) - 1
    )::int
$$;

-- The tile row holding `y_m` at `zoom`. Rows count south, metres north.
CREATE FUNCTION mercator_tile_y(y_m float8, zoom int) RETURNS int
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT LEAST(
        GREATEST(floor((0.5 - y_m / 40075016.685578488) * (1 << zoom)), 0),
        (1 << zoom) - 1
    )::int
$$;

-- Takes the `removed` points out of their tiles and puts the `added` ones in.
CREATE FUNCTION geo_clusters_apply(removed geometry[], added geometry[])
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO geo_clusters AS cluster (z, x, y, count, sum_x_m, sum_y_m)
    SELECT
        zoom,
        mercator_tile_x(ST_X(change.point_m), zoom),
        mercator_tile_y(ST_Y(change.point_m), zoom),
        sum(change.delta)::int,
        sum(change.delta * round(ST_X(change.point_m))::bigint)::bigint,
        sum(change.delta * round(ST_Y(change.point_m))::bigint)::bigint
    FROM (
        SELECT point_m, -1 AS delta FROM unnest(removed) AS old_point(point_m)
        UNION ALL
        SELECT point_m, 1 FROM unnest(added) AS new_point(point_m)
    ) AS change
    CROSS JOIN generate_series(3, 17) AS zoom
    WHERE change.point_m IS NOT NULL
    GROUP BY 1, 2, 3
    -- One order for everybody, so concurrent changes can't deadlock.
    ORDER BY 1, 2, 3
    ON CONFLICT (z, x, y) DO UPDATE SET
        count   = cluster.count + excluded.count,
        sum_x_m = cluster.sum_x_m + excluded.sum_x_m,
        sum_y_m = cluster.sum_y_m + excluded.sum_y_m;

    DELETE FROM geo_clusters AS cluster
    USING (
        SELECT DISTINCT
            zoom,
            mercator_tile_x(ST_X(point_m), zoom) AS x,
            mercator_tile_y(ST_Y(point_m), zoom) AS y
        FROM unnest(removed) AS old_point(point_m)
        CROSS JOIN generate_series(3, 17) AS zoom
        WHERE point_m IS NOT NULL
    ) AS touched
    WHERE cluster.z = touched.zoom
      AND cluster.x = touched.x
      AND cluster.y = touched.y
      AND cluster.count = 0;
END;
$$;

CREATE FUNCTION files_update_geo_clusters() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    removed geometry[];
    added   geometry[];
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT array_agg(mercator) INTO added
        FROM new_files WHERE mercator IS NOT NULL;
    ELSIF TG_OP = 'DELETE' THEN
        SELECT array_agg(mercator) INTO removed
        FROM old_files WHERE mercator IS NOT NULL;
    ELSE
        SELECT array_agg(old_files.mercator), array_agg(new_files.mercator)
        INTO removed, added
        FROM old_files JOIN new_files USING (id)
        WHERE old_files.mercator IS DISTINCT FROM new_files.mercator;
    END IF;

    PERFORM geo_clusters_apply(removed, added);
    RETURN NULL;
END;
$$;

-- Three triggers, because one with transition tables can't serve many events.
CREATE TRIGGER files_insert_geo_clusters_trg
AFTER INSERT ON files REFERENCING NEW TABLE AS new_files
FOR EACH STATEMENT EXECUTE FUNCTION files_update_geo_clusters();

CREATE TRIGGER files_update_geo_clusters_trg
AFTER UPDATE ON files REFERENCING OLD TABLE AS old_files NEW TABLE AS new_files
FOR EACH STATEMENT EXECUTE FUNCTION files_update_geo_clusters();

CREATE TRIGGER files_delete_geo_clusters_trg
AFTER DELETE ON files REFERENCING OLD TABLE AS old_files
FOR EACH STATEMENT EXECUTE FUNCTION files_update_geo_clusters();
