import clsx from "clsx";
import { useRef } from "react";

import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import { useIsUnmounted } from "../../core/hooks/useIsUnmounted";

import styles from "./PreviewFrame.module.css";

type PreviewImageProps = {
  src: string;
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
  src,
  name,
  visible,
  onDecoded,
  onFailed,
}: PreviewImageProps) => {
  const imageRef = useRef<HTMLImageElement>(null);
  const decoding = useRef(false);
  const isUnmounted = useIsUnmounted();

  const onLoad = async (image: HTMLImageElement) => {
    // onLoad can be called twice (from the effect and from <img/>.onLoad)
    if (decoding.current) return;
    decoding.current = true;

    try {
      await image.decode();
      if (!isUnmounted.current) {
        onDecoded(src);
      }
    } catch {
      if (!isUnmounted.current) {
        onFailed(src);
      }
    }
  };

  useAsyncLayoutEffect(() => {
    const image = nullthrows(imageRef.current);
    if (image.complete && image.naturalWidth > 0) {
      void onLoad(image);
    }

    return () => {
      // Abort the HTTP request. Allow the server to drop the work if needed.
      image.removeAttribute("src");
    };
  }, []);

  return (
    <img
      ref={imageRef}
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
          onFailed(src);
        }
      }}
      src={src}
    />
  );
};
