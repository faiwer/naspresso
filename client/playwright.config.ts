import { mkdirSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

import {
  CACHE_DIR,
  CHROMIUM_PATH,
  CLIENT_PORT,
  CLIENT_URL,
  SERVER_PORT,
  SERVER_URL,
  STORAGE_DIR,
} from "./e2e/support/env";
import { serverEnv } from "./e2e/support/serverEnv";

// The server refuses to start without its storage.
mkdirSync(STORAGE_DIR, { recursive: true });
mkdirSync(CACHE_DIR, { recursive: true });

export default defineConfig({
  testDir: "./e2e/specs",
  globalSetup: "./e2e/support/globalSetup.ts",
  // The tests share one database and one server.
  workers: 1,
  forbidOnly: process.env.CI != null,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: CLIENT_URL,
    locale: "en-GB",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: CHROMIUM_PATH
          ? {
              executablePath: CHROMIUM_PATH,
              args: ["--single-process", "--no-zygote", "--disable-gpu"],
            }
          : {},
      },
    },
  ],
  webServer: [
    {
      name: "server",
      command: "cargo run --quiet",
      cwd: "../server",
      env: serverEnv,
      url: `${SERVER_URL}/health`,
      // A cold build takes minutes.
      timeout: 600_000,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      name: "client",
      command: "vite --config e2e/vite.config.ts",
      // Where the Vite proxy looks for the server.
      env: { HOST: "127.0.0.1", PORT: String(SERVER_PORT) },
      port: CLIENT_PORT,
      reuseExistingServer: false,
    },
  ],
});
