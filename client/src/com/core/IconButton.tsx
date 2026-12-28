import clsx from "clsx";
import type { ReactNode } from "react";

import styles from "./IconButton.module.css";

type IconButtonProps = {
  icon: ReactNode;
  /** Names the action for screen readers, since the button has no text. */
  label: string;
  size: "medium";
  theme?: "default";
  onClick?: () => void;
};

/** A bare icon that gets a round background on hover. */
export const IconButton = ({
  icon,
  label,
  size,
  theme = "default",
  onClick,
}: IconButtonProps) => (
  <button
    type="button"
    className={clsx(styles.root, styles[size], styles[theme])}
    aria-label={label}
    onClick={onClick}
  >
    {icon}
  </button>
);
