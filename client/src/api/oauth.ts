import { apiGet, apiPut, type ApiRequestOptions } from "./core";
import {
  OAuthProviderSettingsIo,
  type OAuthProviderId,
  type OAuthProviderSettings,
} from "./oauth.io";

/**
 * `GET /admin/oauth-providers`: the providers configured so far, secrets
 * included. Needs `MANAGE_SETTINGS`.
 */
export const getOAuthProviderSettings = (
  options: ApiRequestOptions = {},
): Promise<OAuthProviderSettings[]> =>
  apiGet("/admin/oauth-providers", OAuthProviderSettingsIo.array(), options);

/**
 * `PUT /admin/oauth-providers/{provider}`: create or replace the settings of a
 * provider. Rejects with a `ValidationError` when a credential is blank or too
 * long. Needs `MANAGE_SETTINGS`.
 */
export const saveOAuthProviderSettings = (
  provider: OAuthProviderId,
  settings: Omit<OAuthProviderSettings, "provider">,
  options: ApiRequestOptions = {},
): Promise<OAuthProviderSettings> =>
  apiPut(
    `/admin/oauth-providers/${provider}`,
    OAuthProviderSettingsIo,
    settings,
    options,
  );
