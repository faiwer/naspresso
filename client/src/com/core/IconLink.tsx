import clsx from "clsx";
import type { ReactNode } from "react";
import { Link } from "react-router";

import styles from "./IconButton.module.css";

type IconLinkProps = {
  icon: ReactNode;
  /** Names the target for screen readers, since the link has no text. */
  label: string;
  size: "medium";
  theme?: "default";
  to: string;
};

/** A link that looks like an `IconButton`. */
export const IconLink = ({
  icon,
  label,
  size,
  theme = "default",
  to,
}: IconLinkProps) => (
  <Link
    className={clsx(styles.root, styles[size], styles[theme])}
    to={to}
    aria-label={label}
  >
    {icon}
  </Link>
);
