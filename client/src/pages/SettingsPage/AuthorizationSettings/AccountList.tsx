import { Tooltip, Typography } from "antd";
import { useState } from "react";

import { startOAuthLink } from "../../../api/oauth";
import type { OAuthLink, OAuthProviderId } from "../../../api/oauth.io";
import { IconButton } from "../../../com/core/IconButton";
import { OAUTH_PROVIDERS } from "../../../com/oauth/providers";
import { AccountItem } from "./AccountItem";

import styles from "./AccountList.module.css";

type AccountListProps = {
  initialLinks: OAuthLink[];
  /** Providers that accept new accounts. */
  enabledIds: OAuthProviderId[];
};

export const AccountList = ({ initialLinks, enabledIds }: AccountListProps) => {
  const [links, setLinks] = useState(initialLinks);
  const providers = OAUTH_PROVIDERS.filter(({ id }) => enabledIds.includes(id));

  if (links.length === 0 && providers.length === 0) {
    return (
      <Typography.Text type="secondary">
        Signing in through other services is not set up.
      </Typography.Text>
    );
  }

  return (
    <div className={styles.root}>
      {links.length > 0 && (
        <ul className={styles.list}>
          {links.map((link) => (
            <AccountItem
              key={`${link.provider}:${link.providerUserId}`}
              link={link}
              onDisconnected={() =>
                setLinks((prev) => prev.filter((item) => item !== link))
              }
            />
          ))}
        </ul>
      )}

      {providers.length > 0 && (
        <div>
          <h3 className={styles.title}>Connect an account</h3>
          <div className={styles.providers}>
            {providers.map(({ id, label, Icon }) => (
              <Tooltip key={id} title={`Connect ${label}`}>
                <IconButton
                  icon={<Icon />}
                  label={`Connect ${label}`}
                  size="medium"
                  onClick={() => startOAuthLink(id)}
                />
              </Tooltip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
