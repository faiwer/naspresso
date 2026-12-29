import { MeIo, type Me } from "./auth.io";
import { apiGet, apiPost, apiPostVoid, type ApiRequestOptions } from "./core";

/** `GET /auth/me`: the signed-in user, or `null` when nobody is. */
export const getMe = (options: ApiRequestOptions = {}): Promise<Me | null> =>
  apiGet("/auth/me", MeIo.nullable(), options);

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
