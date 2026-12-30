import { z } from "zod";

import { MeIo } from "./auth.io";

/** What an admin sees of a user. Dates are Unix milliseconds. */
export const UserIo = MeIo.extend({
  createdAt: z.number().int(),
  /** `null` when the user has never signed in. */
  lastLoginAt: z.number().int().nullable(),
});

export type User = z.infer<typeof UserIo>;

export type UserInput = {
  login: string;
  name: string;
  /** Blank means none. */
  email: string;
  /** Bitfield, like in {@link User}. */
  permissions: number;
  password: string;
};
