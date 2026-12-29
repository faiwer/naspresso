import { expect, type Page } from "@playwright/test";

import type { SeededUser } from "../fixtures/users";

/**
 * Signs in without the login form, for tests about something else. Call it
 * before `page.goto`: an open page doesn't notice the new session.
 */
export const signInAs = async (page: Page, user: SeededUser): Promise<void> => {
  // Shares its cookies with the page.
  const response = await page.request.post("/api/auth/login", {
    data: { identifier: user.login, password: user.password },
  });
  expect(response.status()).toBe(200);
};
