import { CloseOutlined } from "@ant-design/icons";

import type { Hdr, StorageFile } from "../../../api/storage.io";
import { formatFileSize } from "../../../core/helpers/fileSize";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { getExtension } from "../../../core/helpers/path";

import styles from "./PreviewInformation.module.css";

type PreviewInformationProps = {
  file: StorageFile;
  onClose: () => void;
};

export const PreviewInformation = ({
  file,
  onClose,
}: PreviewInformationProps) => {
  const { name, mime, size } = file;
  const image = nullthrows(file.image);
  const extension = getExtension(name);

  return (
    <section
      className={styles.panel}
      aria-label="Image information"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={styles.close}
        aria-label="Hide information panel"
        onClick={onClose}
      >
        <CloseOutlined />
      </button>
      <dl className={styles.rows}>
        <dt>Dimensions</dt>
        <dd>{`${image.width} × ${image.height} px`}</dd>
        <dt>Dynamic range</dt>
        <dd>{dynamicRanges[image.hdr]}</dd>
        <dt>File name</dt>
        <dd className={styles.filename} title={name}>
          {name}
        </dd>
        <dt>Format</dt>
        <dd>{extension ? `${mime} · ${extension}` : mime}</dd>
        <dt>File size</dt>
        <dd>{formatFileSize(size)}</dd>
      </dl>
    </section>
  );
};

const dynamicRanges: Record<Hdr, string> = {
  none: "SDR",
  gain_map: "HDR · Gain map",
  pq: "HDR · PQ",
  hlg: "HDR · HLG",
  unknown: "Unknown",
};
