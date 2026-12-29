import { tmpdir } from "node:os";
import path from "node:path";

// None of the ports is used in development, so both can run at once.
export const CLIENT_PORT = 5901;
export const SERVER_PORT = 3901;
/** For the fake OAuth provider. */
export const OAUTH_PORT = 3902;

export const CLIENT_URL = `http://127.0.0.1:${CLIENT_PORT}`;
export const SERVER_URL = `http://127.0.0.1:${SERVER_PORT}`;
export const OAUTH_URL = `http://127.0.0.1:${OAUTH_PORT}`;

/** Emptied before every run. */
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  "postgres://naspresso:naspresso@127.0.0.1:5433/naspresso_e2e";

/** The same folder in every process of a run, unlike `mkdtemp`. */
export const RUN_DIR = path.join(tmpdir(), "naspresso-e2e");
/** What the server serves. Emptied before every run. */
export const STORAGE_DIR = path.join(RUN_DIR, "storage");
/** Previews. Emptied before every run. */
export const CACHE_DIR = path.join(RUN_DIR, "cache");

/**
 * A `chrome-headless-shell` to use instead of Playwright's own Chromium. It runs
 * as a single process, which works inside a sandbox.
 */
export const CHROMIUM_PATH = process.env.E2E_CHROMIUM_PATH;

if (!new URL(DATABASE_URL).pathname.endsWith("_e2e")) {
  throw new Error(
    "E2E tests wipe their database, so its name must end with `_e2e`",
  );
}
