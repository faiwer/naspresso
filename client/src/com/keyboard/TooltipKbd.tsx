import styles from "./TooltipKbd.module.css";

type TooltipKbdProps = {
  chord: string;
};

/** The shortcut shown inside a control's tooltip. */
export const TooltipKbd = ({ chord }: TooltipKbdProps) => (
  <kbd className={styles.key}>{chord}</kbd>
);
