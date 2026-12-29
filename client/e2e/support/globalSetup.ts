import { readdir, rm } from "node:fs/promises";
import path from "node:path";

import { resetDatabase } from "./db";
import { CACHE_DIR, STORAGE_DIR } from "./env";

/** Runs once the server is up, so the migrations are already applied. */
export default async (): Promise<void> => {
  await Promise.all([
    resetDatabase(),
    emptyDir(STORAGE_DIR),
    emptyDir(CACHE_DIR),
  ]);
};

/** Keeps the folder itself, because the server is using it. */
const emptyDir = async (dir: string): Promise<void> => {
  const names = await readdir(dir);
  await Promise.all(
    names.map((name) =>
      rm(path.join(dir, name), { recursive: true, force: true }),
    ),
  );
};
