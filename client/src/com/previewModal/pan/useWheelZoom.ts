import { useRef, useStableCallback } from "react";

import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import type { CssPixelSize } from "../pixels";
import { asFitRelativeScale, type FitRelativeScale } from "../scales";
import { asPan, zoomAt, type ZoomPan } from "./zoomPan";

type WheelZoomArgs = {
  pos: number;
  viewport: CssPixelSize & { element: HTMLElement };
  fitted: CssPixelSize;
  maxScale: FitRelativeScale;
  zoomPanRef: { current: ZoomPan };
  setZoomPan: (next: ZoomPan) => void;
  tryBeginDesktopInput: () => boolean;
};

export const useWheelZoom = ({
  pos,
  viewport,
  fitted,
  maxScale,
  zoomPanRef,
  setZoomPan,
  tryBeginDesktopInput,
}: WheelZoomArgs) => {
  const gestureStartScale = useRef<FitRelativeScale | null>(null);

  const applyZoom = (event: MouseEvent, scale: FitRelativeScale) => {
    const focal = asPan(event.clientX, event.clientY);
    setZoomPan(
      zoomAt(zoomPanRef.current, scale, focal, maxScale, fitted, viewport),
    );
  };

  const onWheel = useStableCallback((event: WheelEvent) => {
    event.preventDefault();
    if (gestureStartScale.current != null) return;

    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? viewport.height
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? PIXELS_PER_LINE
          : 1;
    const pixels = event.deltaY * unit;
    if (!pixels || !tryBeginDesktopInput()) return;

    // Browsers can report a trackpad pinch as Ctrl+wheel even when Ctrl is up.
    const sensitivity = event.ctrlKey ? PINCH_SPEED : WHEEL_SPEED;
    applyZoom(
      event,
      asFitRelativeScale(
        zoomPanRef.current.scale * Math.exp(-pixels * sensitivity),
      ),
    );
  });

  const onGesture = useStableCallback((event: Event) => {
    event.preventDefault();
    if (event.type === "gestureend") {
      gestureStartScale.current = null;
      return;
    }

    if (event.type === "gesturestart") {
      gestureStartScale.current = tryBeginDesktopInput()
        ? zoomPanRef.current.scale
        : null;
      return;
    }

    if (gestureStartScale.current == null || !tryBeginDesktopInput()) return;

    // WebKit reports cumulative scale relative to gesturestart.
    const gesture = event as MouseEvent & { scale: number };
    applyZoom(
      gesture,
      asFitRelativeScale(gestureStartScale.current * gesture.scale),
    );
  });

  useAsyncEffect(
    (abortSignal) => {
      const options = { passive: false, signal: abortSignal };
      viewport.element.addEventListener("wheel", onWheel, options);
      for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
        viewport.element.addEventListener(type, onGesture, options);
      }
      return () => {
        gestureStartScale.current = null;
      };
    },
    [viewport.element, pos],
  );

  return function isPinching() {
    return gestureStartScale.current != null;
  };
};

/** Wheel deltas of −100 and +100 CSS pixels multiply and divide zoom by 1.2. */
const WHEEL_SPEED = Math.log(1.2) / 100;

/** For wheel-based pinch and Ctrl+wheel, −1 CSS pixel zooms in by about 1%. */
const PINCH_SPEED = 1 / 100;

/** Approximate CSS pixels per scroll line for wheel zoom normalization. */
const PIXELS_PER_LINE = 16;
