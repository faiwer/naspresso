import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  type ApiRequestOptions,
} from "./core";
import { UserIo, type User, type UserInput } from "./users.io";

// All of these need `MANAGE_USERS`.

/** `GET /admin/users`: everybody, admins first, then the newest. */
export const getUsers = (options: ApiRequestOptions = {}): Promise<User[]> =>
  apiGet("/admin/users", UserIo.array(), options);

/**
 * `POST /admin/users`. Rejects with a `ValidationError` when a value is
 * malformed or already taken.
 */
export const createUser = (
  input: UserInput,
  options: ApiRequestOptions = {},
): Promise<User> => apiPost("/admin/users", UserIo, input, options);

/**
 * `PATCH /admin/users/{id}`: change the given fields. Rejects like
 * {@link createUser}, and also when admins take away their own access.
 */
export const updateUser = (
  id: number,
  update: Partial<UserInput>,
  options: ApiRequestOptions = {},
): Promise<User> => apiPatch(`/admin/users/${id}`, UserIo, update, options);

/** `DELETE /admin/users/{id}`. Admins can't delete themselves. */
export const deleteUser = (
  id: number,
  options: ApiRequestOptions = {},
): Promise<void> => apiDelete(`/admin/users/${id}`, options);
