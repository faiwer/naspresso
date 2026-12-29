import { z } from "zod";

/** The signed-in user. */
export const MeIo = z.object({
  id: z.number().int(),
  login: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  /** Bitfield; mirrors `Permissions` in `server/src/user/permissions.rs`. */
  permissions: z.number().int(),
});

export type Me = z.infer<typeof MeIo>;
