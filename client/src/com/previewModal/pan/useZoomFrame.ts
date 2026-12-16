// oxlint-disable react/exhaustive-effect-dependencies react-hooks/exhaustive-deps - effects
import { useLayoutEffect, useRef, useState } from "react";

import { isDeepEqual } from "../../../core/helpers/object";
import {
  getCenterFrameTransform,
  clampZoomPan,
  getMaxScale,
  getPanLimit,
  rubberPan,
  type Size,
  type ZoomPan,
} from "./zoomPan";

type UseZoomFrameArgs = {
  pos: number;
  fitted: Size;
  natural: Size;
  viewport: Size;
  /** Blocks swipe while scale differs from 1 or the spring is running. */
  isZoomedRef: { current: boolean };
};

/** Scale and pan of the center frame. Resets when the picture changes. */
export const useZoomFrame = ({
  pos,
  fitted,
  natural,
  viewport,
  isZoomedRef: zoomedRef,
}: UseZoomFrameArgs) => {
  // Raw pan, rubberized scale.
  const [zoomPan, setZoomPan] = useState(REST);
  const zoomPanRef = useRef(REST);

  // True while the zoom-pan spring is running
  const [releasing, setReleasing] = useState(false);
  const releasingRef = useRef(false);

  const maxScale = getMaxScale(natural.width, fitted.width);
  const shown = {
    scale: zoomPan.scale, // Already rubberized.
    // Rubberize the pan state before painting.
    pan: rubberPan(
      zoomPan.pan,
      getPanLimit(fitted, viewport, zoomPan.scale),
      viewport,
    ),
  };

  useLayoutEffect(() => {
    zoomPanRef.current = zoomPan;
    zoomedRef.current = releasingRef.current || zoomPan.scale !== 1;
  });

  useLayoutEffect(() => {
    zoomedRef.current = false;

    releasingRef.current = false;
    setReleasing(false);

    zoomPanRef.current = REST;
    setZoomPan(REST);
  }, [pos]);

  // A resize can change the spring's destination while it's running.
  useLayoutEffect(() => {
    const next = clampZoomPan(zoomPanRef.current, maxScale, fitted, viewport);
    if (isDeepEqual(next, zoomPanRef.current)) return;

    zoomedRef.current = releasingRef.current || next.scale > 1;
    zoomPanRef.current = next;
    setZoomPan(next);
  }, [viewport.width, viewport.height, fitted.width, fitted.height, maxScale]);

  const onChange = (next: ZoomPan) => {
    // Update the ref, don't wait for the next render, further touch events may
    // occur before the next render.
    zoomPanRef.current = next;
    zoomedRef.current = next.scale !== 1;
    setZoomPan(next);
  };

  /** The user lifted their finger(s). */
  const onRelease = () => {
    const current = zoomPanRef.current;
    const target = clampZoomPan(current, maxScale, fitted, viewport);
    if (isDeepEqual(current, target)) {
      // Both scale and pan are already within limits. Nothing to animate.
      zoomedRef.current = target.scale > 1;
      return;
    }

    // Start the spring animation.
    zoomPanRef.current = target;
    zoomedRef.current = true;
    releasingRef.current = true;
    setReleasing(true);
    setZoomPan(target);
  };

  /** The spring (rubber band) animation is finished. */
  const onSettled = () => {
    releasingRef.current = false;
    setReleasing(false);
    zoomedRef.current = zoomPanRef.current.scale > 1;
  };

  return {
    transform: getCenterFrameTransform(shown, releasing),
    releasing,
    onSettled,
    zoomPanRef,
    setZoomPan: onChange,
    onRelease,
    maxScale,
  };
};

const REST: ZoomPan = { scale: 1, pan: { x: 0, y: 0 } };
