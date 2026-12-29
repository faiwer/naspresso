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
