import { CloseOutlined, QuestionCircleOutlined } from "@ant-design/icons";
import { Tooltip } from "antd";

import type { GeoPoint, Hdr, StorageFile } from "../../../api/storage.io";
import { formatLocalDateTime } from "../../../core/helpers/date";
import { formatFileSize } from "../../../core/helpers/fileSize";
import { formatCountry, getGoogleMapsUrl } from "../../../core/helpers/geo";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { getExtension } from "../../../core/helpers/path";

import styles from "./PreviewInformation.module.css";

type PreviewInformationProps = {
  file: StorageFile;
  /** The preview dialog, so the tooltip stays inside its top layer. */
  container: HTMLElement;
  onClose: () => void;
};

export const PreviewInformation = ({
  file,
  container,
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
        <dd>
          <DynamicRange hdr={image.hdr} container={container} />
        </dd>
        <dt>File name</dt>
        <dd className={styles.filename} title={name}>
          {name}
        </dd>
        <dt>Format</dt>
        <dd>{extension ? `${mime} · ${extension}` : mime}</dd>
        <dt>File size</dt>
        <dd>{formatFileSize(size)}</dd>
        {image.takenAt != null && (
          <>
            <dt>Taken</dt>
            <dd>{formatLocalDateTime(image.takenAt)}</dd>
          </>
        )}
        {typeof image.geo === "object" && (
          <>
            <dt>Location</dt>
            <dd>
              <MapLink point={image.geo} />
            </dd>
          </>
        )}
      </dl>
    </section>
  );
};

type MapLinkProps = {
  point: GeoPoint;
};

const MapLink = ({ point }: MapLinkProps) => {
  const country = point.country ? formatCountry(point.country) : null;
  return (
    <a
      className={styles.link}
      href={getGoogleMapsUrl(point)}
      target="_blank"
      rel="noreferrer"
      title={country ? "Borders © OpenStreetMap contributors" : undefined}
    >
      {country ? (
        <>
          <span aria-hidden>{country.flag}</span> {country.name}
        </>
      ) : (
        "Open in Google Maps"
      )}
    </a>
  );
};

type DynamicRangeProps = {
  hdr: Hdr;
  container: HTMLElement;
};

const DynamicRange = ({ hdr, container }: DynamicRangeProps) => {
  const note = dynamicRangeNotes[hdr];
  return (
    <span className={styles.range}>
      {dynamicRanges[hdr]}
      {note != null && (
        <Tooltip title={note} getPopupContainer={() => container}>
          <button
            type="button"
            className={styles.hint}
            aria-label="About this dynamic range"
          >
            <QuestionCircleOutlined />
          </button>
        </Tooltip>
      )}
    </span>
  );
};

const dynamicRanges: Record<Hdr, string> = {
  none: "SDR",
  fake: "SDR (fake HDR)",
  gain_map: "HDR · Gain map",
  pq: "HDR · PQ",
  hlg: "HDR · HLG",
  unknown: "Unknown",
};

const dynamicRangeNotes: Partial<Record<Hdr, string>> = {
  fake: "The file's metadata declares HDR, but the HDR data isn't in it.",
};

/** Plain key that toggles the panel. Shared with the actions menu. */
export const INFORMATION_KEY = "I";
