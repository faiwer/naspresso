import { Button, Form, Input } from "antd";

import { changePassword } from "../../../api/auth";
import { useMeX } from "../../../com/me/context";
import { useFormSubmit } from "../../../core/hooks/useFormSubmit";
import { SettingsSection } from "../layout/SettingsSection";

import styles from "./PasswordSettings.module.css";

export const PasswordSettings = () => {
  const { me } = useMeX();
  const [form] = Form.useForm<PasswordFormValues>();

  const [onFinish, isSubmitting] = useFormSubmit({
    form,
    submit: async ({ currentPassword, password }: PasswordFormValues) => {
      await changePassword(currentPassword, password);
      form.resetFields();
    },
    successTitle: "Password changed",
    errorTitle: "Couldn't change the password",
  });

  return (
    <SettingsSection
      title="Authorization"
      action={
        <Button
          type="primary"
          htmlType="submit"
          form={FORM_ID}
          loading={isSubmitting}
        >
          Save
        </Button>
      }
    >
      <Form<PasswordFormValues>
        form={form}
        name={FORM_ID}
        className={styles.form}
        labelCol={{ flex: "10rem" }}
        wrapperCol={{ flex: "1 1 0" }}
        labelAlign="left"
        colon={false}
        requiredMark={false}
        initialValues={{ login: me.login }}
        onFinish={onFinish}
        disabled={isSubmitting}
      >
        <Form.Item label="Login" name="login">
          {/* Tells password managers which entry to update. */}
          <Input autoComplete="username" disabled />
        </Form.Item>

        <Form.Item
          label="Current password"
          name="currentPassword"
          rules={[{ required: true, message: "Required" }]}
        >
          <Input.Password autoComplete="current-password" />
        </Form.Item>

        <Form.Item
          label="New password"
          name="password"
          rules={[{ required: true, message: "Required" }]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>

        <Form.Item
          label="Repeat password"
          name="repeatPassword"
          dependencies={["password"]}
          rules={[
            { required: true, message: "Required" },
            ({ getFieldValue }) => ({
              validator: async (_, value: string | undefined) => {
                if (value && value !== getFieldValue("password")) {
                  throw new Error("Passwords don't match");
                }
              },
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </SettingsSection>
  );
};

type PasswordFormValues = {
  login: string;
  currentPassword: string;
  /** The new one. */
  password: string;
  repeatPassword: string;
};

const FORM_ID = "password";
