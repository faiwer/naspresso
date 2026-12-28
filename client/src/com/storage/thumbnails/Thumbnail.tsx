import { Link } from "react-router";

import { getEntryFileUrl, getEntryPath } from "../../../api/storage";
import type { StorageEntry, StorageFile } from "../../../api/storage.io";
import { routes } from "../../../core/routes";
import { StorageFileLink } from "../StorageFileLink";
import { isPreviewImage } from "../useOpenStorageImage";
import { ThumbnailPreview } from "./ThumbnailPreview";

import styles from "./StorageThumbnails.module.css";

type ThumbnailProps = {
  entry: StorageEntry;
  /** Position in the feed. */
  index: number;
  /** Opens an image in the preview modal. */
  openImage: (file: StorageFile) => void;
};

export const Thumbnail = ({ entry, index, openImage }: ThumbnailProps) => {
  const { name } = entry;
  const content = (
    <>
      <ThumbnailPreview entry={entry} index={index} />
      <div className={styles.name} title={name}>
        {name}
      </div>
    </>
  );

  if (entry.kind === "dir") {
    return (
      <Link className={styles.item} to={routes.storage(getEntryPath(entry))}>
        {content}
      </Link>
    );
  }
  return (
    <StorageFileLink
      className={styles.item}
      href={getEntryFileUrl(entry)}
      download={entry.name}
      onPreview={isPreviewImage(entry) ? () => openImage(entry) : null}
    >
      {content}
    </StorageFileLink>
  );
};
