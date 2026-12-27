import { useRef, useStableCallback } from "react";

import type { StorageFile } from "../../api/storage.io";
import { hasRunningTransform } from "../../core/helpers/animations";
import { nullthrows } from "../../core/helpers/nullthrows";
import {
  useAsyncEffect,
  useAsyncLayoutEffect,
} from "../../core/hooks/useAsyncEffect";
import type { PreviewSession } from "./context";
import { PreviewControls } from "./controls/PreviewControls";
import { fittedSize, type Viewport } from "./fittedSize";
import { isFrameEnabled, type FrameSide } from "./frameEnabled";
import { usePreviewPan } from "./pan/usePreviewPan";
import type { PreviewSource } from "./pickPreviewSource";
import { asCssPixels, asImagePixelSize, type CssPixels } from "./pixels";
import { PreviewFrame } from "./PreviewFrame";
import { usePreviewCommitCount, type PreviewTrace } from "./previewTrace";
import {
  neighborShift,
  SETTLE_MS,
  getSnapDistance,
  type SideDownloaded,
} from "./swipe/gesture";
import { useFrameMotion } from "./useFrameMotion";

import styles from "./PreviewModal.module.css";

type PreviewStripProps = Pick<
  React.ComponentProps<typeof PreviewControls>,
  "onClose" | "onNavigate"
> & {
  trace: PreviewTrace | null;
  files: StorageFile[];
  pos: number;
  session: PreviewSession;
  rememberedSources: Map<string, PreviewSource>;
  viewport: Viewport & { element: HTMLElement };
  translateX: CssPixels;
  swipeReleasing: boolean;
  promoted: FrameSide | null;
  downloaded: SideDownloaded;
  onDownloaded: (side: keyof SideDownloaded) => void;
  /** The swipe settle animation finished, or the transform never changed. */
  onSwipeSettled: () => void;
  /** Drops a swipe that has not passed the drag threshold. False once that swipe owns it. */
  cancelPendingSwipe: () => boolean;
  /** Blocks swipe while scale differs from 1 or the spring is running. */
  isZoomedRef: { current: boolean };
  /** Reports whether the center frame is loading a larger image. */
  onUpgradingChange: (upgrading: boolean) => void;
  /** Target for the <PreviewControls/>'s React portal. */
  controlsContainer: HTMLElement;
};

/** The current image and the neighbors flush with the viewport edges. */
export const PreviewStrip = ({
  trace,
  files,
  pos,
  session,
  rememberedSources,
  viewport,
  translateX,
  swipeReleasing,
  promoted,
  downloaded,
  onDownloaded,
  onSwipeSettled,
  cancelPendingSwipe,
  isZoomedRef,
  onUpgradingChange,
  onNavigate,
  onClose,
  controlsContainer,
}: PreviewStripProps) => {
  const { pixelRatio } = viewport;
  const centerFile = nullthrows(files[pos]);
  const leftFile = files[pos - 1] ?? null;
  const rightFile = files[pos + 1] ?? null;

  const centerImage = asImagePixelSize(nullthrows(centerFile.image));
  const { size: centerBox, actualScale } = fittedSize(centerImage, viewport);
  const pan = usePreviewPan({
    trace,
    pos,
    swipeReleasing,
    fitted: centerBox,
    actualScale,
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
      ? asCssPixels(0)
      : neighborShift(
          translateX,
          snapDistance,
          centerBox.width,
          leftBox.width,
          "left",
        );
  const rightShift =
    rightBox == null
      ? asCssPixels(0)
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
  const centerFrameRef = useRef<HTMLDivElement>(null);
  const leftMotionStyle = useFrameMotion({
    side: "left",
    shift: leftShift,
    swipeReleasing,
  });
  const centerMotionStyle = useFrameMotion({
    side: "center",
    zoomPanTransform: pan.transform,
    zoomPanReleasing: pan.releasing,
    onZoomPanSettled: pan.onSettled,
    frameRef: centerFrameRef,
  });
  const rightMotionStyle = useFrameMotion({
    side: "right",
    shift: rightShift,
    swipeReleasing,
  });

  const lastMotionAt = useRef(-Infinity);
  useAsyncLayoutEffect(
    // A cleanup skips the initial mount, which is not a motion.
    () => () => {
      lastMotionAt.current = performance.now();
    },
    [translateX, pan.transform],
  );

  usePreviewCommitCount(trace, "PreviewStrip");

  useAsyncEffect(() => {
    if (swipeReleasing && !hasRunningTransform(nullthrows(trackRef.current))) {
      // Normally, the browser would fire `onTransitionEnd` when the animation
      // ends. But when the animation is not running, we need to manually call
      // `onSettled`. How can it happen? Accidentally, e.g. when `translateX`
      // of both steps of the swipe were identical. Zero value change let to
      // zero animation.
      onSwipeSettled();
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
          onSwipeSettled();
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
          trace={trace}
          key={leftFile.name}
          file={leftFile}
          segments={session.segments}
          unsupportedImageMimes={session.unsupportedImageMimes}
          rememberedSources={rememberedSources}
          lastMotionAt={lastMotionAt}
          pixelRatio={pixelRatio}
          side="left"
          style={leftMotionStyle}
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
        trace={trace}
        key={centerFile.name}
        file={centerFile}
        segments={session.segments}
        unsupportedImageMimes={session.unsupportedImageMimes}
        rememberedSources={rememberedSources}
        lastMotionAt={lastMotionAt}
        pixelRatio={pixelRatio}
        zoom={pan.sourceScale}
        side="center"
        style={{ ...centerMotionStyle, cursor: pan.cursor }}
        ref={centerFrameRef}
        onTransitionEnd={pan.onSettled}
        enabled
        onLoad={markCenter}
        onUpgradingChange={onUpgradingChange}
        onPointerDown={pan.onPointerDown}
        onPointerMove={pan.onPointerMove}
        onPointerUp={pan.onPointerUp}
        onPointerCancel={pan.onPointerCancel}
        {...centerBox}
      />
      {rightFile && (
        <PreviewFrame
          trace={trace}
          key={rightFile.name}
          file={rightFile}
          segments={session.segments}
          unsupportedImageMimes={session.unsupportedImageMimes}
          rememberedSources={rememberedSources}
          lastMotionAt={lastMotionAt}
          pixelRatio={pixelRatio}
          side="right"
          style={rightMotionStyle}
          enabled={isFrameEnabled("right", promoted, downloaded, true)}
          onLoad={markRight}
          {...nullthrows(rightBox)}
        />
      )}
      <PreviewControls
        trace={trace}
        viewport={viewport.element}
        pos={pos}
        count={session.files.length}
        hasMore={session.hasMore}
        isLoading={session.isLoading}
        onNavigate={onNavigate}
        onClose={onClose}
        presets={pan.presets}
        file={centerFile}
        segments={session.segments}
        container={controlsContainer}
      />
    </div>
  );
};

const fittedBox = (file: StorageFile, viewport: Viewport) =>
  fittedSize(asImagePixelSize(nullthrows(file.image)), viewport).size;
