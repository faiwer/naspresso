import clsx from "clsx";
import { NavLink } from "react-router";

import { routes } from "../../../core/routes";
import type { SettingsGroup } from "../sections";

import styles from "./SettingsNav.module.css";

type SettingsNavProps = {
  groups: SettingsGroup[];
  className?: string;
};

/** Links to the settings sections: the desktop sidebar and the mobile root view. */
export const SettingsNav = ({ groups, className }: SettingsNavProps) => (
  <nav className={clsx(styles.root, className)} aria-label="Settings">
    {groups.map((group) => (
      <div key={group.label} className={styles.group}>
        <span className={styles.groupLabel}>{group.label}</span>
        {group.sections.map(({ key, label, Icon }) => (
          <NavLink
            key={key}
            to={routes.settings(key)}
            className={({ isActive }) =>
              clsx(styles.item, isActive && styles.active)
            }
          >
            <Icon />
            {label}
          </NavLink>
        ))}
      </div>
    ))}
  </nav>
);
