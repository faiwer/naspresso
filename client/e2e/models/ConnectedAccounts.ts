import type { Locator, Page } from "@playwright/test";

/** The connected accounts in the "Authorization" settings. */
export class ConnectedAccounts {
  private page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async open(): Promise<void> {
    await this.page.goto("/settings/authorization");
  }

  /** Starts connecting an account. `provider` is a label, like "Google". */
  connectButton(provider: string): Locator {
    // Exact, because "Disconnect Google" contains "connect Google".
    return this.page.getByRole("button", {
      name: `Connect ${provider}`,
      exact: true,
    });
  }

  /** The connected accounts of a provider. */
  account(provider: string): Locator {
    return this.page
      .getByRole("listitem")
      .filter({ has: this.disconnectButton(provider) });
  }

  /** Disconnects the only account of a provider and waits for the server. */
  async disconnect(provider: string): Promise<void> {
    await this.disconnectButton(provider).click();
    await Promise.all([
      this.page.waitForResponse(
        (response) =>
          response.request().method() === "DELETE" &&
          response.url().includes("/api/oauth/links/"),
      ),
      // Exact, because the account's own button starts with the same word.
      this.page
        .getByRole("button", { name: "Disconnect", exact: true })
        .click(),
    ]);
  }

  private disconnectButton(provider: string): Locator {
    return this.page.getByRole("button", { name: `Disconnect ${provider}` });
  }
}
