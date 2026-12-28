import { Link } from "react-router";

import { getEntryFileUrl, getEntryPath } from "../../../api/storage";
import type { StorageEntry, StorageFile } from "../../../api/storage.io";
import { routes } from "../../../core/routes";
import { StorageFileLink } from "../StorageFileLink";
import { isPreviewImage } from "../useOpenStorageImage";
import { TilePreview } from "./TilePreview";

import styles from "./StorageMasonry.module.css";

type TileProps = {
  entry: StorageEntry;
  /** Position in the feed. */
  index: number;
  /** Opens an image in the preview modal. */
  openImage: (file: StorageFile) => void;
};

export const Tile = ({ entry, index, openImage }: TileProps) => {
  const preview = <TilePreview entry={entry} index={index} />;

  if (entry.kind === "dir") {
    return (
      <Link
        className={styles.item}
        to={routes.storage(getEntryPath(entry))}
        title={entry.name}
      >
        {preview}
      </Link>
    );
  }
  return (
    <StorageFileLink
      className={styles.item}
      href={getEntryFileUrl(entry)}
      download={entry.name}
      title={entry.name}
      onPreview={isPreviewImage(entry) ? () => openImage(entry) : null}
    >
      {preview}
    </StorageFileLink>
  );
};
