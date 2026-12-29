import type { ReactNode } from "react";

import styles from "./SettingsSection.module.css";

type SettingsSectionProps = {
  title: string;
  children: ReactNode;
};

/** The heading and the body shared by all settings sections. */
export const SettingsSection = ({ title, children }: SettingsSectionProps) => (
  <section>
    <h2 className={styles.title}>{title}</h2>
    {children}
  </section>
);
