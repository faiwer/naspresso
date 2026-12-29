import {
  apiDelete,
  apiGet,
  apiPut,
  buildApiUrl,
  type ApiRequestOptions,
} from "./core";
import {
  OAuthLinkIo,
  OAuthProviderIdIo,
  OAuthProviderSettingsIo,
  type OAuthLink,
  type OAuthProviderId,
  type OAuthProviderSettings,
} from "./oauth.io";

/** `GET /oauth/providers`: the enabled ones. Works without a session too. */
export const getOAuthProviders = (
  options: ApiRequestOptions = {},
): Promise<OAuthProviderId[]> =>
  apiGet("/oauth/providers", OAuthProviderIdIo.array(), options);

/** `GET /oauth/links`: the accounts connected to the signed-in user. */
export const getOAuthLinks = (
  options: ApiRequestOptions = {},
): Promise<OAuthLink[]> => apiGet("/oauth/links", OAuthLinkIo.array(), options);

/**
 * `DELETE /oauth/links/{provider}/{providerUserId}`: disconnect an account.
 * Resolves when it isn't connected too.
 */
export const deleteOAuthLink = (
  provider: OAuthProviderId,
  providerUserId: string,
  options: ApiRequestOptions = {},
): Promise<void> =>
  apiDelete(
    `/oauth/links/${provider}/${encodeURIComponent(providerUserId)}`,
    options,
  );

/**
 * Leaves the app for the provider's page, to connect an account to the signed-in
 * user. The browser comes back to the current URL with the outcome in the query;
 * see `OAuthReturnHandler`.
 */
export const startOAuthLink = (provider: OAuthProviderId): void => {
  const returnTo = location.pathname + location.search;
  location.assign(
    buildApiUrl(`/oauth/${provider}/start`, { intent: "link", returnTo }),
  );
};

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
