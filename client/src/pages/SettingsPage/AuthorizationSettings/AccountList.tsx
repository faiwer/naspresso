import { Typography } from "antd";
import { useState } from "react";

import type { OAuthLink, OAuthProviderId } from "../../../api/oauth.io";
import { ProviderButtons } from "../../../com/oauth/ProviderButtons";
import { AccountItem } from "./AccountItem";

import styles from "./AccountList.module.css";

type AccountListProps = {
  initialLinks: OAuthLink[];
  /** Providers that accept new accounts. */
  enabledIds: OAuthProviderId[];
};

export const AccountList = ({ initialLinks, enabledIds }: AccountListProps) => {
  const [links, setLinks] = useState(initialLinks);

  if (links.length === 0 && enabledIds.length === 0) {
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

      {enabledIds.length > 0 && (
        <div>
          <h3 className={styles.title}>Connect an account</h3>
          <ProviderButtons
            className={styles.providers}
            providerIds={enabledIds}
            intent="link"
          />
        </div>
      )}
    </div>
  );
};
