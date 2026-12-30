import clsx from "clsx";
import type { ReactNode } from "react";

import styles from "./SettingsSection.module.css";

type SettingsSectionProps = {
  title: string;
  /** Shown on the right of the title, like a save button. */
  action?: ReactNode;
  /**
   * Keeps the header in place and scrolls only the body, for long lists. Such a
   * section takes the whole page, so it must be the only one there.
   */
  scrollable?: boolean;
  children: ReactNode;
};

/** The heading and the body shared by all settings sections. */
export const SettingsSection = ({
  title,
  action,
  scrollable = false,
  children,
}: SettingsSectionProps) => (
  <section
    className={clsx(scrollable && styles.scrollable)}
    data-scrollable={scrollable || undefined}
  >
    <header className={styles.header}>
      <h2 className={styles.title}>{title}</h2>
      {action}
    </header>
    {scrollable ? <div className={styles.body}>{children}</div> : children}
  </section>
);
