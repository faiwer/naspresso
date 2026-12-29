import type { Me } from "../../api/auth.io";

export const hasPermission = (me: Me, permission: Permission): boolean =>
  (me.permissions & permission) === permission;

/** Mirrors `Permissions` in `server/src/user/permissions.rs`. */
export const Permissions = {
  SIGN_IN: (1 << 0) as Permission,
  MANAGE_USERS: (1 << 1) as Permission,
  MANAGE_SETTINGS: (1 << 2) as Permission,
} as const;

/** One of {@link Permissions}, as opposed to the whole bitfield of a user. */
export type Permission = number & { [permission]: true };

declare const permission: unique symbol;
