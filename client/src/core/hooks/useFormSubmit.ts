import { App, type FormInstance } from "antd";

import { ValidationError } from "../../api/core";
import { capitalize } from "../helpers/string";
import { useAsync } from "./useAsync";
import { useErrorToast } from "./useErrorToast";

type UseFormSubmitArgs<Values> = {
  form: FormInstance<Values>;
  submit: (values: Values) => Promise<void>;
  successTitle: string;
  errorTitle: string;
};

/**
 * Submits an antd form. A {@link ValidationError} is shown under the fields it
 * names, so they must be called the same in the form and in the API. Any other
 * failure is a toast.
 */
export const useFormSubmit = <Values>({
  form,
  submit,
  successTitle,
  errorTitle,
}: UseFormSubmitArgs<Values>): [
  onFinish: (values: Values) => Promise<void>,
  isSubmitting: boolean,
] => {
  const { notification } = App.useApp();

  const [onFinish, isSubmitting, error] = useAsync(async (values: Values) => {
    const fields = form.getFieldsError();
    // antd keeps the server's errors on fields that have no rules.
    setErrors(
      form,
      fields.map(({ name }) => ({ name, errors: [] })),
    );

    try {
      await submit(values);
    } catch (error: unknown) {
      if (!(error instanceof ValidationError)) throw error;

      const invalid = fields.filter(({ name }) => getError(error, name));
      // A message without a field to show it under must not get lost.
      if (invalid.length < Object.keys(error.fields).length) throw error;

      setErrors(
        form,
        invalid.map(({ name }) => ({ name, errors: [getError(error, name)] })),
      );
      return;
    }

    notification.success({ title: successTitle, placement: "bottomRight" });
  });

  useErrorToast(error, { title: errorTitle });

  return [onFinish, isSubmitting];
};

/** The server's messages start in lowercase. */
const getError = (error: ValidationError, name: (string | number)[]): string =>
  capitalize(error.fields[name.join(".")]?.message ?? "");

type FormFieldError = { name: (string | number)[]; errors: string[] };

/** antd types a field's name by `Values`, which is unknown here. */
const setErrors = <Values>(
  form: FormInstance<Values>,
  errors: FormFieldError[],
): void =>
  form.setFields(errors as Parameters<FormInstance<Values>["setFields"]>[0]);
