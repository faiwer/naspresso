import { Pool, type QueryResultRow } from "pg";

import { DATABASE_URL } from "./env";

/** Runs a query with `$1`-style parameters and returns the rows. */
export const query = async <Row extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<Row[]> => (await pool.query<Row>(sql, params)).rows;

/** Empties every table, except the list of applied migrations. */
export const resetDatabase = async (): Promise<void> => {
  const tables = await query<{ name: string }>(
    `SELECT quote_ident(tablename) AS name
     FROM pg_tables
     WHERE schemaname = 'public' AND tablename <> '_sqlx_migrations'`,
  );
  const names = tables.map(({ name }) => name).join(", ");
  await query(`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
};

// `allowExitOnIdle` lets the process end without closing the pool.
const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 2,
  allowExitOnIdle: true,
});
