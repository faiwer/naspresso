import type { ReactNode } from "react";

import styles from "./Center.module.css";

type CenterProps = {
  children: ReactNode;
};

/** Centers `children` in its parent, which must have a height. */
export const Center = ({ children }: CenterProps) => (
  <div className={styles.root}>{children}</div>
);
