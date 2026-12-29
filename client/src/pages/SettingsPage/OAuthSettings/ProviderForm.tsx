import { Button, Form, Input, Switch } from "antd";
import { useState } from "react";

import { saveOAuthProviderSettings } from "../../../api/oauth";
import type { OAuthProviderSettings } from "../../../api/oauth.io";
import type { OAuthProviderMeta } from "../../../com/oauth/providers";
import { getChangedFields, isEmptyObj } from "../../../core/helpers/object";
import { useFormSubmit } from "../../../core/hooks/useFormSubmit";

import styles from "./ProviderForm.module.css";

type ProviderFormProps = {
  provider: OAuthProviderMeta;
  /** `null` when the provider was never configured. */
  settings: OAuthProviderSettings | null;
};

/** The credentials of one provider, saved on their own. */
export const ProviderForm = ({
  provider: { id, label, Icon },
  settings,
}: ProviderFormProps) => {
  const [form] = Form.useForm<ProviderFormValues>();
  const [saved, setSaved] = useState(() => getFormValues(settings));

  const values = Form.useWatch([], form) as ProviderFormValues | undefined;
  const isDirty =
    values != null && !isEmptyObj(getChangedFields(saved, values));

  const [onFinish, isSubmitting] = useFormSubmit({
    form,
    submit: async (values: ProviderFormValues) => {
      const updated = getFormValues(
        await saveOAuthProviderSettings(id, values),
      );
      setSaved(updated);
      // The server trims the credentials.
      form.setFieldsValue(updated);
    },
    successTitle: `${label} settings saved`,
    errorTitle: `Couldn't save the ${label} settings`,
  });

  const formId = `oauth-${id}`;

  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <h3 className={styles.title}>
          <Icon />
          {label}
        </h3>
        {isDirty && (
          <Button
            type="primary"
            size="small"
            htmlType="submit"
            form={formId}
            loading={isSubmitting}
          >
            Save
          </Button>
        )}
      </header>

      <Form<ProviderFormValues>
        form={form}
        name={formId}
        className={styles.form}
        layout="vertical"
        requiredMark={false}
        initialValues={saved}
        onFinish={onFinish}
        disabled={isSubmitting}
      >
        <Form.Item
          label="Client ID"
          name="clientId"
          rules={[{ required: true, whitespace: true, message: "Required" }]}
        >
          <Input autoComplete="off" />
        </Form.Item>

        <Form.Item
          label="Client secret"
          name="clientSecret"
          rules={[{ required: true, whitespace: true, message: "Required" }]}
        >
          {/* "off" doesn't stop browsers from filling in the user's password. */}
          <Input.Password autoComplete="new-password" />
        </Form.Item>

        <Form.Item label="Enabled" name="enabled" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </section>
  );
};

type ProviderFormValues = Omit<OAuthProviderSettings, "provider">;

const getFormValues = (
  settings: OAuthProviderSettings | null,
): ProviderFormValues => ({
  clientId: settings?.clientId ?? "",
  clientSecret: settings?.clientSecret ?? "",
  enabled: settings?.enabled ?? false,
});
