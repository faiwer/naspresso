import { Button, Checkbox, Form, Input } from "antd";

import { createUser, updateUser } from "../../../api/users";
import type { User, UserInput } from "../../../api/users.io";
import { useMeX } from "../../../com/me/context";
import {
  hasPermission,
  Permissions,
  type Permission,
} from "../../../com/me/permissions";
import { getChangedFields, isEmptyObj } from "../../../core/helpers/object";
import { useFormSubmit } from "../../../core/hooks/useFormSubmit";

import styles from "./UserForm.module.css";

type UserFormProps = {
  /** `null` to create one. */
  user: User | null;
  onSaved: (user: User) => void;
  onCancel: () => void;
};

export const UserForm = ({ user, onSaved, onCancel }: UserFormProps) => {
  const { me } = useMeX();
  const [form] = Form.useForm<UserFormValues>();
  const isMe = user?.id === me.id;

  const saved = getFormValues(user);
  const values = Form.useWatch([], form) as UserFormValues | undefined;
  const isDirty =
    values != null &&
    !isEmptyObj(getChangedFields(toInput(saved), toInput(values)));

  const [onFinish, isSubmitting] = useFormSubmit({
    form,
    submit: async (values: UserFormValues) => {
      const input = toInput(values);
      if (!user) {
        onSaved(await createUser(input));
        return;
      }

      // The rest could have changed since the list was loaded.
      const changed = getChangedFields(toInput(saved), input);
      onSaved(await updateUser(user.id, changed));
    },
    successTitle: user ? "User saved" : "User created",
    errorTitle: "Couldn't save the user",
  });

  return (
    <Form<UserFormValues>
      form={form}
      name="user"
      className={styles.form}
      labelCol={{ flex: "7rem" }}
      wrapperCol={{ flex: "1 1 0" }}
      labelAlign="left"
      colon={false}
      requiredMark={false}
      initialValues={saved}
      onFinish={onFinish}
      disabled={isSubmitting}
    >
      <Form.Item
        label="Name"
        name="name"
        rules={[{ required: true, whitespace: true, message: "Required" }]}
      >
        <Input autoComplete="off" />
      </Form.Item>

      <Form.Item
        label="Login"
        name="login"
        rules={[{ required: true, whitespace: true, message: "Required" }]}
      >
        <Input autoComplete="off" />
      </Form.Item>

      <Form.Item label="Email" name="email">
        <Input autoComplete="off" inputMode="email" placeholder="Optional" />
      </Form.Item>

      <Form.Item
        label="Password"
        name="password"
        rules={[{ required: !user, message: "Required" }]}
      >
        {/* "off" doesn't stop browsers from filling in the admin's password. */}
        <Input.Password
          autoComplete="new-password"
          placeholder={user ? "Leave blank to keep current" : undefined}
        />
      </Form.Item>

      <Form.Item label="Permissions" name="permissions">
        <Checkbox.Group
          className={styles.permissions}
          options={PERMISSION_OPTIONS.map(({ label, value }) => ({
            label,
            value,
            disabled: isSubmitting || (isMe && REQUIRED_OF_ME.includes(value)),
          }))}
        />
      </Form.Item>

      <div className={styles.buttons}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          type="primary"
          htmlType="submit"
          loading={isSubmitting}
          // A new user's form stays submittable, to show what is required.
          disabled={isSubmitting || (user != null && !isDirty)}
        >
          Save
        </Button>
      </div>
    </Form>
  );
};

type UserFormValues = Omit<UserInput, "permissions"> & {
  permissions: Permission[];
};

const PERMISSION_OPTIONS: { label: string; value: Permission }[] = [
  { label: "Can sign in", value: Permissions.SIGN_IN },
  { label: "Manage users", value: Permissions.MANAGE_USERS },
  { label: "Manage settings", value: Permissions.MANAGE_SETTINGS },
];

/** The server refuses to take these away from oneself. */
const REQUIRED_OF_ME: Permission[] = [
  Permissions.SIGN_IN,
  Permissions.MANAGE_USERS,
];

const toInput = ({ permissions, ...values }: UserFormValues): UserInput => ({
  ...values,
  permissions: permissions.reduce((bits, bit) => bits | bit, 0),
});

const getFormValues = (user: User | null): UserFormValues => ({
  name: user?.name ?? "",
  login: user?.login ?? "",
  email: user?.email ?? "",
  password: "",
  permissions: user
    ? PERMISSION_OPTIONS.map(({ value }) => value).filter((value) =>
        hasPermission(user, value),
      )
    : [Permissions.SIGN_IN],
});
