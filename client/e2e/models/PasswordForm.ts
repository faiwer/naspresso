import type { Locator, Page } from "@playwright/test";

import {
  findField,
  findFieldError,
  findSubmit,
  submitForm,
} from "../support/forms";

type PasswordChange = {
  current: string;
  next: string;
  /** Default: the same as `next`. */
  repeat?: string;
};

/** The password form of the "Authorization" settings. */
export class PasswordForm {
  current: Locator;
  next: Locator;
  repeat: Locator;
  submit: Locator;
  currentError: Locator;
  nextError: Locator;
  repeatError: Locator;
  /** The toast. */
  success: Locator;

  private page: Page;

  constructor(page: Page) {
    this.page = page;
    this.current = findField(page, "password_currentPassword");
    this.next = findField(page, "password_password");
    this.repeat = findField(page, "password_repeatPassword");
    this.submit = findSubmit(page);
    this.currentError = findFieldError(page, "password_currentPassword");
    this.nextError = findFieldError(page, "password_password");
    this.repeatError = findFieldError(page, "password_repeatPassword");
    this.success = page.getByText("Password changed");
  }

  async open(): Promise<void> {
    await this.page.goto("/settings/authorization");
  }

  /** Fills the form and waits for the server's answer. */
  async change(change: PasswordChange): Promise<void> {
    await this.fillIn(change);
    await submitForm(this.submit, "/api/auth/me/password");
  }

  async fillIn({
    current,
    next,
    repeat = next,
  }: PasswordChange): Promise<void> {
    await this.current.fill(current);
    await this.next.fill(next);
    await this.repeat.fill(repeat);
  }
}
