import { seedUser } from "../../fixtures/users";
import { makeId } from "../../support/crypto";
import { expect, test } from "../../support/test";

test("a user signs in with their login after two failed attempts", async ({
  page,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  await page.goto("/settings/profile");

  // A wrong password keeps the user on the form.
  await loginForm.signIn(user.login, "wrong password");
  await expect(loginForm.passwordError).toHaveText("Wrong login or password.");

  // Editing the form clears the old error, so the next one must be new.
  await loginForm.identifier.fill(`nobody-${makeId()}`);
  await expect(loginForm.passwordError).toBeHidden();

  // An unknown login gets the same answer, which doesn't reveal who has an
  // account.
  await loginForm.submit.click();
  await expect(loginForm.passwordError).toHaveText("Wrong login or password.");

  // The right credentials open the page that was asked for.
  await loginForm.signIn(user.login, user.password);
  await expect(topBar.account).toBeVisible();
  await expect(loginForm.submit).toBeHidden();
  await expect(page).toHaveURL("/settings/profile");

  // The menu shows whose session it is.
  await topBar.account.click();
  await expect(topBar.menu).toContainText(user.name);

  // The session must outlive the page.
  await page.reload();
  await expect(topBar.account).toBeVisible();
});

test("a user signs in with their email", async ({
  page,
  loginForm,
  topBar,
}) => {
  const user = await seedUser();
  await page.goto("/");

  // People type emails in any case.
  await loginForm.signIn(user.email.toUpperCase(), user.password);
  await topBar.account.click();
  await expect(topBar.menu).toContainText(user.name);
});

test("a disabled user is told so only after the right password", async ({
  page,
  loginForm,
  topBar,
}) => {
  const user = await seedUser({ permissions: 0 });
  await page.goto("/");

  // A stranger must not learn that the account exists.
  await loginForm.signIn(user.login, "wrong password");
  await expect(loginForm.passwordError).toHaveText("Wrong login or password.");

  // The owner needs to know why they can't get in.
  await loginForm.signIn(user.login, user.password);
  await expect(loginForm.identifierError).toContainText(
    "This account is disabled",
  );
  await expect(topBar.account).toBeHidden();
});
