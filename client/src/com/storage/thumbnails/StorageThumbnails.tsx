import { getEntryPath } from "../../../api/storage";
import { range } from "../../../core/helpers/array";
import {
  PreviewQueueProvider,
  usePreviewQueue,
} from "../queue/usePreviewQueue";
import type { StorageViewProps } from "../StorageList";
import { ThumbnailSkeleton } from "./skeletons";
import { Thumbnail } from "./Thumbnail";

import styles from "./StorageThumbnails.module.css";

export const StorageThumbnails = ({
  entries,
  skeletons,
  scrollContainer,
  openImage,
}: StorageViewProps) => {
  const queue = usePreviewQueue(scrollContainer);
  return (
    <PreviewQueueProvider queue={queue}>
      <div className={styles.grid}>
        {entries.map((entry, index) => (
          <Thumbnail
            key={getEntryPath(entry)}
            entry={entry}
            index={index}
            openImage={openImage}
          />
        ))}
        {range(skeletons).map((index) => (
          <ThumbnailSkeleton key={`skeleton-${index}`} />
        ))}
      </div>
    </PreviewQueueProvider>
  );
};
