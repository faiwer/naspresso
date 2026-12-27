import clsx from "clsx";
import { useRef, type CSSProperties, type RefObject } from "react";

import type { StorageFile } from "../../api/storage.io";
import {
  useAsyncEffect,
  useAsyncLayoutEffect,
} from "../../core/hooks/useAsyncEffect";
import type { FrameSide } from "./frameEnabled";
import { HdrPixel } from "./HdrPixel";
import { pickPreviewSource, type PreviewSource } from "./pickPreviewSource";
import type { CssPixels } from "./pixels";
import { PreviewImage } from "./PreviewImage";
import {
  describePreviewSource,
  usePreviewCommitCount,
  type PreviewTrace,
} from "./previewTrace";
import {
  FIT_SCALE,
  type DevicePixelRatio,
  type FitRelativeScale,
} from "./scales";
import { usePreviewImages } from "./usePreviewImages";

import styles from "./PreviewFrame.module.css";

type PreviewFrameProps = {
  trace: PreviewTrace | null;
  file: StorageFile;
  segments: string[];
  unsupportedImageMimes: ReadonlySet<string>;
  rememberedSources: Map<string, PreviewSource>;
  pixelRatio: DevicePixelRatio;
  zoom?: FitRelativeScale;
  enabled: boolean;
  side: FrameSide;
  width: CssPixels;
  height: CssPixels;
  /** `performance.now()` of the last gesture or animation step. */
  lastMotionAt: { current: number };
  /** Reports that the current slot has a paintable image. */
  onLoad?: () => void;
  /** Reports whether a larger image is loading to replace the shown one. */
  onUpgradingChange?: (upgrading: boolean) => void;
  /** Motion for the active gesture. Empty leaves the CSS placement alone. */
  style?: CSSProperties;
  ref?: RefObject<HTMLDivElement | null>;
  /** The frame's own transform transition finished. */
  onTransitionEnd?: () => void;
  onPointerDown?: (event: PointerEvent) => void;
  onPointerMove?: (event: PointerEvent) => void;
  onPointerUp?: (event: PointerEvent) => void;
  onPointerCancel?: (event: PointerEvent) => void;
};

/** One image slot. The picture is requested only while `enabled`. */
export const PreviewFrame = ({
  trace,
  file,
  segments,
  unsupportedImageMimes,
  rememberedSources,
  pixelRatio,
  zoom = FIT_SCALE,
  enabled,
  side,
  width,
  height,
  lastMotionAt,
  onLoad,
  onUpgradingChange,
  style,
  ref,
  onTransitionEnd,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: PreviewFrameProps) => {
  const entryName = file.originalName ?? file.name;
  const imageId = trace?.imageId(entryName) ?? null;

  const { visible, pending, onDecoded, onFailed, upgrading, failed } =
    usePreviewImages({
      desired: pickPreviewSource({
        segments,
        allowOriginal: !unsupportedImageMimes.has(file.mime),
        file,
        width,
        height,
        pixelRatio,
        zoom,
      }),
      enabled,
      // No need to upgrade the offscreen-images.
      canUpgrade: side === "center",
      rememberedSources,
      entryName,
      lastMotionAt,
      onLoad,
    });

  usePreviewCommitCount(trace, `PreviewFrame:${side}`);
  useSourceTrace({
    trace,
    imageId,
    side,
    width,
    height,
    pixelRatio,
    zoom,
    visible,
    pending,
  });

  // `side` re-reports when a neighbor frame becomes the center one.
  useAsyncEffect(() => {
    onUpgradingChange?.(upgrading);
  }, [upgrading, side]);

  return (
    <div
      ref={ref}
      className={clsx(styles.frame, styles[side])}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onTransitionEnd={(event) => {
        if (
          onTransitionEnd &&
          event.target === event.currentTarget &&
          event.propertyName === "transform"
        ) {
          onTransitionEnd();
        }
      }}
      style={{ width, height, ...style }}
    >
      {visible == null && (
        <div
          className={clsx(styles.skeleton, failed && styles.failed)}
          role={failed ? "img" : undefined}
          aria-label={failed ? `Failed to load ${file.name}` : undefined}
        />
      )}
      <HdrPixel file={file} />
      {[visible, pending].map((source) =>
        source == null ? null : (
          <PreviewImage
            // Important! Do not re-create the image when the source switches.
            key={source.url}
            source={source}
            trace={trace}
            imageId={imageId}
            side={side}
            name={file.name}
            visible={source === visible}
            onDecoded={onDecoded}
            onFailed={onFailed}
          />
        ),
      )}
    </div>
  );
};

type UseSourceTraceArgs = SourceSnapshot & {
  trace: PreviewTrace | null;
  imageId: number | null;
  width: CssPixels;
  height: CssPixels;
  pixelRatio: DevicePixelRatio;
  zoom: FitRelativeScale;
};

/** Reports the frame's source changes to the trace. */
const useSourceTrace = ({
  trace,
  imageId,
  side,
  width,
  height,
  pixelRatio,
  zoom,
  visible,
  pending,
}: UseSourceTraceArgs) => {
  const previousRef = useRef<SourceSnapshot | null>(null);

  useAsyncLayoutEffect(() => {
    if (!trace) return;

    const last = previousRef.current;
    const image = {
      imageId,
      side,
      fittedWidth: width,
      fittedHeight: height,
      pixelRatio,
      sourceZoom: zoom,
      visible: describePreviewSource(visible),
    };

    if (pending && last?.pending !== pending) {
      trace.mark("image:selected", {
        ...image,
        pending: describePreviewSource(pending),
        superseded: describePreviewSource(last?.pending ?? null),
      });
    }

    if (visible && (last?.visible !== visible || last.side !== side)) {
      trace.mark("image:visible-commit", {
        ...image,
        previousVisible: describePreviewSource(last?.visible ?? null),
        previousSide: last?.side ?? null,
      });
    }

    if (side === "center") {
      trace.showCenter(image);
    }

    previousRef.current = { visible, pending, side };
  }, [visible, pending, side, width, height, pixelRatio, zoom]);
};

type SourceSnapshot = {
  visible: PreviewSource | null;
  pending: PreviewSource | null;
  side: FrameSide;
};
