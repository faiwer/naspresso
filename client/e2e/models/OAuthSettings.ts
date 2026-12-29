import type { Locator, Page } from "@playwright/test";

import type { FakeProviderId } from "../fixtures/oauth";
import { findField, findFieldError, submitForm } from "../support/forms";

/** The "OAuth" settings, where an admin sets the providers up. */
export class OAuthSettings {
  google: ProviderForm;

  private page: Page;

  constructor(page: Page) {
    this.page = page;
    this.google = new ProviderForm(page, "google");
  }

  async open(): Promise<void> {
    await this.page.goto("/settings/oauth");
  }
}

/** Every provider has its own form. */
class ProviderForm {
  clientId: Locator;
  clientSecret: Locator;
  enabled: Locator;
  /** There is one only while the form has unsaved changes. */
  submit: Locator;
  clientIdError: Locator;
  clientSecretError: Locator;

  private provider: FakeProviderId;

  constructor(page: Page, provider: FakeProviderId) {
    const formId = `oauth-${provider}`;
    this.provider = provider;
    this.clientId = findField(page, `${formId}_clientId`);
    this.clientSecret = findField(page, `${formId}_clientSecret`);
    this.enabled = findField(page, `${formId}_enabled`);
    this.submit = page.locator(`button[type=submit][form=${formId}]`);
    this.clientIdError = findFieldError(page, `${formId}_clientId`);
    this.clientSecretError = findFieldError(page, `${formId}_clientSecret`);
  }

  /** Submits the form and waits for the server's answer. */
  async save(): Promise<void> {
    await submitForm(
      this.submit,
      `/api/admin/oauth-providers/${this.provider}`,
    );
  }
}
