import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseOutlined,
  LoadingOutlined,
} from "@ant-design/icons";
import clsx from "clsx";

import { usePreviewChrome } from "./usePreviewChrome";

import styles from "./PreviewControls.module.css";

type PreviewControlsProps = {
  viewport: HTMLDivElement;
  pos: number;
  count: number;
  /** More files may follow the last one. */
  hasMore: boolean;
  /** More files are on the way. */
  isLoading: boolean;
  onNavigate: (delta: -1 | 1) => void;
  onClose: () => void;
};

/** Mouse controls over the preview: arrows, close, and the current position. */
export const PreviewControls = ({
  viewport,
  pos,
  count,
  hasMore,
  isLoading,
  onNavigate,
  onClose,
}: PreviewControlsProps) => {
  const chrome = usePreviewChrome(viewport);
  const isLast = pos === count - 1;
  const waiting = isLast && isLoading;

  return (
    <div
      className={clsx(styles.layer, chrome.visible && styles.visible)}
      onPointerOver={chrome.onPointerOver}
      onPointerOut={chrome.onPointerOut}
    >
      {pos > 0 && (
        <div
          className={clsx(styles.button, styles.left)}
          onClick={() => onNavigate(-1)}
        >
          <ArrowLeftOutlined />
        </div>
      )}
      {(!isLast || hasMore) && (
        <div
          className={clsx(
            styles.button,
            styles.right,
            waiting && styles.disabled,
          )}
          onClick={() => {
            if (!waiting) {
              onNavigate(1);
            }
          }}
        >
          {waiting ? <LoadingOutlined /> : <ArrowRightOutlined />}
        </div>
      )}
      <div className={clsx(styles.button, styles.close)} onClick={onClose}>
        <CloseOutlined />
      </div>
      <div className={styles.counter}>
        {pos + 1} / {count}
        {hasMore && "+"}
      </div>
    </div>
  );
};
