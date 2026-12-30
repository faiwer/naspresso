import type { Locator, Page } from "@playwright/test";

import {
  findField,
  findFieldError,
  findSubmit,
  submitForm,
} from "../support/forms";

type UserFields = {
  name?: string;
  login?: string;
  email?: string;
  password?: string;
};

/** The "Users" settings, where an admin manages the accounts. */
export class UsersSettings {
  search: Locator;
  addButton: Locator;
  /** The modal for both a new user and an existing one. */
  form: UserForm;

  private page: Page;

  constructor(page: Page) {
    this.page = page;
    this.search = page.getByRole("searchbox", { name: "Search users" });
    this.addButton = page.getByRole("button", { name: "Add user" });
    this.form = new UserForm(page);
  }

  async open(): Promise<void> {
    await this.page.goto("/settings/users");
  }

  /** The row of a user. `name` must not be a part of another one's. */
  row(name: string): Locator {
    return this.page.getByRole("row").filter({ hasText: name });
  }

  editButton(name: string): Locator {
    return this.page.getByRole("button", { name: `Edit ${name}` });
  }

  deleteButton(name: string): Locator {
    return this.page.getByRole("button", { name: `Delete ${name}` });
  }

  /** Deletes a user and waits for the server. */
  async delete(name: string): Promise<void> {
    await this.deleteButton(name).click();
    await Promise.all([
      this.page.waitForResponse(
        (response) =>
          response.request().method() === "DELETE" &&
          response.url().includes("/api/admin/users/"),
      ),
      // Exact, because the buttons of the rows start with the same word.
      this.page.getByRole("button", { name: "Delete", exact: true }).click(),
    ]);
  }
}

class UserForm {
  root: Locator;
  name: Locator;
  login: Locator;
  email: Locator;
  password: Locator;
  submit: Locator;
  loginError: Locator;
  passwordError: Locator;

  constructor(page: Page) {
    this.root = page.getByRole("dialog");
    this.name = findField(this.root, "user_name");
    this.login = findField(this.root, "user_login");
    this.email = findField(this.root, "user_email");
    this.password = findField(this.root, "user_password");
    this.submit = findSubmit(this.root);
    this.loginError = findFieldError(this.root, "user_login");
    this.passwordError = findFieldError(this.root, "user_password");
  }

  /** `label` is like "Manage users". */
  permission(label: string): Locator {
    return this.root.getByRole("checkbox", { name: label });
  }

  /** An omitted field stays as it is. */
  async fillIn(fields: UserFields): Promise<void> {
    for (const key of ["name", "login", "email", "password"] as const) {
      const value = fields[key];
      if (value != null) {
        await this[key].fill(value);
      }
    }
  }

  /** Submits the form of a new user and waits for the server's answer. */
  async create(): Promise<void> {
    await submitForm(this.submit, "/api/admin/users");
  }

  /** Submits the form of an existing user and waits for the server's answer. */
  async save(userId: number): Promise<void> {
    await submitForm(this.submit, `/api/admin/users/${userId}`);
  }
}
