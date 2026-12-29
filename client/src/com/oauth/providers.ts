import {
  FacebookFilled,
  GithubOutlined,
  GoogleOutlined,
  WindowsOutlined,
  XOutlined,
} from "@ant-design/icons";
import type { ComponentType } from "react";

import type { OAuthProviderId } from "../../api/oauth.io";

export type OAuthProviderMeta = {
  id: OAuthProviderId;
  label: string;
  Icon: ComponentType<{ className?: string }>;
};

/** All the supported providers, in display order. */
export const OAUTH_PROVIDERS: OAuthProviderMeta[] = [
  { id: "google", label: "Google", Icon: GoogleOutlined },
  { id: "facebook", label: "Facebook", Icon: FacebookFilled },
  { id: "x", label: "X (Twitter)", Icon: XOutlined },
  { id: "microsoft", label: "Microsoft", Icon: WindowsOutlined },
  { id: "github", label: "GitHub", Icon: GithubOutlined },
];

export const OAUTH_PROVIDER_BY_ID = Object.fromEntries(
  OAUTH_PROVIDERS.map((provider) => [provider.id, provider]),
) as Record<OAuthProviderId, OAuthProviderMeta>;
