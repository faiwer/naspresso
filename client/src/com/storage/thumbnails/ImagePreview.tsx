import { useRef, type CSSProperties } from "react";

import { getPreviewSrcSet } from "../../../api/media";
import { getEntryPath } from "../../../api/storage";
import type { ImageMetadata, StorageFile } from "../../../api/storage.io";
import { Image } from "../../image/Image";
import { useIsPreviewModalOpen } from "../../previewModal/context";
import { usePreviewJob } from "../queue/usePreviewJob";

import styles from "./StorageThumbnails.module.css";

type ImagePreviewProps = {
  file: StorageFile;
  /** `file.image`, known to be present. */
  image: ImageMetadata;
  /** Position in the feed. */
  index: number;
};

/**
 * The preview in a box shaped like the image's headers; a placeholder until it
 * loads, or for good when the server can't make one.
 */
export const ImagePreview = ({ file, image, index }: ImagePreviewProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const preview = usePreviewJob(
    ref,
    getEntryPath(file),
    index,
    file.hasPreview,
  );
  const paused = useIsPreviewModalOpen();

  return (
    <div ref={ref} className={styles.preview} style={getPreviewStyle(image)}>
      {!paused && (
        <Image
          width={image.width}
          height={image.height}
          srcSet={getPreviewSrcSet(file)}
          loading="eager"
          enabled={preview.enabled}
          onLoad={preview.onLoad}
          onError={preview.onError}
        />
      )}
    </div>
  );
};

/**
 * Fits the preview in its square frame with the image's proportions: full
 * width when landscape, full height when portrait.
 */
const getPreviewStyle = ({ width, height }: ImageMetadata): CSSProperties => {
  const aspectRatio = `${width} / ${height}`;
  return width >= height
    ? { aspectRatio, width: "100%" }
    : { aspectRatio, height: "100%" };
};
