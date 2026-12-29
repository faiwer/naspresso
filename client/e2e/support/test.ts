import { test as base } from "@playwright/test";

import { LoginForm } from "../models/LoginForm";
import { PasswordForm } from "../models/PasswordForm";
import { TopBar } from "../models/TopBar";
import { CHROMIUM_PATH } from "./env";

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

/** Playwright's `test` with the page models as fixtures. */
export const test = baseTest.extend<Models>({
  loginForm: ({ page }, use) => use(new LoginForm(page)),
  passwordForm: ({ page }, use) => use(new PasswordForm(page)),
  topBar: ({ page }, use) => use(new TopBar(page)),
});

type Models = {
  loginForm: LoginForm;
  passwordForm: PasswordForm;
  topBar: TopBar;
};
