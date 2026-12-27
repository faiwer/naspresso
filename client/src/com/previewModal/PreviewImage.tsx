import clsx from "clsx";
import { useRef } from "react";

import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import { useIsUnmounted } from "../../core/hooks/useIsUnmounted";
import type { FrameSide } from "./frameEnabled";
import type { ImageHandle } from "./hdrImage/createImageHandle";
import { HdrImage } from "./hdrImage/HdrImage";
import type { PreviewSource } from "./pickPreviewSource";
import { describePreviewSource, type PreviewTrace } from "./previewTrace";

import styles from "./PreviewFrame.module.css";

type PreviewImageProps = {
  source: PreviewSource;
  trace: PreviewTrace | null;
  imageId: number | null;
  side: FrameSide;
  /** Used for the alt attirbute. */
  name: string;
  /** Whether the image is visible. */
  visible: boolean;
  /** Report when the image is successfully decoded. */
  onDecoded: (src: string) => void;
  /** Report when the image fails to decode or load. */
  onFailed: (src: string) => void;
};

export const PreviewImage = ({
  source,
  trace,
  imageId,
  side,
  name,
  visible,
  onDecoded,
  onFailed,
}: PreviewImageProps) => {
  const src = source.url;
  const Img = source.renderer === "hdrCanvas" ? HdrImage : "img";
  const imageRef = useRef<ImageHandle>(null);
  const decoding = useRef(false);
  const isUnmounted = useIsUnmounted();
  const outcomeRef = useRef<"pending" | "decoded" | "failed">("pending");
  const slotRef = useSlotRef({ imageId, side, source });

  const onLoad = async (image: ImageHandle) => {
    // onLoad can be called twice (from the effect and from <img/>.onLoad)
    if (decoding.current) return;
    decoding.current = true;

    trace?.mark("image:load", describeImage(image, slotRef));
    const start = trace?.mark(
      "image:decode-start",
      describeImage(image, slotRef),
    );

    try {
      await image.decode();
      if (!isUnmounted.current) {
        if (trace && start != null) {
          outcomeRef.current = "decoded";
          const detail = describeImage(image, slotRef);
          const end = trace.mark("image:decoded", detail);
          trace.measure("image:decode", start, end, detail);
        }
        onDecoded(src);
      }
    } catch {
      if (!isUnmounted.current) {
        if (trace && start != null) {
          outcomeRef.current = "failed";
          const detail = describeImage(image, slotRef);
          const end = trace.mark("image:decode-failed", detail);
          trace.measure("image:decode", start, end, {
            ...detail,
            failed: true,
          });
        }
        onFailed(src);
      }
    }
  };

  useAsyncLayoutEffect(() => {
    const image = nullthrows(imageRef.current);
    trace?.mark("image:mounted", describeImage(image, slotRef));
    if (image.complete && image.naturalWidth > 0) {
      void onLoad(image);
    }

    return () => {
      if (trace && outcomeRef.current === "pending") {
        trace.mark("image:discarded", describeImage(image, slotRef));
      }
      // Abort the HTTP request. Allow the server to drop the work if needed.
      image.removeAttribute("src");
    };
  }, []);

  return (
    <Img
      ref={(image: ImageHandle | null) => {
        imageRef.current = image;
      }}
      className={clsx(styles.image, !visible && styles.pendingImage)}
      alt={visible ? name : ""}
      aria-hidden={!visible}
      draggable={false}
      // Load the image immediately.
      loading="eager"
      // Decode the image off the main thread.
      decoding="async"
      onLoad={() => {
        const image = imageRef.current;
        if (image) {
          void onLoad(image);
        }
      }}
      onError={() => {
        if (!isUnmounted.current) {
          if (trace && imageRef.current) {
            outcomeRef.current = "failed";
            trace.mark(
              "image:load-failed",
              describeImage(imageRef.current, slotRef),
            );
          }
          onFailed(src);
        }
      }}
      src={src}
    />
  );
};

type Slot = Pick<PreviewImageProps, "imageId" | "side" | "source">;

/** The image can move to another side while it's loading or decoding. */
const useSlotRef = (slot: Slot) => {
  const slotRef = useRef(slot);

  useAsyncLayoutEffect(() => {
    slotRef.current = slot;
  }, [slot.side]);

  return slotRef;
};

const describeImage = (image: ImageHandle, slotRef: { current: Slot }) => {
  const { imageId, side, source } = slotRef.current;
  return {
    imageId,
    side,
    source: describePreviewSource(source),
    naturalWidth: image.naturalWidth,
    naturalHeight: image.naturalHeight,
  };
};
