import { Tooltip } from "antd";
import clsx from "clsx";

import { startOAuth, type OAuthIntent } from "../../api/oauth";
import type { OAuthProviderId } from "../../api/oauth.io";
import { IconButton } from "../core/IconButton";
import { OAUTH_PROVIDERS } from "./providers";

import styles from "./ProviderButtons.module.css";

type ProviderButtonsProps = {
  providerIds: OAuthProviderId[];
  intent: OAuthIntent;
  className?: string;
};

/** A row of icons. Each one opens the provider's page. */
export const ProviderButtons = ({
  providerIds,
  intent,
  className,
}: ProviderButtonsProps) => (
  <div className={clsx(styles.root, className)}>
    {OAUTH_PROVIDERS.filter(({ id }) => providerIds.includes(id)).map(
      ({ id, label, Icon }) => {
        const title = `${ACTIONS[intent]} ${label}`;
        return (
          <Tooltip key={id} title={title}>
            <IconButton
              icon={<Icon />}
              label={title}
              size="medium"
              onClick={() => startOAuth(id, intent)}
            />
          </Tooltip>
        );
      },
    )}
  </div>
);

const ACTIONS: Record<OAuthIntent, string> = {
  login: "Sign in with",
  link: "Connect",
};
