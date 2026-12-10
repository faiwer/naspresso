// oxlint-disable react/exhaustive-effect-dependencies react-hooks/exhaustive-deps - effects
import { useLayoutEffect, useRef, useState } from "react";

import {
  getCenterFrameTransform,
  clampZoomPan,
  getMaxScale,
  type Size,
  type ZoomPan,
} from "./zoomPan";

type UseZoomFrameArgs = {
  pos: number;
  fitted: Size;
  natural: Size;
  viewport: Size;
  /** True while the picture is past scale `1`, so the swipe can stand down. */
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
  const [zoomPan, setZoomPan] = useState(REST);
  const zoomPanRef = useRef(REST);
  const maxScale = getMaxScale(natural.width, fitted.width);
  const clamped = clampZoomPan(zoomPan, maxScale, fitted, viewport);

  // Handle possible viewport changes. E.g. landscape/portrait transition.
  useLayoutEffect(() => {
    zoomPanRef.current = clamped;
    zoomedRef.current = clamped.scale > 1;
  });

  useLayoutEffect(() => {
    zoomPanRef.current = REST;
    zoomedRef.current = false;
    setZoomPan(REST);
  }, [pos]);

  const onChange = (next: ZoomPan) => {
    // Update the ref, don't wait for the next render, further touch events may
    // occur before the next render.
    zoomPanRef.current = clampZoomPan(next, maxScale, fitted, viewport);
    zoomedRef.current = zoomPanRef.current.scale > 1;

    setZoomPan(zoomPanRef.current); // Schedule a re-render.
  };

  return {
    transform: getCenterFrameTransform(clamped),
    zoomPanRef,
    setZoomPan: onChange,
    maxScale,
  };
};

const REST: ZoomPan = { scale: 1, pan: { x: 0, y: 0 } };
