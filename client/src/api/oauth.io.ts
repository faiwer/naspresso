import { z } from "zod";

/** Mirrors `OAuthProvider` in `server/src/oauth/provider.rs`. */
export const OAuthProviderIdIo = z.enum([
  "google",
  "facebook",
  "x",
  "microsoft",
  "github",
]);

export type OAuthProviderId = z.infer<typeof OAuthProviderIdIo>;

export const OAuthProviderSettingsIo = z.object({
  provider: OAuthProviderIdIo,
  clientId: z.string(),
  clientSecret: z.string(),
  enabled: z.boolean(),
});

export type OAuthProviderSettings = z.infer<typeof OAuthProviderSettingsIo>;

/** A provider's account connected to the signed-in user. */
export const OAuthLinkIo = z.object({
  provider: OAuthProviderIdIo,
  providerUserId: z.string(),
  /** Like `displayName`, a snapshot from when it was connected. */
  email: z.string().nullable(),
  displayName: z.string().nullable(),
});

export type OAuthLink = z.infer<typeof OAuthLinkIo>;
