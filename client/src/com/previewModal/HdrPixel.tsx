import type { Hdr, StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";
import hdrPixel from "./hdrPixel.png?url&inline";

import styles from "./PreviewFrame.module.css";

type HdrPixelProps = {
  file: StorageFile;
};

/**
 * A 1x1 image brighter than SDR white, rendered only for HDR photos.
 *
 * The display enters HDR mode when HDR content is on screen and leaves it when
 * there is none. Swiping between HDR photos shows a skeleton until the next one
 * is painted, so the brightness could jump HDR → SDR → HDR. This pixel is meant
 * to keep HDR content on screen during that gap. The loaded photo covers it.
 *
 * The PNG is BT.2020 PQ: the skeleton gradient's mid-animation color in the
 * top left corner, scaled in linear light to a 1000-nit brightest channel.
 */
export const HdrPixel = ({ file }: HdrPixelProps) =>
  isHdr[nullthrows(file.image).hdr] ? (
    <img
      className={styles.hdrPixel}
      src={hdrPixel}
      alt=""
      aria-hidden
      draggable={false}
    />
  ) : null;

const isHdr: Record<Hdr, boolean> = {
  none: false,
  unknown: false,
  fake: false,
  gain_map: true,
  pq: true,
  hlg: true,
};
