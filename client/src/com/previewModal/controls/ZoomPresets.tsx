import clsx from "clsx";

import type { ZoomPresetControls } from "../pan/useZoomFrame";

import styles from "./ZoomPresets.module.css";

type ZoomPresetsProps = {
  className: string;
  presets: ZoomPresetControls;
};

/** Fit and 1:1 zoom buttons. Hidden when both land on the same scale. */
export const ZoomPresets = ({ className, presets }: ZoomPresetsProps) => {
  if (presets.fitActive && presets.actualActive) return null;

  return (
    <div
      className={clsx(styles.presets, className)}
      role="group"
      aria-label="Zoom presets"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className={styles.preset}
        role="button"
        aria-pressed={presets.fitActive}
        onClick={presets.onFit}
      >
        Fit
      </div>
      <div
        className={styles.preset}
        role="button"
        aria-pressed={presets.actualActive}
        onClick={presets.onActual}
      >
        1:1
      </div>
    </div>
  );
};
