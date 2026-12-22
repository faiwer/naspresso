import { formatKeyChord } from "../../../core/helpers/keyboard";
import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import { ZOOM_PRESET_KEYS, type ZoomPresetControls } from "../pan/useZoomFrame";

type ZoomPresetKeysArgs = {
  viewport: HTMLElement;
  presets: ZoomPresetControls;
};

/** Applies the Fit and 1:1 presets from their plain key chords. */
export const useZoomPresetKeys = ({
  viewport,
  presets,
}: ZoomPresetKeysArgs) => {
  useAsyncEffect(
    (abortSignal) => {
      const onKeyDown = (event: KeyboardEvent) => {
        const chord = formatKeyChord(event);
        const preset =
          chord === ZOOM_PRESET_KEYS.fit
            ? presets.onFit
            : chord === ZOOM_PRESET_KEYS.actual
              ? presets.onActual
              : null;
        if (preset == null) return;

        event.preventDefault();
        if (event.repeat) return;
        preset();
      };

      viewport.ownerDocument.addEventListener("keydown", onKeyDown, {
        signal: abortSignal,
      });
    },
    [viewport],
  );
};
