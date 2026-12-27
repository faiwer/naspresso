import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseOutlined,
  LoadingOutlined,
} from "@ant-design/icons";
import clsx from "clsx";
import { createPortal, useState } from "react";

import type { StorageFile } from "../../../api/storage.io";
import { formatKeyChord } from "../../../core/helpers/keyboard";
import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import type { ZoomPresetControls } from "../pan/useZoomFrame";
import { usePreviewCommitCount, type PreviewTrace } from "../previewTrace";
import { PreviewActions } from "./PreviewActions";
import { PreviewFullscreen } from "./PreviewFullscreen";
import { INFORMATION_KEY, PreviewInformation } from "./PreviewInformation";
import { usePreviewChrome } from "./usePreviewChrome";
import { useZoomPresetKeys } from "./useZoomPresetKeys";
import { ZoomPresets } from "./ZoomPresets";

import styles from "./PreviewControls.module.css";

type PreviewControlsProps = {
  trace: PreviewTrace | null;
  viewport: HTMLElement;
  pos: number;
  count: number;
  /** More files may follow the last one. */
  hasMore: boolean;
  /** More files are on the way. */
  isLoading: boolean;
  presets: ZoomPresetControls;
  file: StorageFile;
  segments: string[];
  onNavigate: (delta: -1 | 1) => void;
  onClose: () => void;
  /** Target for the React portal. Why? In terms of HTML it should say outside
   * of the <PreviewStrip/>. But <PreviewStip/> is the data source for some of
   * the controls. */
  container: HTMLElement;
};

export const PreviewControls = (props: PreviewControlsProps) => {
  return createPortal(<PreviewControlsImpl {...props} />, props.container);
};

/** Mouse controls over the preview: navigation, zoom, and close. */
const PreviewControlsImpl = ({
  trace,
  viewport,
  pos,
  count,
  hasMore,
  isLoading,
  presets,
  file,
  segments,
  onNavigate,
  onClose,
  container,
}: PreviewControlsProps) => {
  const chrome = usePreviewChrome(viewport);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [informationOpen, setInformationOpen] = useState(false);
  const isLast = pos === count - 1;
  const waiting = isLast && isLoading;
  useZoomPresetKeys({ viewport, presets });
  usePreviewCommitCount(trace, "PreviewControls");

  // The plain "I" toggles the panel. A modified chord, like shift-I, does not.
  useAsyncEffect(
    (abortSignal) => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (formatKeyChord(event) !== INFORMATION_KEY) return;

        event.preventDefault();
        if (event.repeat) return;
        setInformationOpen((open) => !open);
      };

      viewport.ownerDocument.addEventListener("keydown", onKeyDown, {
        signal: abortSignal,
      });
    },
    [viewport],
  );

  return (
    <>
      <div
        className={clsx(
          styles.layer,
          (chrome.visible || actionsOpen) && styles.visible,
        )}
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
        <div className={styles.topRight}>
          <ZoomPresets presets={presets} container={container} />
          <PreviewFullscreen viewport={viewport} container={container} />
          <PreviewActions
            className={clsx(styles.button, styles.actions)}
            container={container}
            file={file}
            segments={segments}
            open={actionsOpen}
            onOpenChange={setActionsOpen}
            informationOpen={informationOpen}
            onToggleInformation={() => setInformationOpen((open) => !open)}
          />
          <div className={clsx(styles.button, styles.close)} onClick={onClose}>
            <CloseOutlined />
          </div>
        </div>
        <div className={styles.counter}>
          {pos + 1} / {count}
          {hasMore && "+"}
        </div>
      </div>
      {informationOpen && (
        <PreviewInformation
          file={file}
          container={container}
          onClose={() => setInformationOpen(false)}
        />
      )}
    </>
  );
};
