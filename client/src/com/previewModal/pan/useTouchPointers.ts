import { useState } from "react";

import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";

/** The fingers currently down on the center frame. Cleared when the picture changes. */
export const useTouchPointers = (pos: number) => {
  const [pointers] = useState(() => new Map<number, PointerEvent>());

  useAsyncEffect(() => {
    pointers.clear();
  }, [pos]);

  const registerTouchDown = (event: PointerEvent): number | null => {
    // Shouldn't happen, but just in case.
    if (pointers.has(event.pointerId)) return null;

    if (pointers.size >= 2) {
      event.stopPropagation();
      return null; // Unsupported gesture.
    }

    // Tell the browser to send all future off-node pointer events for this
    // pointer to this element
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);

    pointers.set(event.pointerId, event);
    return pointers.size;
  };

  const registerTouchMove = (event: PointerEvent): boolean => {
    // A finger that is not a part of the pinch/pan gesture.
    if (!pointers.has(event.pointerId)) return false;
    pointers.set(event.pointerId, event);
    return true;
  };

  const unregisterTouch = (event: PointerEvent): PointerEvent[] | null => {
    // A finger that is not a part of the pinch/pan gesture.
    if (!pointers.has(event.pointerId)) return null;

    pointers.delete(event.pointerId);
    const frame = event.currentTarget as HTMLElement;
    if (frame.hasPointerCapture(event.pointerId)) {
      frame.releasePointerCapture(event.pointerId);
    }

    return [...pointers.values()];
  };

  return {
    pointers,
    registerTouchDown,
    registerTouchMove,
    unregisterTouch,
  };
};
