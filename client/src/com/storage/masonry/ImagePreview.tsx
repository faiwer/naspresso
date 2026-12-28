import { useRef } from "react";

import { getPreviewSrcSet } from "../../../api/media";
import { getEntryPath } from "../../../api/storage";
import type { ImageMetadata, StorageFile } from "../../../api/storage.io";
import { Image } from "../../image/Image";
import { useIsPreviewModalOpen } from "../../previewModal/context";
import { usePreviewJob } from "../queue/usePreviewJob";

import styles from "./StorageMasonry.module.css";

type ImagePreviewProps = {
  file: StorageFile;
  /** `file.image`, known to be present. */
  image: ImageMetadata;
  /** Position in the feed. */
  index: number;
};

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
    <div
      ref={ref}
      className={styles.preview}
      style={{ aspectRatio: `${image.width} / ${image.height}` }}
    >
      <div className={styles.previewFill}>
        {!paused && (
          <Image
            width={image.width}
            height={image.height}
            srcSet={getPreviewSrcSet(file)}
            loading="eager"
            alt={file.name}
            enabled={preview.enabled}
            onLoad={preview.onLoad}
            onError={preview.onError}
          />
        )}
      </div>
    </div>
  );
};
