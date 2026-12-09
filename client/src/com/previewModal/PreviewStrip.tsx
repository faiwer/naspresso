import { useRef, useStableCallback } from "react";

import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncEffect } from "../../core/hooks/useAsyncEffect";
import { fittedSize } from "./fittedSize";
import { isFrameEnabled, type FrameSide } from "./frameEnabled";
import { usePreviewPan } from "./pan/usePreviewPan";
import { PreviewFrame } from "./PreviewFrame";
import {
  neighborShift,
  SETTLE_MS,
  getSnapDistance,
  type SideDownloaded,
} from "./swipe/gesture";

import styles from "./PreviewModal.module.css";

type PreviewStripProps = {
  files: StorageFile[];
  pos: number;
  segments: string[];
  viewport: { element: HTMLElement; width: number; height: number };
  translateX: number;
  swipeReleasing: boolean;
  promoted: FrameSide | null;
  downloaded: SideDownloaded;
  onDownloaded: (side: keyof SideDownloaded) => void;
  /** The settle animation finished, or the transform never changed. */
  onSettled: () => void;
  /** Drops a swipe that has not passed the drag threshold. False once that swipe owns it. */
  cancelPendingSwipe: () => boolean;
  /** True while the center picture is zoomed. */
  isZoomedRef: { current: boolean };
};

/** The current image and the neighbors flush with the viewport edges. */
export const PreviewStrip = ({
  files,
  pos,
  segments,
  viewport,
  translateX,
  swipeReleasing,
  promoted,
  downloaded,
  onDownloaded,
  onSettled,
  cancelPendingSwipe,
  isZoomedRef,
}: PreviewStripProps) => {
  const centerFile = nullthrows(files[pos]);
  const leftFile = files[pos - 1] ?? null;
  const rightFile = files[pos + 1] ?? null;

  const centerImage = nullthrows(centerFile.image);
  const centerBox = fittedSize(centerImage, viewport);
  const pan = usePreviewPan({
    pos,
    swipeReleasing,
    fitted: centerBox,
    natural: centerImage,
    viewport,
    cancelPendingSwipe,
    isZoomedRef,
  });
  const leftBox = leftFile ? nullthrows(fittedBox(leftFile, viewport)) : null;
  const rightBox = rightFile
    ? nullthrows(fittedBox(rightFile, viewport))
    : null;

  const snapDistance = getSnapDistance(viewport.width, centerBox.width);
  const leftShift =
    leftBox == null
      ? 0
      : neighborShift(
          translateX,
          snapDistance,
          centerBox.width,
          leftBox.width,
          "left",
        );
  const rightShift =
    rightBox == null
      ? 0
      : neighborShift(
          translateX,
          snapDistance,
          centerBox.width,
          rightBox.width,
          "right",
        );

  const markLeft = useStableCallback(() => onDownloaded("left"));
  const markCenter = useStableCallback(() => onDownloaded("center"));
  const markRight = useStableCallback(() => onDownloaded("right"));

  const trackRef = useRef<HTMLDivElement>(null);
  useAsyncEffect(() => {
    if (swipeReleasing && !hasRunningTransform(nullthrows(trackRef.current))) {
      // Normally, the browser would fire `onTransitionEnd` when the animation
      // ends. But when the animation is not running, we need to manually call
      // `onSettled`. How can it happen? Accidentally, e.g. when `translateX`
      // of both steps of the swipe were identical. Zero value change let to
      // zero animation.
      onSettled();
    }
  }, [swipeReleasing]);

  return (
    <div
      ref={trackRef}
      className={styles.track}
      onTransitionEnd={(event) => {
        if (
          event.target === event.currentTarget &&
          event.propertyName === "transform"
        ) {
          onSettled();
        }
      }}
      style={{
        transform: `translateX(${translateX}px)`,
        ...(swipeReleasing
          ? { transition: `transform ${SETTLE_MS}ms ease-out` }
          : null),
      }}
    >
      {leftFile && (
        <PreviewFrame
          key={leftFile.name}
          file={leftFile}
          segments={segments}
          side="left"
          shift={leftShift}
          swipeReleasing={swipeReleasing}
          enabled={isFrameEnabled(
            "left",
            promoted,
            downloaded,
            rightFile != null,
          )}
          onLoad={markLeft}
          {...nullthrows(leftBox)}
        />
      )}
      <PreviewFrame
        key={centerFile.name}
        file={centerFile}
        segments={segments}
        side="center"
        shift={0}
        swipeReleasing={swipeReleasing}
        enabled
        onLoad={markCenter}
        zoomPanTransform={pan.transform}
        onPointerDown={pan.onPointerDown}
        onPointerMove={pan.onPointerMove}
        onPointerUp={pan.onPointerUp}
        onPointerCancel={pan.onPointerCancel}
        {...centerBox}
      />
      {rightFile && (
        <PreviewFrame
          key={rightFile.name}
          file={rightFile}
          segments={segments}
          side="right"
          shift={rightShift}
          swipeReleasing={swipeReleasing}
          enabled={isFrameEnabled("right", promoted, downloaded, true)}
          onLoad={markRight}
          {...nullthrows(rightBox)}
        />
      )}
    </div>
  );
};

const fittedBox = (
  file: StorageFile,
  viewport: { width: number; height: number },
) => fittedSize(nullthrows(file.image), viewport);

/** True when a CSS `transform` transition is still in progress on `element`. */
const hasRunningTransform = (element: Element): boolean =>
  element
    .getAnimations()
    .some(
      (animation) =>
        animation instanceof CSSTransition &&
        animation.transitionProperty === "transform" &&
        animation.playState !== "finished" &&
        animation.playState !== "idle",
    );
