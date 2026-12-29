import {
  CACHE_DIR,
  CLIENT_URL,
  DATABASE_URL,
  OAUTH_PORT,
  SERVER_PORT,
  STORAGE_DIR,
} from "./env";

/**
 * Must have every variable of `Config::from_env` in `server/src/config.rs`,
 * because the server takes the missing ones from `server/.env`.
 */
export const serverEnv: Record<string, string> = {
  HOST: "127.0.0.1",
  PORT: String(SERVER_PORT),
  API_PREFIX: "/api",
  HTTPS: "false",
  PUBLIC_URL: CLIENT_URL,
  NPE_SEAL_KEY: Buffer.alloc(32, 1).toString("base64"),
  JWT_SECRET: Buffer.alloc(32, 2).toString("base64"),
  OAUTH_ENDPOINT_BASE: `http://127.0.0.1:${OAUTH_PORT}`,
  DATABASE_URL,
  DATABASE_MAX_CONNECTIONS: "5",
  STORAGE: STORAGE_DIR,
  CACHE: CACHE_DIR,
  // Fast and ugly.
  PREVIEW_QUALITY: "30",
  PREVIEW_SPEED: "10",
  PREVIEW_WORKERS: "2",
  RUST_LOG: "warn",
};
