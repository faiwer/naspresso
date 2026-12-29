import type { Locator, Page } from "@playwright/test";

/**
 * An antd field. `id` is the `name` of its `Form.Item`, prefixed with the `name`
 * of the form if it has one: `profile_email`.
 *
 * `getByLabel` doesn't work, because the labels aren't linked to the inputs.
 */
export const findField = (scope: Locator | Page, id: string): Locator =>
  scope.locator(`#${id}`);

/** The messages under a field. */
export const findFieldError = (scope: Locator | Page, id: string): Locator =>
  scope.locator(`#${id}_help`);

/**
 * The submit button. Not by its name, because antd's invisible loading icon can
 * get stuck in it after a request, which makes the name "loading Sign in".
 */
export const findSubmit = (scope: Locator | Page): Locator =>
  scope.locator("button[type=submit]");

/**
 * Clicks `submit` and waits for the answer from `path`. Without it a check for
 * an error can pass on the previous one, which stays in the DOM while it fades
 * out, and the test goes on before the form is sent.
 */
export const submitForm = async (
  submit: Locator,
  path: string,
): Promise<void> => {
  await Promise.all([
    submit
      .page()
      .waitForResponse((response) => new URL(response.url()).pathname === path),
    submit.click(),
  ]);
};
