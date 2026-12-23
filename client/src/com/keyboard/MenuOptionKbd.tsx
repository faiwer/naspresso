import styles from "./MenuOptionKbd.module.css";

type MenuOptionKbdProps = {
  chord: string;
};

/** The shortcut shown at the trailing edge of a menu option. */
export const MenuOptionKbd = ({ chord }: MenuOptionKbdProps) => (
  <kbd className={styles.key}>{chord}</kbd>
);
