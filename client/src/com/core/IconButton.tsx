import clsx from "clsx";
import type { ReactNode } from "react";

import styles from "./IconButton.module.css";

type IconButtonProps = Omit<
  JSX.IntrinsicElements["button"],
  "type" | "children" | "aria-label"
> & {
  icon: ReactNode;
  /** Names the action for screen readers, since the button has no text. */
  label: string;
  size: "medium";
  theme?: "default";
};

/**
 * A bare icon that gets a round background on hover. Other props go to the
 * `<button>`, so it can be the trigger of an antd `Dropdown`.
 */
export const IconButton = ({
  icon,
  label,
  size,
  theme = "default",
  className,
  ...rest
}: IconButtonProps) => (
  <button
    {...rest}
    type="button"
    className={clsx(styles.root, styles[size], styles[theme], className)}
    aria-label={label}
  >
    {icon}
  </button>
);
