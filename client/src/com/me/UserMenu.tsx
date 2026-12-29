import { LogoutOutlined, UserOutlined } from "@ant-design/icons";
import { Dropdown } from "antd";

import { logout } from "../../api/auth";
import { useAsync } from "../../core/hooks/useAsync";
import { useErrorToast } from "../../core/hooks/useErrorToast";
import { IconButton } from "../core/IconButton";
import { useMeContextX } from "./context";

/** The profile button of a signed-in user, with the account actions in a menu. */
export const UserMenu = () => {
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
