import { LoadingOutlined } from "@ant-design/icons";
import clsx from "clsx";

import styles from "./UpgradeIndicator.module.css";

type UpgradeIndicatorProps = {
  visible: boolean;
};

/** Tells that the shown image is a stand-in while a larger one loads. */
export const UpgradeIndicator = ({ visible }: UpgradeIndicatorProps) => (
  <div
    className={clsx(styles.indicator, visible && styles.visible)}
    aria-hidden
  >
    <LoadingOutlined />
  </div>
);
