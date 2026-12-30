import { Permissions, seedUser } from "../../fixtures/users";
import { makeId } from "../../support/crypto";
import { signInAs } from "../../support/signInAs";
import { expect, test } from "../../support/test";

const ADMIN = {
  permissions: Permissions.SIGN_IN | Permissions.MANAGE_USERS,
};
const NEW_PASSWORD = "fresh battery staple";

test("an admin creates a user", async ({
  page,
  loginForm,
  topBar,
  usersSettings,
}) => {
  const admin = await seedUser(ADMIN);
  const id = makeId();
  const name = `Newcomer ${id}`;
  const login = `newcomer-${id}`;
  await signInAs(page, admin);
  await usersSettings.open();

  // Nobody could sign in to an account without a password.
  const { form } = usersSettings;
  await usersSettings.addButton.click();
  await form.fillIn({ name, login: admin.login.toUpperCase() });
  await form.submit.click();
  await expect(form.passwordError).toHaveText("Required");

  // A refusal must keep the form open, so nothing has to be typed again.
  await form.fillIn({ password: NEW_PASSWORD });
  await form.create();
  await expect(form.loginError).toHaveText("Login is already taken");
  await expect(form.name).toHaveValue(name);

  // The list shows the new user without a reload.
  await form.fillIn({ login });
  await form.create();
  await expect(form.root).toBeHidden();
  await expect(usersSettings.row(name)).toContainText(login);
  await expect(usersSettings.row(name)).toContainText("never");

  // By default a new user may sign in and nothing else.
  await topBar.logOut();
  await loginForm.signIn(login, NEW_PASSWORD);
  await expect(topBar.account).toBeVisible();
  await usersSettings.open();
  await expect(page).toHaveURL("/settings/profile");
});

test("an admin edits a user", async ({
  page,
  loginForm,
  topBar,
  usersSettings,
}) => {
  const user = await seedUser();
  const id = makeId();
  const name = `Renamed ${id}`;
  const login = `renamed-${id}`;
  await signInAs(page, await seedUser(ADMIN));
  await usersSettings.open();

  // A blank password must not replace the current one.
  const { form } = usersSettings;
  await usersSettings.editButton(user.name).click();
  await expect(form.login).toHaveValue(user.login);
  await expect(form.email).toHaveValue(user.email);
  await expect(form.password).toHaveValue("");
  await form.fillIn({ name, login, email: "" });
  await form.permission("Manage users").check();
  await form.save(user.id);
  await expect(form.root).toBeHidden();
  await expect(usersSettings.row(name)).toContainText(login);
  await expect(usersSettings.row(user.name)).toBeHidden();

  // The next opening shows what was saved, not what was loaded with the page.
  await usersSettings.editButton(name).click();
  await expect(form.login).toHaveValue(login);
  await expect(form.email).toHaveValue("");
  await expect(form.permission("Manage users")).toBeChecked();

  // The user gets in with the new login, the old password and the permission.
  await page.reload();
  await topBar.logOut();
  await loginForm.signIn(login, user.password);
  await expect(topBar.account).toBeVisible();
  await usersSettings.open();
  await expect(usersSettings.addButton).toBeVisible();
});

test("an admin resets a password", async ({
  page,
  loginForm,
  topBar,
  usersSettings,
}) => {
  const user = await seedUser();
  await signInAs(page, await seedUser(ADMIN));
  await usersSettings.open();

  // An admin's password must meet the same rules as anybody's.
  const { form } = usersSettings;
  await usersSettings.editButton(user.name).click();
  await form.fillIn({ password: "short" });
  await form.save(user.id);
  await expect(form.passwordError).toHaveText(
    "Password must be at least 12 characters",
  );

  // The old password isn't asked for, because the admin doesn't know it.
  await form.fillIn({ password: NEW_PASSWORD });
  await form.save(user.id);
  await expect(form.root).toBeHidden();

  // Only the new password works.
  await topBar.logOut();
  await loginForm.signIn(user.login, user.password);
  await expect(loginForm.passwordError).toHaveText("Wrong login or password.");
  await loginForm.signIn(user.login, NEW_PASSWORD);
  await expect(topBar.account).toBeVisible();
});

