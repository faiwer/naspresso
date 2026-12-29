import type { Locator, Page } from "@playwright/test";

import {
  findField,
  findFieldError,
  findSubmit,
  submitForm,
} from "../support/forms";

/** Shown at any URL while nobody is signed in. */
export class LoginForm {
  identifier: Locator;
  password: Locator;
  submit: Locator;
  identifierError: Locator;
  passwordError: Locator;

  constructor(page: Page) {
    this.identifier = findField(page, "identifier");
    this.password = findField(page, "password");
    this.submit = findSubmit(page);
    this.identifierError = findFieldError(page, "identifier");
    this.passwordError = findFieldError(page, "password");
  }

  /** `identifier` is a login or an email. */
  async signIn(identifier: string, password: string): Promise<void> {
    await this.identifier.fill(identifier);
    await this.password.fill(password);
    await this.send();
  }

  /** Submits what is already in the fields. */
  async send(): Promise<void> {
    await submitForm(this.submit, "/api/auth/login");
  }
}
