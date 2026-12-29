import {
  makeOAuthAccount,
  seedOAuthLink,
  seedOAuthProvider,
} from "../../fixtures/oauth";
import { seedUser } from "../../fixtures/users";
import { query } from "../../support/db";
import { expect, test } from "../../support/test";

test("a connected account signs its user in", async ({
  page,
  oauth,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  await seedOAuthLink(user, "google", account);
  oauth.useAccount(account);

  // The user comes back to the page they asked for, without the outcome of the
  // flow in its URL.
  await page.goto("/settings/profile?tab=1");
  await loginForm.oauthButton("Google").click();
  await expect(page.getByText("Signed in")).toBeVisible(); // Notification.
  await expect(page).toHaveURL("/settings/profile?tab=1");

  // The session belongs to the user, whatever their account is called.
  await topBar.account.click();
  await expect(topBar.menu).toContainText(user.name);
});

test("an unknown account doesn't get in, even with a user's email", async ({
  page,
  oauth,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  await seedOAuthProvider("google");
  oauth.useAccount({ ...makeOAuthAccount(), email: user.email });
  const usersBefore = await countUsers();

  // Emails of users aren't confirmed, so a matching one proves nothing.
  await page.goto("/");
  await loginForm.oauthButton("Google").click();
  await expect(
    page.getByText("This account isn't connected to any user."),
  ).toBeVisible();
  await expect(loginForm.submit).toBeVisible();
  await expect(topBar.account).toBeHidden();

  // Only an admin creates users.
  expect(await countUsers()).toBe(usersBefore);
});

test("a disabled user can't sign in with a connected account", async ({
  page,
  oauth,
  loginForm,
  topBar,
}) => {
  const user = await seedUser({ permissions: 0 });
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  await seedOAuthLink(user, "google", account);
  oauth.useAccount(account);

  // They have proved who they are, so they may know why they can't get in.
  await page.goto("/");
  await loginForm.oauthButton("Google").click();
  await expect(page.getByText("This account is disabled.")).toBeVisible();
  await expect(loginForm.submit).toBeVisible();
  await expect(topBar.account).toBeHidden();
});

test("a user signs in after cancelling the first request", async ({
  page,
  oauth,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  await seedOAuthLink(user, "google", account);
  oauth.useAccount(account);

  // Declining on the provider's page leads back to the form.
  oauth.setConsent("deny");
  await page.goto("/");
  await loginForm.oauthButton("Google").click();
  await expect(page.getByText("You cancelled the request.")).toBeVisible();
  await expect(topBar.account).toBeHidden();

  // The cancelled attempt must not get in the way of the next one.
  oauth.setConsent("allow");
  await loginForm.oauthButton("Google").click();
  await expect(topBar.account).toBeVisible();
});

test("a failure of the provider leads back to the login form", async ({
  page,
  oauth,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  const account = makeOAuthAccount();
  await seedOAuthProvider("google");
  await seedOAuthLink(user, "google", account);
  oauth.useAccount(account);
  oauth.breakTokenExchange();

  // The provider fails when the browser is already on its way back, so the app
  // has to explain it.
  await page.goto("/");
  await loginForm.oauthButton("Google").click();
  await expect(
    page.getByText("Something went wrong. Please try again."),
  ).toBeVisible();
  await expect(topBar.account).toBeHidden();

  // The password still works.
  await loginForm.signIn(user.login, user.password);
  await expect(topBar.account).toBeVisible();
});

const countUsers = async (): Promise<number> => {
  const [row] = await query<{ count: number }>(
    "SELECT count(*)::int AS count FROM users",
  );
  return row.count;
};
