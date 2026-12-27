// oxlint-disable react/exhaustive-effect-dependencies react-hooks/exhaustive-deps - effects
import { useLayoutEffect, useRef, useState } from "react";

import { isDeepEqual } from "../../../core/helpers/object";
import type { CssPixelSize } from "../pixels";
import type { PreviewTrace } from "../previewTrace";
import {
  asFitRelativeScale,
  FIT_SCALE,
  type FitRelativeScale,
} from "../scales";
import { type Velocity } from "../velocity";
import { startInertia } from "./inertia";
import {
  asPan,
  getPanLimit,
  getCenterFrameTransform,
  clampZoomPan,
  clampScale,
  rubberZoomPan,
  type ZoomPan,
} from "./zoomPan";

export type ZoomPresetControls = {
  fitActive: boolean;
  actualActive: boolean;
  onFit: () => void;
  onActual: () => void;
};

type UseZoomFrameArgs = {
  trace: PreviewTrace | null;
  pos: number;
  fitted: CssPixelSize;
  actualScale: FitRelativeScale;
  viewport: CssPixelSize;
  /** Blocks swipe while scale differs from 1 or the spring is running. */
  isZoomedRef: { current: boolean };
};

/** Scale and pan of the center frame. Resets when the picture changes. */
export const useZoomFrame = ({
  trace,
  pos,
  fitted,
  actualScale,
  viewport,
  isZoomedRef: zoomedRef,
}: UseZoomFrameArgs) => {
  // Keep both values raw so switching gestures never applies resistance twice.
  const [zoomPan, setZoomPan] = useState(REST);
  const zoomPanRef = useRef(REST);
  // RaF id for the inertia animation
  const inertiaFrame = useRef<number | null>(null);

  // A hack to detect that React render when the `pos` changed but the related
  // states were not yet updated.
  const [zoomPos, setZoomPos] = useState(pos);

  const stopInertia = () => {
    if (inertiaFrame.current == null) return;
    cancelAnimationFrame(inertiaFrame.current);
    inertiaFrame.current = null;
    trace?.end("inertia", { interrupted: true });
  };

  // True while the zoom-pan spring is running
  const [releasing, setReleasing] = useState(false);
  const releasingRef = useRef(false);

  const maxScale = asFitRelativeScale(2 * actualScale);
  const previousActualScale = useRef(actualScale);
  const frameZoomPan = zoomPos === pos ? zoomPan : REST;
  const shown = rubberZoomPan(frameZoomPan, maxScale, fitted, viewport);

  useLayoutEffect(
    () => stopInertia,
    [
      pos,
      viewport.width,
      viewport.height,
      fitted.width,
      fitted.height,
      maxScale,
    ],
  );

  useLayoutEffect(() => {
    zoomPanRef.current = zoomPan;
    zoomedRef.current = releasingRef.current || zoomPan.scale !== 1;
  });

  useLayoutEffect(() => {
    zoomedRef.current = false;

    trace?.end("zoom-settle", { interrupted: true });
    releasingRef.current = false;
    setReleasing(false);

    zoomPanRef.current = REST;
    setZoomPos(pos);
    setZoomPan(REST);
  }, [pos]);

  // A resize can change the spring's destination while it's running.
  useLayoutEffect(() => {
    const previous = zoomPanRef.current;
    // Fit takes precedence when the old Fit and 1:1 scales were equal.
    const wasActual =
      previous.scale !== FIT_SCALE &&
      previous.scale === previousActualScale.current;
    previousActualScale.current = actualScale;

    const next = clampZoomPan(
      wasActual
        ? // Preserve 1:1 when the fitted size or pixel density changes.
          { ...previous, scale: actualScale }
        : previous,
      maxScale,
      fitted,
      viewport,
    );
    if (isDeepEqual(next, previous)) return;

    zoomedRef.current = releasingRef.current || next.scale > 1;
    zoomPanRef.current = next;
    setZoomPan(next);
  }, [
    viewport.width,
    viewport.height,
    fitted.width,
    fitted.height,
    actualScale,
  ]);

  const onChange = (next: ZoomPan) => {
    // Update the ref, don't wait for the next render, further touch events may
    // occur before the next render.
    zoomPanRef.current = next;
    zoomedRef.current = next.scale !== 1;
    setZoomPan(next);
  };

  const applyPreset = (scale: FitRelativeScale) => {
    stopInertia();
    trace?.end("zoom-settle", { interrupted: true });
    releasingRef.current = false;
    setReleasing(false);
    onChange({ ...REST, scale });
  };

  /** The user lifted their finger(s). */
  const onRelease = (velocity: Velocity | null) => {
    const current = zoomPanRef.current;
    const target = clampZoomPan(current, maxScale, fitted, viewport);

    if (isDeepEqual(current, target)) {
      // Both pan and scale are within bounds. No spring is needed,
      // but inertia may still apply.

      zoomedRef.current = target.scale > 1;

      // Inertia requires a one-finger pan on a zoomed picture.
      if (!velocity || target.scale <= 1) return;

      const sample = startInertia(
        target.pan,
        velocity,
        getPanLimit(fitted, viewport, target.scale),
      );
      if (
        // null when velocity is too low
        !sample ||
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      )
        return;

      const start = performance.now();
      trace?.start("inertia", { scale: target.scale });
      const tick = (now: number) => {
        const { pan, done } = sample(Math.max(0, now - start));
        onChange({ scale: target.scale, pan });
        inertiaFrame.current = done ? null : requestAnimationFrame(tick);
        if (done) {
          trace?.end("inertia");
        }
      };
      inertiaFrame.current = requestAnimationFrame(tick);
      return;
    }

    // Start the spring animation.
    trace?.start("zoom-settle", {
      fromScale: current.scale,
      toScale: target.scale,
    });
    zoomPanRef.current = target;
    zoomedRef.current = true;
    releasingRef.current = true;
    setReleasing(true);
    setZoomPan(target);
  };

  /** The spring (rubber band) animation is finished. */
  const onSettled = () => {
    trace?.end("zoom-settle");
    releasingRef.current = false;
    setReleasing(false);
    zoomedRef.current = zoomPanRef.current.scale > 1;
  };

  return {
    sourceScale: clampScale(frameZoomPan.scale, maxScale),
    presets: {
      fitActive: frameZoomPan.scale === FIT_SCALE,
      actualActive: frameZoomPan.scale === actualScale,
      onFit: () => applyPreset(FIT_SCALE),
      onActual: () => applyPreset(actualScale),
    },
    zoomed: shown.scale > 1,
    transform: getCenterFrameTransform(shown, releasing),
    releasing,
    onSettled,
    zoomPanRef,
    setZoomPan: onChange,
    onRelease,
    stopInertia,
    maxScale,
  };
};

const REST: ZoomPan = { scale: FIT_SCALE, pan: asPan(0, 0) };

export const ZOOM_PRESET_KEYS: Record<"fit" | "actual", string> = {
  fit: "\\",
  actual: "0",
};
