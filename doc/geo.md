# Photo map

The map shows photos grouped into clusters. A cluster is an XYZ tile with at least one photo in it. `y` counts south from the top of the world.

Both endpoints need a session, and every signed-in user sees every photo. They read the index in the database (`dirs`, `files` and `geo_clusters`), which can lag behind `STORAGE`. Encrypted files are never indexed.

`z` is from 3 to 25, and `x` and `y` are from 0 to `2^z - 1`. A cluster is 64 pixels wide on a map with 512-pixel tiles, so the client sends `floor(map zoom) + 3`. Bad parameters are a 400 with the code `BadRequest`.

## `GET /geo/clusters`

`GET /geo/clusters?z=8&min_x=120&min_y=80&max_x=160&max_y=103` returns the clusters of an area. The bounds are inclusive.

```json
[
  {
    "x": 129,
    "y": 88,
    "count": 8120,
    "lat": 48.85837,
    "lng": 2.29448,
    "cover": {
      "location": "/photos/paris",
      "name": "img.jpg",
      "width": 4032,
      "height": 3024,
      "has_preview": true
    }
  }
]
```

An area has at most 4,096 tiles, and its minimums can't be above its maximums. One across the 180° meridian takes two requests. Empty tiles are not returned, and the order is unspecified.

`lat` and `lng` are the average position of the photos in degrees, rounded to 5 decimals.

`cover` is any photo of the tile. `location` and `name` mean the same as in [`/storage/ls`](storage.md). `width` and `height` are upright pixels. All of it comes from the database, so the file may be gone. `has_preview` compares the cached bundle with the indexed modification time, without looking at the file. It's a hint for the load order.

For `z` up to 17 the counts are read from `geo_clusters`, which triggers on `files` keep up to date. Deeper, few photos are visible, and `files` are grouped on each request.

## `GET /geo/files`

`GET /geo/files?z=8&x=129&y=88&limit=30&cursor=…` returns one page of the photos in a cluster.

```json
{ "items": [], "next_cursor": null }
```

`limit` defaults to 30 and must be from 1 to 100. `items` are the same file objects as in [`/storage/ls`](storage.md), with `kind` set to `file`. A tile without photos is an empty page.

The newest photos come first. The date is `taken_at`, or the modification time in UTC without one. The database id breaks ties.

The database only picks the photos and their order. The rest is read from the files, as in a listing, including the extended attribute and its delayed write. A photo is skipped when it or its directory is gone, or when it's no longer an image.

So a page can have fewer than `limit` items, or none, and still not be the last one. **Stop when `next_cursor` is `null`, not on an empty page.** The cursor points at the last photo the database returned, even if it was skipped.
