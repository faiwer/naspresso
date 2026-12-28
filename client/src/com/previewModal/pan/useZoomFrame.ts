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
import { startSpring } from "./spring";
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
  const animationRef = useRef<FrameAnimation | null>(null);

  // A hack to detect that React render when the `pos` changed but the related
  // states were not yet updated.
  const [zoomPos, setZoomPos] = useState(pos);

  const stopAnimation = () => {
    const animation = animationRef.current;
    if (animation == null) return;

    cancelAnimationFrame(animation.frameId);
    animationRef.current = null;
    trace?.end(animation.kind, { interrupted: true });
  };

  const isSpringing = () => animationRef.current?.kind === "zoom-settle";

  const maxScale = asFitRelativeScale(2 * actualScale);
  const previousActualScale = useRef(actualScale);
  const frameZoomPan = zoomPos === pos ? zoomPan : REST;
  const shown = rubberZoomPan(frameZoomPan, maxScale, fitted, viewport);

  useLayoutEffect(
    () => stopAnimation,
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
    zoomedRef.current = isSpringing() || zoomPan.scale !== 1;
  });

  useLayoutEffect(() => {
    zoomedRef.current = false;
    zoomPanRef.current = REST;
    setZoomPos(pos);
    setZoomPan(REST);
  }, [pos]);

  // A resize stops any animation, so an unfinished spring lands here at once.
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

    zoomedRef.current = next.scale > 1;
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
    zoomedRef.current = isSpringing() || next.scale !== 1;
    setZoomPan(next);
  };

  const startAnimation = (
    kind: FrameAnimation["kind"],
    sample: (elapsedMs: number) => { zoomPan: ZoomPan; done: boolean },
  ) => {
    const start = performance.now();
    const tick = (now: number) => {
      const { zoomPan, done } = sample(Math.max(0, now - start));
      animationRef.current = done
        ? null
        : { kind, frameId: requestAnimationFrame(tick) };
      onChange(zoomPan);
      if (done) {
        trace?.end(kind);
      }
    };
    animationRef.current = { kind, frameId: requestAnimationFrame(tick) };
  };

  const applyPreset = (scale: FitRelativeScale) => {
    stopAnimation();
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

      trace?.start("inertia", { scale: target.scale });
      startAnimation("inertia", (elapsedMs) => {
        const { pan, done } = sample(elapsedMs);
        return { zoomPan: { scale: target.scale, pan }, done };
      });
      return;
    }

    trace?.start("zoom-settle", {
      fromScale: current.scale,
      toScale: target.scale,
    });
    // The scale may already be 1 when only the pan is out of bounds.
    zoomedRef.current = true;
    startAnimation("zoom-settle", startSpring(current, target));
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
    transform: getCenterFrameTransform(shown),
    isSpringing,
    zoomPanRef,
    setZoomPan: onChange,
    onRelease,
    stopAnimation,
    maxScale,
  };
};

/** The animation that currently drives the frame. */
type FrameAnimation = {
  kind: "inertia" | "zoom-settle";
  /* rAF ID */
  frameId: number;
};

const REST: ZoomPan = { scale: FIT_SCALE, pan: asPan(0, 0) };

export const ZOOM_PRESET_KEYS: Record<"fit" | "actual", string> = {
  fit: "\\",
  actual: "0",
};
