import { argon2Sync, randomBytes } from "node:crypto";

import { makeId } from "../support/crypto";
import { query } from "../support/db";

type SeedUserOptions = {
  /** {@link Permissions}, combined with `|`. Default: a regular user. */
  permissions?: number;
};

export type SeededUser = {
  id: number;
  login: string;
  name: string;
  email: string;
  password: string;
};

/** Creates a user with a unique login, name and email. */
export const seedUser = async ({
  permissions = Permissions.SIGN_IN,
}: SeedUserOptions = {}): Promise<SeededUser> => {
  const id = makeId();
  const user = {
    login: `user-${id}`,
    name: `User ${id}`,
    email: `user-${id}@example.test`,
  };
  const [row] = await query<{ id: number }>(
    `INSERT INTO users (login, name, email, password_hash, permissions)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [user.login, user.name, user.email, PASSWORD_HASH, permissions],
  );
  return { ...user, id: row.id, password: PASSWORD };
};

/** Mirrors `server/src/user/permissions.rs`. */
export const Permissions = {
  /** A user without it is disabled. */
  SIGN_IN: 1,
  MANAGE_USERS: 2,
  MANAGE_SETTINGS: 4,
};

const PASSWORD = "correct horse battery";

/** An Argon2id string like the one from `server/src/user/password.rs`. */
const hashPassword = (password: string): string => {
  const memory = 19_456;
  const passes = 2;
  const parallelism = 1;
  const salt = randomBytes(16);
  const hash = argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: 32,
  });
  const params = `m=${memory},t=${passes},p=${parallelism}`;
  return `$argon2id$v=19$${params}$${toBase64(salt)}$${toBase64(hash)}`;
};

const toBase64 = (bytes: Buffer): string =>
  bytes.toString("base64").replaceAll("=", "");

// Hashing is slow by design, so all the users share one.
const PASSWORD_HASH = hashPassword(PASSWORD);
