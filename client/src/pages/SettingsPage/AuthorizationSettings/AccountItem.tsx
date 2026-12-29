import { CloseOutlined } from "@ant-design/icons";
import { Button, Popconfirm, Tooltip, Typography } from "antd";

import { deleteOAuthLink } from "../../../api/oauth";
import type { OAuthLink } from "../../../api/oauth.io";
import { OAUTH_PROVIDER_BY_ID } from "../../../com/oauth/providers";
import { useAsync } from "../../../core/hooks/useAsync";
import { useErrorToast } from "../../../core/hooks/useErrorToast";

import styles from "./AccountItem.module.css";

type AccountItemProps = {
  link: OAuthLink;
  onDisconnected: () => void;
};

export const AccountItem = ({
  link: { provider, providerUserId, displayName, email },
  onDisconnected,
}: AccountItemProps) => {
  const { label, Icon } = OAUTH_PROVIDER_BY_ID[provider];

  const [disconnect, isDisconnecting, error] = useAsync(() =>
    deleteOAuthLink(provider, providerUserId),
  );

  useErrorToast(error, { title: "Couldn't disconnect the account" });

  return (
    <li className={styles.root}>
      <Tooltip title={label}>
        <Icon className={styles.icon} />
      </Tooltip>
      <span className={styles.text}>
        {displayName ?? email ?? label}{" "}
        {displayName != null && email != null && (
          <Typography.Text type="secondary">{email}</Typography.Text>
        )}
      </span>
      <Popconfirm
        title="Disconnect this account?"
        description="You won't be able to sign in with it."
        okText="Disconnect"
        okButtonProps={{ danger: true }}
        onConfirm={() => void disconnect().then(onDisconnected, () => {})}
      >
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined />}
          aria-label={`Disconnect ${label}`}
          loading={isDisconnecting}
        />
      </Popconfirm>
    </li>
  );
};
