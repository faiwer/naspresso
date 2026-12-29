import {
  makeOAuthAccount,
  seedOAuthLink,
  seedOAuthProvider,
} from "../../fixtures/oauth";
import { Permissions, seedUser } from "../../fixtures/users";
import { OAUTH_CLIENT } from "../../support/fakeOAuth";
import { signInAs } from "../../support/signInAs";
import { expect, test } from "../../support/test";

const ADMIN = {
  permissions: Permissions.SIGN_IN | Permissions.MANAGE_SETTINGS,
};

test("an admin turns a provider on and off", async ({
  page,
  oauth,
  oauthSettings,
  loginForm,
  topBar,
}) => {
  const admin = await seedUser(ADMIN);
  const account = makeOAuthAccount();
  await seedOAuthLink(admin, "google", account);
  // Its button shows that the login form has loaded the providers.
  await seedOAuthProvider("github");
  oauth.useAccount(account);
  await signInAs(page, admin);

  // Credentials are pasted from the provider's console, often with spaces.
  const { google } = oauthSettings;
  await oauthSettings.open();
  await google.clientId.fill(`  ${OAUTH_CLIENT.id} `);
  await google.clientSecret.fill(` ${OAUTH_CLIENT.secret}  `);
  await google.enabled.click();
  await google.save();
  await expect(page.getByText("Google settings saved")).toBeVisible();
  await expect(google.submit).toBeHidden();

  // The settings must outlive the page.
  await page.reload();
  await expect(google.clientId).toHaveValue(OAUTH_CLIENT.id);
  await expect(google.clientSecret).toHaveValue(OAUTH_CLIENT.secret);
  await expect(google.enabled).toBeChecked();

  // The provider accepts these credentials, so its button works.
  await topBar.logOut();
  await loginForm.oauthButton("Google").click();
  await expect(topBar.account).toBeVisible();

  // Turning the provider off keeps the credentials for later.
  await oauthSettings.open();
  await google.enabled.click();
  await google.save();
  await page.reload();
  await expect(google.clientId).toHaveValue(OAUTH_CLIENT.id);
  await expect(google.enabled).not.toBeChecked();

  // The login form doesn't offer it now.
  await topBar.logOut();
  await expect(loginForm.oauthButton("GitHub")).toBeVisible();
  await expect(loginForm.oauthButton("Google")).toBeHidden();

  // Hiding the button isn't enough: anybody can open the URL behind it.
  await page.goto("/api/oauth/google/start?intent=login");
  await expect(
    page.getByText("Something went wrong. Please try again."),
  ).toBeVisible();
  await expect(loginForm.submit).toBeVisible();
  await expect(topBar.account).toBeHidden();

  // Turning it on again takes only the switch, because the credentials were
  // kept.
  await loginForm.signIn(admin.login, admin.password);
  await expect(topBar.account).toBeVisible();
  await oauthSettings.open();
  await google.enabled.click();
  await google.save();
  await topBar.logOut();
  await loginForm.oauthButton("Google").click();
  await expect(topBar.account).toBeVisible();
});

test("an admin replaces an outdated secret", async ({
  page,
  oauth,
  oauthSettings,
  loginForm,
  topBar,
}) => {
  const admin = await seedUser(ADMIN);
  const account = makeOAuthAccount();
  await seedOAuthLink(admin, "google", account);
  await seedOAuthProvider("google", { clientSecret: "outdated" });
  oauth.useAccount(account);

  // The provider refuses the old secret.
  await page.goto("/settings/oauth");
  await loginForm.oauthButton("Google").click();
  await expect(
    page.getByText("Something went wrong. Please try again."),
  ).toBeVisible();

  // The password lets the admin in to fix it.
  await loginForm.signIn(admin.login, admin.password);
  await oauthSettings.google.clientSecret.fill(OAUTH_CLIENT.secret);
  await oauthSettings.google.save();
  await expect(page.getByText("Google settings saved")).toBeVisible();

  // The new secret works without a restart of the server.
  await topBar.logOut();
  await loginForm.oauthButton("Google").click();
  await expect(topBar.account).toBeVisible();
});

test("blank credentials are refused", async ({
  page,
  oauth: _oauth,
  oauthSettings,
}) => {
  await seedOAuthProvider("google");
  await signInAs(page, await seedUser(ADMIN));

  // Spaces look like a value, but are as good as nothing.
  const { google } = oauthSettings;
  await oauthSettings.open();
  await google.clientId.fill("");
  await google.clientSecret.fill("   ");
  await google.submit.click();
  await expect(google.clientIdError).toHaveText("Required");
  await expect(google.clientSecretError).toHaveText("Required");

  // The working credentials must survive the attempt.
  await page.reload();
  await expect(google.clientId).toHaveValue(OAUTH_CLIENT.id);
  await expect(google.clientSecret).toHaveValue(OAUTH_CLIENT.secret);
});

test("a regular user can't see or change the providers", async ({
  page,
  oauth: _oauth,
  oauthSettings,
}) => {
  await seedOAuthProvider("google");
  await signInAs(page, await seedUser());

  // The section isn't in the menu, and its URL leads to another one.
  await oauthSettings.open();
  await expect(page).toHaveURL("/settings/profile");
  await expect(page.getByRole("link", { name: "Authorization" })).toBeVisible();
  await expect(page.getByRole("link", { name: "OAuth" })).toBeHidden();

  // Hiding the page isn't enough: the API has the secrets.
  const list = await page.request.get("/api/admin/oauth-providers");
  expect(list.status()).toBe(403);
  expect(await list.text()).not.toContain(OAUTH_CLIENT.secret);
  const save = await page.request.put("/api/admin/oauth-providers/google", {
    data: { client_id: "stolen", client_secret: "stolen", enabled: true },
  });
  expect(save.status()).toBe(403);

  // An admin finds everything as it was.
  await signInAs(page, await seedUser(ADMIN));
  await oauthSettings.open();
  await expect(oauthSettings.google.clientId).toHaveValue(OAUTH_CLIENT.id);
});
