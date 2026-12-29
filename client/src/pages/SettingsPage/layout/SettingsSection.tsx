import type { ReactNode } from "react";

import styles from "./SettingsSection.module.css";

type SettingsSectionProps = {
  title: string;
  /** Shown on the right of the title, like a save button. */
  action?: ReactNode;
  children: ReactNode;
};

/** The heading and the body shared by all settings sections. */
export const SettingsSection = ({
  title,
  action,
  children,
}: SettingsSectionProps) => (
  <section>
    <header className={styles.header}>
      <h2 className={styles.title}>{title}</h2>
      {action}
    </header>
    {children}
  </section>
);
