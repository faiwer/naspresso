import { Modal } from "antd";

import type { User } from "../../../api/users.io";
import { UserForm } from "./UserForm";

type UserFormModalProps = {
  open: boolean;
  /** `null` to create one. */
  user: User | null;
  onSaved: (user: User) => void;
  onClose: () => void;
};

export const UserFormModal = ({
  open,
  user,
  onSaved,
  onClose,
}: UserFormModalProps) => (
  <Modal
    title={user ? "Edit user" : "Add user"}
    open={open}
    footer={null}
    // The form reads its initial values only when it mounts.
    destroyOnHidden
    onCancel={onClose}
  >
    <UserForm
      key={user?.id ?? "new"}
      user={user}
      onSaved={onSaved}
      onCancel={onClose}
    />
  </Modal>
);