test("an admin disables and enables a user", async ({
  page,
  loginForm,
  topBar,
  usersSettings,
}) => {
  const admin = await seedUser(ADMIN);
  const user = await seedUser();
  await signInAs(page, admin);
  await usersSettings.open();

  // The list tells who can't sign in.
  const { form } = usersSettings;
  await expect(usersSettings.row(user.name)).not.toContainText("disabled");
  await usersSettings.editButton(user.name).click();
  await form.permission("Can sign in").uncheck();
  await form.save(user.id);
  await expect(usersSettings.row(user.name)).toContainText("disabled");
  await expect(form.root).toBeHidden();

  // The right password doesn't help.
  await topBar.logOut();
  await loginForm.signIn(user.login, user.password);
  await expect(loginForm.submit).toBeVisible();
  await expect(topBar.account).toBeHidden();

  // Enabling the user again takes only the checkbox.
  await loginForm.signIn(admin.login, admin.password);
  await expect(topBar.account).toBeVisible();
  await usersSettings.editButton(user.name).click();
  await form.permission("Can sign in").check();
  await form.save(user.id);
  await expect(form.root).toBeHidden();
  await signInAs(page, user);
});

test("an admin deletes a user", async ({
  page,
  loginForm,
  topBar,
  usersSettings,
}) => {
  const user = await seedUser();
  await signInAs(page, await seedUser(ADMIN));
  await usersSettings.open();

  // The row goes away, and not only until the next load.
  await usersSettings.delete(user.name);
  await expect(usersSettings.row(user.name)).toBeHidden();
  await page.reload();
  await expect(usersSettings.addButton).toBeEnabled();
  await expect(usersSettings.row(user.name)).toBeHidden();

  // The account is gone.
  await topBar.logOut();
  await loginForm.signIn(user.login, user.password);
  await expect(loginForm.passwordError).toHaveText("Wrong login or password.");
});

test("admins can't lock themselves out", async ({ page, usersSettings }) => {
  const admin = await seedUser(ADMIN);
  await signInAs(page, admin);
  await usersSettings.open();

  // There might be nobody else to give the access back.
  const { form } = usersSettings;
  await expect(usersSettings.deleteButton(admin.name)).toBeDisabled();
  await usersSettings.editButton(admin.name).click();
  await expect(form.permission("Can sign in")).toBeDisabled();
  await expect(form.permission("Manage users")).toBeDisabled();

  // The rest is editable, and works without signing in again.
  await expect(page.getByRole("link", { name: "OAuth" })).toBeHidden();
  await form.permission("Manage settings").check();
  await form.save(admin.id);
  await expect(form.root).toBeHidden();
  await page.getByRole("link", { name: "OAuth" }).click();
  await expect(page.getByRole("heading", { name: "Google" })).toBeVisible();
});

test("the search filters the users", async ({ page, usersSettings }) => {
  const admin = await seedUser(ADMIN);
  const user = await seedUser();
  await signInAs(page, admin);
  await usersSettings.open();

  // People remember any of the three, but not the case.
  for (const query of [user.name, user.login, user.email]) {
    await usersSettings.search.fill(` ${query.toUpperCase()} `);
    await expect(usersSettings.row(user.name)).toBeVisible();
    await expect(usersSettings.row(admin.name)).toBeHidden();
  }

  // A skipped letter is the most common typo.
  await usersSettings.search.fill(user.login.replace("user", "usr"));
  await expect(usersSettings.row(user.name)).toBeVisible();
  await expect(usersSettings.row(admin.name)).toBeHidden();

  // Nothing found must not look like a list that failed to load.
  await usersSettings.search.fill(makeId());
  await expect(page.getByText("No users found")).toBeVisible();

  // Clearing the search brings everybody back.
  await usersSettings.search.fill("");
  await expect(usersSettings.row(user.name)).toBeVisible();
  await expect(usersSettings.row(admin.name)).toBeVisible();
});

test("only a user manager can see or change the users", async ({
  page,
  usersSettings,
}) => {
  const user = await seedUser({
    permissions: Permissions.SIGN_IN | Permissions.MANAGE_SETTINGS,
  });
  await signInAs(page, user);

  // The section isn't in the menu, and its URL leads to another one.
  await usersSettings.open();
  await expect(page).toHaveURL("/settings/profile");
  await expect(page.getByRole("link", { name: "OAuth" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Users" })).toBeHidden();

  // Hiding the page isn't enough: the API could be used to become an admin.
  const list = await page.request.get("/api/admin/users");
  expect(list.status()).toBe(403);
  const promotion = await page.request.patch(`/api/admin/users/${user.id}`, {
    data: { permissions: 7 },
  });
  expect(promotion.status()).toBe(403);
});
