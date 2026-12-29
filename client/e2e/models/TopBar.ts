import type { Locator, Page } from "@playwright/test";

/** The row with the logo and the user menu, on every page. */
export class TopBar {
  /** Opens the user menu. There is one only while somebody is signed in. */
  account: Locator;
  menu: Locator;

  constructor(page: Page) {
    this.account = page.getByRole("button", { name: "Account" });
    this.menu = page.getByRole("menu");
  }

  async logOut(): Promise<void> {
    await this.account.click();
    await this.menu.getByRole("menuitem", { name: "Log out" }).click();
  }
}
