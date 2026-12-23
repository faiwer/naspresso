import { Tooltip } from "antd";
import clsx from "clsx";

import { TooltipKbd } from "../../keyboard/TooltipKbd";
import { ZOOM_PRESET_KEYS, type ZoomPresetControls } from "../pan/useZoomFrame";

import chromeStyles from "./PreviewControls.module.css";
import styles from "./ZoomPresets.module.css";

type ZoomPresetsProps = {
  presets: ZoomPresetControls;
  container: HTMLElement;
};

/** Fit and 1:1 zoom buttons. Hidden when both land on the same scale. */
export const ZoomPresets = ({ presets, container }: ZoomPresetsProps) => {
  if (presets.fitActive && presets.actualActive) return null;

  return (
    <div
      className={clsx(styles.presets, chromeStyles.presets)}
      role="group"
      aria-label="Zoom presets"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Tooltip
        title={
          <span className={styles.tooltip}>
            Fit to screen <TooltipKbd chord={ZOOM_PRESET_KEYS.fit} />
          </span>
        }
        placement="bottom"
        getPopupContainer={() => container}
      >
        <div
          className={styles.preset}
          role="button"
          aria-pressed={presets.fitActive}
          onClick={presets.onFit}
        >
          Fit
        </div>
      </Tooltip>
      <Tooltip
        title={
          <span className={styles.tooltip}>
            Actual size{" "}
            <kbd className={styles.key}>{ZOOM_PRESET_KEYS.actual}</kbd>
          </span>
        }
        placement="bottom"
        getPopupContainer={() => container}
      >
        <div
          className={styles.preset}
          role="button"
          aria-pressed={presets.actualActive}
          onClick={presets.onActual}
        >
          1:1
        </div>
      </Tooltip>
    </div>
  );
};
