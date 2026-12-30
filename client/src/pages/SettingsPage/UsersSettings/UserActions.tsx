import { DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { App, Button, Popconfirm } from "antd";

import { deleteUser } from "../../../api/users";
import type { User } from "../../../api/users.io";
import { useMeX } from "../../../com/me/context";
import { useAsync } from "../../../core/hooks/useAsync";
import { useErrorToast } from "../../../core/hooks/useErrorToast";

import styles from "./UserActions.module.css";

type UserActionsProps = {
  user: User;
  onEdit: (user: User) => void;
  onDeleted: (user: User) => void;
};

/** The buttons of a row. */
export const UserActions = ({ user, onEdit, onDeleted }: UserActionsProps) => {
  const { me } = useMeX();
  const { notification } = App.useApp();
  const isMe = user.id === me.id;

  const [remove, isRemoving, error] = useAsync(async () => {
    await deleteUser(user.id);
    notification.success({ title: "User deleted", placement: "bottomRight" });
    onDeleted(user);
  });

  useErrorToast(error, { title: "Couldn't delete the user" });

  return (
    <div className={styles.root}>
      <Button
        type="text"
        size="small"
        icon={<EditOutlined />}
        aria-label={`Edit ${user.name}`}
        onClick={() => onEdit(user)}
      />
      <Popconfirm
        title={`Delete ${user.name}?`}
        description="This can't be undone. The files stay."
        okText="Delete"
        okButtonProps={{ danger: true }}
        placement="topRight"
        disabled={isMe}
        onConfirm={() => void remove().catch(() => {})}
      >
        <Button
          type="text"
          size="small"
          danger
          icon={<DeleteOutlined />}
          aria-label={`Delete ${user.name}`}
          title={isMe ? "You can't delete your own account" : undefined}
          disabled={isMe}
          loading={isRemoving}
        />
      </Popconfirm>
    </div>
  );
};
