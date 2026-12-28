import clsx from "clsx";

import type { StorageEntry } from "../../../api/storage.io";
import { getExtension } from "../../../core/helpers/path";
import { FileIcon } from "../../fileIcon/FileIcon";
import { FolderIcon } from "../../FolderIcon/FolderIcon";
import { ImagePreview } from "./ImagePreview";

import styles from "./StorageMasonry.module.css";

type TilePreviewProps = {
  entry: StorageEntry;
  /** Position in the feed. */
  index: number;
};

export const TilePreview = ({ entry, index }: TilePreviewProps) => {
  if (entry.kind === "dir") {
    return (
      <div className={clsx(styles.icon, styles.folder)}>
        <FolderIcon name={entry.name} />
        <span className={styles.name}>{entry.name}</span>
      </div>
    );
  }
  if (!entry.image) {
    return (
      <div className={clsx(styles.icon, styles.file)}>
        <FileIcon mime={entry.mime} ext={getExtension(entry.name)} />
        <span className={styles.name}>{entry.name}</span>
      </div>
    );
  }
  return <ImagePreview file={entry} image={entry.image} index={index} />;
};
