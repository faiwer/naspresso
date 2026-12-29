import {
  makeOAuthAccount,
  seedOAuthLink,
  seedOAuthProvider,
} from "../../fixtures/oauth";
import { seedUser } from "../../fixtures/users";
import { signInAs } from "../../support/signInAs";
import { expect, test } from "../../support/test";

test("a user connects an account and signs in with it", async ({
  page,
  oauth,
  connectedAccounts,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  oauth.useAccount(account);
  await signInAs(page, user);

  // The user comes back to the settings and sees which account it was.
  await connectedAccounts.open();
  await connectedAccounts.connectButton("Google").click();
  await expect(page.getByText("Account connected")).toBeVisible();
  await expect(page).toHaveURL("/settings/authorization");
  const connected = connectedAccounts.account("Google");
  await expect(connected).toContainText(account.name);
  await expect(connected).toContainText(account.email);

  // From now on the account is another way in.
  await topBar.logOut();
  await loginForm.oauthButton("Google").click();
  await topBar.account.click();
  await expect(topBar.menu).toContainText(user.name);
});

test("a GitHub account is connected with its primary email", async ({
  page,
  oauth,
  connectedAccounts,
}) => {
  const account = makeOAuthAccount();
  await seedOAuthProvider("github");
  oauth.useAccount(account);
  await signInAs(page, await seedUser());

  // GitHub lists the emails separately, and only that list tells which of them
  // is verified.
  await connectedAccounts.open();
  await connectedAccounts.connectButton("GitHub").click();
  const email = connectedAccounts
    .account("GitHub")
    .getByText(account.email, { exact: true });
  await expect(email).toBeVisible();
});

test("a disconnected account can't sign in anymore", async ({
  page,
  oauth,
  connectedAccounts,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  await seedOAuthLink(user, "google", account);
  oauth.useAccount(account);
  await signInAs(page, user);

  // The account leaves the list at once.
  await connectedAccounts.open();
  await expect(connectedAccounts.account("Google")).toContainText(account.name);
  await connectedAccounts.disconnect("Google");
  await expect(connectedAccounts.account("Google")).toBeHidden();

  // It must be gone on the server too. The connect button shows that the list
  // has loaded.
  await page.reload();
  await expect(connectedAccounts.connectButton("Google")).toBeVisible();
  await expect(connectedAccounts.account("Google")).toBeHidden();

  // Whoever has the account must not get in with it.
  await topBar.logOut();
  await loginForm.oauthButton("Google").click();
  await expect(
    page.getByText("This account isn't connected to any user."),
  ).toBeVisible();
  await expect(topBar.account).toBeHidden();
});

test("an account of another user can't be connected", async ({
  page,
  oauth,
  connectedAccounts,
  loginForm,
  topBar,
}) => {
  const owner = await seedUser();
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  await seedOAuthLink(owner, "google", account);
  oauth.useAccount(account);
  await signInAs(page, await seedUser());

  // An account signs in one user, so it can't have two.
  await connectedAccounts.open();
  await connectedAccounts.connectButton("Google").click();
  await expect(
    page.getByText("This account is already connected to another user."),
  ).toBeVisible();
  await expect(connectedAccounts.connectButton("Google")).toBeVisible();
  await expect(connectedAccounts.account("Google")).toBeHidden();

  // The attempt must not take it away from its owner.
  await topBar.logOut();
  await loginForm.oauthButton("Google").click();
  await topBar.account.click();
  await expect(topBar.menu).toContainText(owner.name);
});

test("signing out halfway doesn't connect the account", async ({
  page,
  oauth,
  connectedAccounts,
  loginForm,
}) => {
  const user = await seedUser();
  await seedOAuthProvider("google");
  oauth.useAccount(makeOAuthAccount());
  oauth.setConsent("ask");
  await signInAs(page, user);

  // The session ends in another tab, while the provider's page is open.
  await connectedAccounts.open();
  await connectedAccounts.connectButton("Google").click();
  const allow = page.getByRole("link", { name: "Allow" });
  await expect(allow).toBeVisible();
  const response = await page.request.post("/api/auth/logout");
  expect(response.ok()).toBe(true);
  await allow.click();
  await expect(page.getByText("Sign in and try again.")).toBeVisible();

  // The user has nothing new after signing in again.
  await loginForm.signIn(user.login, user.password);
  await expect(connectedAccounts.connectButton("Google")).toBeVisible();
  await expect(connectedAccounts.account("Google")).toBeHidden();
});

test("a flow doesn't connect the account to whoever signed in since", async ({
  page,
  oauth,
  connectedAccounts,
}) => {
  const user = await seedUser();
  const nextUser = await seedUser();
  await seedOAuthProvider("google");
  oauth.useAccount(makeOAuthAccount());
  oauth.setConsent("ask");
  await signInAs(page, user);

  // Somebody else signs in in another tab, while the provider's page is open.
  await connectedAccounts.open();
  await connectedAccounts.connectButton("Google").click();
  const allow = page.getByRole("link", { name: "Allow" });
  await expect(allow).toBeVisible();
  await signInAs(page, nextUser);
  await allow.click();
  await expect(page.getByText("Sign in and try again.")).toBeVisible();

  // Otherwise the first user could sign in as the second one.
  await expect(connectedAccounts.connectButton("Google")).toBeVisible();
  await expect(connectedAccounts.account("Google")).toBeHidden();

  // The first user must not get it behind their back either.
  await signInAs(page, user);
  await connectedAccounts.open();
  await expect(connectedAccounts.connectButton("Google")).toBeVisible();
  await expect(connectedAccounts.account("Google")).toBeHidden();
});
