import { MeIo, type Me, type MeUpdate } from "./auth.io";
import {
  apiGet,
  apiPatch,
  apiPost,
  apiPostVoid,
  type ApiRequestOptions,
} from "./core";

/** `GET /auth/me`: the signed-in user, or `null` when nobody is. */
export const getMe = (options: ApiRequestOptions = {}): Promise<Me | null> =>
  apiGet("/auth/me", MeIo.nullable(), options);

/**
 * `PATCH /auth/me`: change the profile of the signed-in user. Rejects with a
 * `ValidationError` when a value is malformed or already taken.
 */
export const updateMe = (
  update: MeUpdate,
  options: ApiRequestOptions = {},
): Promise<Me> => apiPatch("/auth/me", MeIo, update, options);

/**
 * `POST /auth/me/password`: replace the password of the signed-in user. Rejects
 * with a `ValidationError` when `currentPassword` is wrong or `password`, the
 * new one, is too short.
 */
export const changePassword = (
  currentPassword: string,
  password: string,
  options: ApiRequestOptions = {},
): Promise<void> =>
  apiPostVoid("/auth/me/password", { currentPassword, password }, options);

/**
 * `POST /auth/login`: start a session and store it in a cookie. `identifier` is a
 * login or an email. A refusal is an `HttpError` whose `code` is
 * `"WrongCredentials"` or `"AccountDisabled"`.
 */
export const login = (
  identifier: string,
  password: string,
  options: ApiRequestOptions = {},
): Promise<Me> =>
  apiPost("/auth/login", MeIo, { identifier, password }, options);

/** `POST /auth/logout`: drop the session cookie. Resolves without a session too. */
export const logout = (options: ApiRequestOptions = {}): Promise<void> =>
  apiPostVoid("/auth/logout", {}, options);
