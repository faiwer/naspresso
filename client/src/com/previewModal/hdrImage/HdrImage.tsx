import { useImperativeHandle, useRef, useState, type Ref } from "react";

import { nullthrows } from "../../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../../core/hooks/useAsyncEffect";
import { createImageHandle, type ImageHandle } from "./createImageHandle";

type HdrImageProps = {
  ref?: Ref<ImageHandle>;
  /** Read once. Use `key` to show another file. */
  src: string;
  alt: string;
  className?: string;
  "aria-hidden"?: boolean;
  /** These three are for `<img>` only. A canvas has no use for them. */
  draggable?: boolean;
  loading?: "eager" | "lazy";
  decoding?: "async" | "sync" | "auto";
  onLoad: () => void;
  onError: () => void;
};

/**
 * A stand-in for `<img>` that shows a gain-map JPEG on an HDR canvas. Android
 * Chrome freezes while it zooms an `<img>` this large, but not a canvas.
 */
export const HdrImage = ({
  ref,
  src,
  alt,
  className,
  "aria-hidden": ariaHidden,
  onLoad,
  onError,
}: HdrImageProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [handle] = useState(() => createImageHandle(src));
  useImperativeHandle(ref, () => handle, [handle]);

  useAsyncLayoutEffect(() => {
    void handle.start(nullthrows(canvasRef.current), { onLoad, onError });
    return () => handle.removeAttribute("src");
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={ariaHidden}
    />
  );
};
