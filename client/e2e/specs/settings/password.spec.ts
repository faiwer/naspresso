import { seedUser } from "../../fixtures/users";
import { signInAs } from "../../support/signInAs";
import { expect, test } from "../../support/test";

const NEW_PASSWORD = "fresh battery staple";

test("a user changes their password", async ({
  page,
  loginForm,
  passwordForm,
  topBar,
}) => {
  const user = await seedUser();
  await signInAs(page, user);
  await passwordForm.open();

  // An open session isn't enough: whoever found the laptop unlocked doesn't
  // know the current password.
  await passwordForm.change({ current: "wrong password", next: NEW_PASSWORD });
  await expect(passwordForm.currentError).toHaveText("Wrong password");
  await expect(passwordForm.success).toBeHidden();

  // The passwords must not stay on the screen after they are saved.
  await passwordForm.change({ current: user.password, next: NEW_PASSWORD });
  await expect(passwordForm.success).toBeVisible();
  await expect(passwordForm.current).toHaveValue("");
  await expect(passwordForm.next).toHaveValue("");
  await expect(passwordForm.repeat).toHaveValue("");

  // The change doesn't end the session it was made in.
  await page.reload();
  await expect(topBar.account).toBeVisible();

  // The old password must stop working.
  await topBar.logOut();
  await loginForm.signIn(user.login, user.password);
  await expect(loginForm.passwordError).toHaveText("Wrong login or password.");

  // The new one replaces it.
  await loginForm.signIn(user.login, NEW_PASSWORD);
  await expect(topBar.account).toBeVisible();
});

test("a refused password change keeps the old password", async ({
  page,
  passwordForm,
}) => {
  const user = await seedUser();
  await signInAs(page, user);
  await passwordForm.open();

  // A typo in a hidden field would lock the user out.
  await passwordForm.fillIn({
    current: user.password,
    next: NEW_PASSWORD,
    repeat: `${NEW_PASSWORD}!`,
  });
  await passwordForm.submit.click();
  await expect(passwordForm.repeatError).toHaveText("Passwords don't match");

  // The server reports everything at once, so the user fixes it in one go.
  await passwordForm.change({ current: "wrong password", next: "short" });
  await expect(passwordForm.currentError).toHaveText("Wrong password");
  await expect(passwordForm.nextError).toHaveText(
    "Password must be at least 12 characters",
  );

  // The right current password doesn't excuse a short new one.
  await passwordForm.change({ current: user.password, next: "short" });
  await expect(passwordForm.currentError).toBeHidden();
  await expect(passwordForm.nextError).toHaveText(
    "Password must be at least 12 characters",
  );

  // None of the attempts may have changed anything.
  await signInAs(page, user);
});
