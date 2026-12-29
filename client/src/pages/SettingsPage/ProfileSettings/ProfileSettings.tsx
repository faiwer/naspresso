import { Button, Form, Input } from "antd";

import { updateMe } from "../../../api/auth";
import type { Me } from "../../../api/auth.io";
import { useMeX } from "../../../com/me/context";
import { getChangedFields, isEmptyObj } from "../../../core/helpers/object";
import { useFormSubmit } from "../../../core/hooks/useFormSubmit";
import { SettingsSection } from "../layout/SettingsSection";

import styles from "./ProfileSettings.module.css";

export const ProfileSettings = () => {
  const { me, setMe } = useMeX();
  const [form] = Form.useForm<ProfileFormValues>();

  const saved = getFormValues(me);
  const values = Form.useWatch([], form) as ProfileFormValues | undefined;
  const isDirty =
    values != null && !isEmptyObj(getChangedFields(saved, values));

  const [onFinish, isSubmitting] = useFormSubmit({
    form,
    submit: async (values: ProfileFormValues) => {
      const updated = await updateMe(getChangedFields(saved, values));
      setMe(updated);
      // The server trims the name and lowercases the email.
      form.setFieldsValue(getFormValues(updated));
    },
    successTitle: "Profile saved",
    errorTitle: "Couldn't save the profile",
  });

  return (
    <SettingsSection
      title="Profile"
      action={
        isDirty && (
          <Button
            type="primary"
            htmlType="submit"
            form={FORM_ID}
            loading={isSubmitting}
          >
            Save
          </Button>
        )
      }
    >
      <Form<ProfileFormValues>
        form={form}
        name={FORM_ID}
        className={styles.form}
        labelCol={{ flex: "6rem" }}
        wrapperCol={{ flex: "1 1 0" }}
        labelAlign="left"
        colon={false}
        requiredMark={false}
        initialValues={saved}
        onFinish={onFinish}
        disabled={isSubmitting}
      >
        <Form.Item label="Login" name="login">
          <Input disabled />
        </Form.Item>

        <Form.Item
          label="Name"
          name="name"
          rules={[{ required: true, whitespace: true, message: "Required" }]}
        >
          <Input autoComplete="name" />
        </Form.Item>

        <Form.Item label="Email" name="email">
          <Input autoComplete="email" inputMode="email" />
        </Form.Item>
      </Form>
    </SettingsSection>
  );
};

type ProfileFormValues = {
  login: string;
  name: string;
  email: string;
};

const FORM_ID = "profile";

const getFormValues = ({ login, name, email }: Me): ProfileFormValues => ({
  login,
  name,
  email: email ?? "",
});
