import { test as base } from "@playwright/test";

import { clearOAuthProviders } from "../fixtures/oauth";
import { ConnectedAccounts } from "../models/ConnectedAccounts";
import { LoginForm } from "../models/LoginForm";
import { OAuthSettings } from "../models/OAuthSettings";
import { PasswordForm } from "../models/PasswordForm";
import { TopBar } from "../models/TopBar";
import { UsersSettings } from "../models/UsersSettings";
import { CHROMIUM_PATH } from "./env";
import { startFakeOAuth, type FakeOAuth } from "./fakeOAuth";

export { expect } from "@playwright/test";

// A single-process browser dies with its first context, so each test needs its
// own.
const baseTest = CHROMIUM_PATH
  ? base.extend({
      context: async ({ playwright }, use) => {
        const browser = await playwright.chromium.launch();
        await use(await browser.newContext());
        await browser.close();
      },
    })
  : base;

/** Playwright's `test` with the page models and the fake provider as fixtures. */
export const test = baseTest.extend<Models & TestServices, WorkerServices>({
  connectedAccounts: ({ page }, use) => use(new ConnectedAccounts(page)),
  loginForm: ({ page }, use) => use(new LoginForm(page)),
  oauthSettings: ({ page }, use) => use(new OAuthSettings(page)),
  passwordForm: ({ page }, use) => use(new PasswordForm(page)),
  topBar: ({ page }, use) => use(new TopBar(page)),
  usersSettings: ({ page }, use) => use(new UsersSettings(page)),

  oauth: async ({ oauthServer }, use) => {
    oauthServer.reset();
    await clearOAuthProviders();
    await use(oauthServer);
    await clearOAuthProviders();
  },
  oauthServer: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright requires a destructured argument.
    async ({}, use) => {
      const server = await startFakeOAuth();
      await use(server);
      await server.close();
    },
    { scope: "worker" },
  ],
});

type Models = {
  connectedAccounts: ConnectedAccounts;
  loginForm: LoginForm;
  oauthSettings: OAuthSettings;
  passwordForm: PasswordForm;
  topBar: TopBar;
  usersSettings: UsersSettings;
};

type TestServices = {
  /** The fake provider. A test with it starts with no providers set up. */
  oauth: FakeOAuth;
};

type WorkerServices = {
  oauthServer: FakeOAuth;
};
