import { useRef, useState } from "react";

import { nullthrows } from "../../../core/helpers/nullthrows";
import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import { asCssPixels, type CssPixels, type CssPixelSize } from "../pixels";
import { asPan, clampPan, getPanLimit, type ZoomPan } from "./zoomPan";

type MousePanArgs = {
  pos: number;
  fitted: CssPixelSize;
  viewport: CssPixelSize;
  zoomPanRef: { current: ZoomPan };
  setZoomPan: (next: ZoomPan) => void;
  /** Cancels a pending swipe and stops inertia. Returns false if an
   * active touch, established swipe or release animation blocks desktop input. */
  tryBeginDesktopInput: () => boolean;
};

export const useMousePan = ({
  pos,
  fitted,
  viewport,
  zoomPanRef,
  setZoomPan,
  tryBeginDesktopInput,
}: MousePanArgs) => {
  const drag = useRef<Drag | null>(null);
  const [pressed, setPressed] = useState(false);

  const finish = () => {
    const active = nullthrows(drag.current);
    drag.current = null;
    active.release();
    setPressed(false);
  };

  useAsyncEffect(() => {
    setPressed(false);
    return () => {
      drag.current?.release();
      drag.current = null;
    };
  }, [pos]);

  const onPointerUp = (event: PointerEvent) => {
    if (drag.current?.pointerId === event.pointerId) {
      finish();
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!isPlainLeftPress(event) || drag.current) return;

    // Is there something that blocks desktop input?
    if (!tryBeginDesktopInput()) return;

    const frame = event.currentTarget as HTMLElement;
    const { pointerId, clientX, clientY } = event;
    frame.setPointerCapture(pointerId);
    frame.addEventListener("lostpointercapture", onPointerUp);

    drag.current = {
      pointerId,
      x: asCssPixels(clientX),
      y: asCssPixels(clientY),
      release: () => {
        frame.removeEventListener("lostpointercapture", onPointerUp);
        if (frame.hasPointerCapture(pointerId)) {
          frame.releasePointerCapture(pointerId);
        }
      },
    };
    setPressed(true);
  };

  const onPointerMove = (event: PointerEvent) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;

    // Check if the left button is pressed. Browser fires onPointerUp only once
    // all buttons are released.
    if (!(event.buttons & 1)) return finish();

    // Discard overshoot even at 1× so reversing or zooming never causes a jump.
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    active.x = asCssPixels(event.clientX);
    active.y = asCssPixels(event.clientY);

    const { scale, pan } = zoomPanRef.current;
    if (scale <= 1) return;

    const limit = getPanLimit(fitted, viewport, scale);
    setZoomPan({
      scale,
      pan: clampPan(asPan(pan.x + dx, pan.y + dy), limit),
    });
  };

  return {
    pressed,
    isActive: () => drag.current != null,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
};

type Drag = {
  pointerId: number;
  x: CssPixels;
  y: CssPixels;
  release: () => void;
};

const isPlainLeftPress = (event: PointerEvent): boolean =>
  event.button === 0 &&
  !event.ctrlKey &&
  !event.altKey &&
  !event.metaKey &&
  !event.shiftKey;
