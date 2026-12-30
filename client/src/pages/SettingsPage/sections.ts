import {
  ApiOutlined,
  LockOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import type { ComponentType } from "react";

import type { Me } from "../../api/auth.io";
import {
  hasPermission,
  Permissions,
  type Permission,
} from "../../com/me/permissions";
import type { SettingsSectionKey } from "../../core/routes";
import { AuthorizationSettings } from "./AuthorizationSettings/AuthorizationSettings";
import { OAuthSettings } from "./OAuthSettings/OAuthSettings";
import { ProfileSettings } from "./ProfileSettings/ProfileSettings";
import { UsersSettings } from "./UsersSettings/UsersSettings";

/** The groups `me` may open. A group without such sections is left out. */
export const getSettingsGroups = (me: Me): SettingsGroup[] =>
  GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter(
      ({ permission }) => permission == null || hasPermission(me, permission),
    ),
  })).filter((group) => group.sections.length > 0);

export type SettingsGroup = {
  label: string;
  sections: Section[];
};

type Section = {
  key: SettingsSectionKey;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  Content: ComponentType;
  /** Hides the section from users without it. Omit to show it to everyone. */
  permission?: Permission;
};

const GROUPS: SettingsGroup[] = [
  {
    label: "Account",
    sections: [
      {
        key: "profile",
        label: "Profile",
        Icon: UserOutlined,
        Content: ProfileSettings,
      },
      {
        key: "authorization",
        label: "Authorization",
        Icon: LockOutlined,
        Content: AuthorizationSettings,
      },
    ],
  },
  {
    label: "System",
    sections: [
      {
        key: "users",
        label: "Users",
        Icon: TeamOutlined,
        Content: UsersSettings,
        permission: Permissions.MANAGE_USERS,
      },
      {
        key: "oauth",
        label: "OAuth",
        Icon: ApiOutlined,
        Content: OAuthSettings,
        permission: Permissions.MANAGE_SETTINGS,
      },
    ],
  },
];
