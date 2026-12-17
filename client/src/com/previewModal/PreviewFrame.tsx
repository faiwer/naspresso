import clsx from "clsx";
import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type RefObject,
} from "react";

import type { StorageFile } from "../../api/storage.io";
import type { FrameSide } from "./frameEnabled";
import { useResizeImage } from "./useResizeImage";

import styles from "./PreviewFrame.module.css";

type PreviewFrameProps = {
  file: StorageFile;
  segments: string[];
  enabled: boolean;
  side: FrameSide;
  width: number;
  height: number;
  /** Fires once the image has downloaded, including from cache. */
  onLoad?: () => void;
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
  file,
  segments,
  enabled,
  side,
  width,
  height,
  onLoad,
  style,
  ref,
  onTransitionEnd,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: PreviewFrameProps) => {
  const imageRef = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    const image = imageRef.current;
    // A decoded image does not fire `load` again when its slot changes.
    if (enabled && image?.complete && image.naturalWidth > 0) {
      onLoad?.();
    }
  }, [enabled, onLoad]);

  const imageSrc = useResizeImage({ segments, file, width, height, enabled });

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
      {enabled && imageSrc && (
        <img
          ref={imageRef}
          className={styles.image}
          // Pass it before `src` to ensure the cached images are handled correctly.
          onLoad={() => {
            onLoad?.();
            // Decode the image early because decoding can block (YES!) the main
            // thread, making the entire page unresponsive during a swipe.
            imageRef.current!.decode();
          }}
          src={imageSrc}
          alt={file.name}
          draggable={false}
        />
      )}
    </div>
  );
};
