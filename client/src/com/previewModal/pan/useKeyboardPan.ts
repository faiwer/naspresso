import { useStableCallback } from "react";

import { formatKeyChord } from "../../../core/helpers/keyboard";
import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import type { CssPixelSize } from "../pixels";
import {
  asPan,
  clampPan,
  getPanLimit,
  type Pan,
  type ZoomPan,
} from "./zoomPan";

type KeyboardPanArgs = {
  pos: number;
  viewport: CssPixelSize & { element: HTMLElement };
  fitted: CssPixelSize;
  zoomPanRef: { current: ZoomPan };
  setZoomPan: (next: ZoomPan) => void;
  tryBeginDesktopInput: () => boolean;
};

/**
 * Pans a zoomed picture while plain arrow keys are held: one step on
 * keydown, then one step per interval until keyup.
 */
export const useKeyboardPan = ({
  pos,
  viewport,
  fitted,
  zoomPanRef,
  setZoomPan,
  tryBeginDesktopInput,
}: KeyboardPanArgs) => {
  const step = useStableCallback((shift: Pan) => {
    const { scale, pan } = zoomPanRef.current;
    if (scale <= 1 || !tryBeginDesktopInput()) return;

    const limit = getPanLimit(fitted, viewport, scale);
    setZoomPan({
      scale,
      pan: clampPan(asPan(pan.x + shift.x, pan.y + shift.y), limit),
    });
  });

  useAsyncEffect(
    (abortSignal) => {
      const held = new Set<ArrowKey>();
      let timer: ReturnType<typeof setInterval> | null = null;

      const stop = () => {
        held.clear();
        if (timer != null) {
          clearInterval(timer);
          timer = null;
        }
      };

      const stepHeld = () => {
        const shift = { x: 0, y: 0 };
        for (const key of held) {
          shift.x += SHIFTS[key].x;
          shift.y += SHIFTS[key].y;
        }
        step(asPan(shift.x, shift.y));
      };

      const onKeyDown = (event: KeyboardEvent) => {
        const chord = formatKeyChord(event);
        if (!isArrowKey(chord)) {
          // macOS drops keyup for keys released while Cmd is down.
          stop();
          return;
        }

        if (zoomPanRef.current.scale <= 1) return;

        event.preventDefault();
        // A held key fires repeated keydowns without keyups between them (OS
        // auto-repeat), and a keyup can be lost entirely. The interval already
        // steps for held keys, so a second keydown must not add a step.
        if (held.has(chord)) return;

        held.add(chord);
        step(SHIFTS[chord]);
        timer ??= setInterval(stepHeld, PAN_INTERVAL);
      };

      const onKeyUp = (event: KeyboardEvent) => {
        if (!isArrowKey(event.key)) return;

        held.delete(event.key);
        if (held.size === 0) {
          stop();
        }
      };

      const options = { signal: abortSignal };
      const document = viewport.element.ownerDocument;
      document.addEventListener("keydown", onKeyDown, options);
      document.addEventListener("keyup", onKeyUp, options);
      document.defaultView?.addEventListener("blur", stop, options);

      return stop;
    },
    [pos],
  );
};

type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** How far one step moves the picture, in CSS pixels. */
const PAN_STEP = 15;

/** Milliseconds between steps while a key is held. */
const PAN_INTERVAL = 16;

/** An arrow looks toward that side, so the picture moves the opposite way. */
const SHIFTS: Record<ArrowKey, Pan> = {
  ArrowLeft: asPan(PAN_STEP, 0),
  ArrowRight: asPan(-PAN_STEP, 0),
  ArrowUp: asPan(0, PAN_STEP),
  ArrowDown: asPan(0, -PAN_STEP),
};

const isArrowKey = (key: string): key is ArrowKey => Object.hasOwn(SHIFTS, key);
