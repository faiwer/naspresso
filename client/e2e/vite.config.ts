import path from "node:path";

import { defineConfig, mergeConfig } from "vite";

import baseConfig from "../vite.config.ts";
import { CLIENT_PORT, RUN_DIR } from "./support/env.ts";

export default defineConfig((env) =>
  mergeConfig(baseConfig(env), {
    // The dev server wipes the default one, which would break a running test.
    cacheDir: path.join(RUN_DIR, "vite"),
    server: { host: "127.0.0.1", port: CLIENT_PORT, strictPort: true },
  }),
);
