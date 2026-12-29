import { randomInt } from "node:crypto";

import { query } from "../support/db";
import { OAUTH_CLIENT, type OAuthAccount } from "../support/fakeOAuth";
import type { SeededUser } from "./users";

/** The ones that the fake provider can stand in for. */
export type FakeProviderId = "google" | "github";

type SeedOAuthProviderOptions = {
  clientId?: string;
  clientSecret?: string;
  enabled?: boolean;
};

/**
 * Sets a provider up, with working credentials by default. The settings are
 * shared by the whole app, so the test needs the `oauth` fixture, which removes
 * them.
 */
export const seedOAuthProvider = async (
  provider: FakeProviderId,
  {
    clientId = OAUTH_CLIENT.id,
    clientSecret = OAUTH_CLIENT.secret,
    enabled = true,
  }: SeedOAuthProviderOptions = {},
): Promise<void> => {
  await query(
    `INSERT INTO oauth_provider_settings
       (provider, client_id, client_secret, enabled)
     VALUES ($1, $2, $3, $4)`,
    [provider, clientId, clientSecret, enabled],
  );
};

export const clearOAuthProviders = async (): Promise<void> => {
  await query("DELETE FROM oauth_provider_settings");
};

/** Connects the account to the user, as if they did it in the settings. */
export const seedOAuthLink = async (
  user: SeededUser,
  provider: FakeProviderId,
  account: OAuthAccount,
): Promise<void> => {
  await query(
    `INSERT INTO user_oauth_links
       (user_id, provider, provider_user_id, email, display_name)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, provider, account.id, account.email, account.name],
  );
};

/** A unique account at a provider. Nobody has connected it yet. */
export const makeOAuthAccount = (): OAuthAccount => {
  const id = String(randomInt(1e9, 1e12));
  return { id, name: `Account ${id}`, email: `account-${id}@example.test` };
};
