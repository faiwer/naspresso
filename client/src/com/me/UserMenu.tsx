import {
  LogoutOutlined,
  SettingOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Dropdown } from "antd";
import { Link } from "react-router";

import { logout } from "../../api/auth";
import type { Me } from "../../api/auth.io";
import { useAsync } from "../../core/hooks/useAsync";
import { useErrorToast } from "../../core/hooks/useErrorToast";
import { routes } from "../../core/routes";
import { IconButton } from "../core/IconButton";
import { useMeContextX } from "./context";

import styles from "./UserMenu.module.css";

type UserMenuProps = {
  me: Me;
};

/** The profile button of a signed-in user, with the account actions in a menu. */
export const UserMenu = ({ me }: UserMenuProps) => {
  const { setMe } = useMeContextX();

  const [signOut, isSigningOut, error] = useAsync(async () => {
    await logout();
    setMe(null);
  });

  useErrorToast(error, { title: "Couldn't log out" });

  return (
    <Dropdown
      trigger={["click"]}
      placement="bottomRight"
      destroyOnHidden
      menu={{
        items: [
          {
            key: "name",
            type: "group",
            label: (
              <span className={styles.name}>
                <UserOutlined className={styles.icon} />
                {me.name}
              </span>
            ),
          },
          { type: "divider" },
          {
            key: "settings",
            icon: <SettingOutlined />,
            label: <Link to={routes.settings()}>Settings</Link>,
          },
          {
            key: "logout",
            icon: <LogoutOutlined />,
            label: "Log out",
            disabled: isSigningOut,
            onClick: () => void signOut(),
          },
        ],
      }}
    >
      <IconButton
        icon={<UserOutlined />}
        label="Account"
        size="medium"
        aria-haspopup="menu"
      />
    </Dropdown>
  );
};
