import { CheckOutlined } from "@ant-design/icons";
import { Table, Typography, type TableColumnsType } from "antd";

import type { User } from "../../../api/users.io";
import {
  hasPermission,
  isAdmin,
  Permissions,
} from "../../../com/me/permissions";
import { formatDate } from "../../../core/helpers/date";
import { useMediaQuery } from "../../../core/hooks/useMediaQuery";
import { UserActions } from "./UserActions";

import styles from "./UsersTable.module.css";

type UsersTableProps = {
  users: User[];
  onEdit: (user: User) => void;
  onDeleted: (user: User) => void;
};

export const UsersTable = ({ users, onEdit, onDeleted }: UsersTableProps) => {
  const isMobile = useMediaQuery("(width < 61rem)");

  const columns: TableColumnsType<User> = [
    ...INFO_COLUMNS,
    ...(isMobile ? [] : DATE_COLUMNS),
    {
      key: "actions",
      width: 1,
      render: (_, user) => (
        <UserActions user={user} onEdit={onEdit} onDeleted={onDeleted} />
      ),
    },
  ];

  return (
    <Table<User>
      className={styles.root}
      rowKey="id"
      columns={columns}
      dataSource={users}
      pagination={false}
      size="small"
      locale={{ emptyText: "No users found" }}
    />
  );
};

const INFO_COLUMNS: TableColumnsType<User> = [
  {
    title: "Name",
    dataIndex: "name",
    className: styles.name,
    render: (name: string, user) => (
      <>
        <div>{name}</div>
        <div className={styles.details}>
          <Typography.Text type="secondary">{user.login}</Typography.Text>
          {!hasPermission(user, Permissions.SIGN_IN) && (
            <Typography.Text type="danger">disabled</Typography.Text>
          )}
        </div>
      </>
    ),
  },
  {
    title: "Admin",
    key: "admin",
    width: 1,
    align: "center",
    render: (_, user) => isAdmin(user) && <CheckOutlined aria-label="Admin" />,
  },
];

const DATE_COLUMNS: TableColumnsType<User> = [
  {
    title: "Joined",
    dataIndex: "createdAt",
    width: 1,
    className: styles.shrink,
    render: formatDate,
  },
  {
    title: "Last login",
    dataIndex: "lastLoginAt",
    width: 1,
    className: styles.shrink,
    render: (lastLoginAt: number | null) =>
      lastLoginAt == null ? (
        <Typography.Text type="secondary">never</Typography.Text>
      ) : (
        formatDate(lastLoginAt)
      ),
  },
];
