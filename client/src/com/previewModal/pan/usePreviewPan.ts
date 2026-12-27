import type { CssPixelSize } from "../pixels";
import type { PreviewTrace } from "../previewTrace";
import type { FitRelativeScale } from "../scales";
import { useKeyboardPan } from "./useKeyboardPan";
import { useMousePan } from "./useMousePan";
import { usePanGesture } from "./usePanGesture";
import { useWheelZoom } from "./useWheelZoom";
import { useZoomFrame } from "./useZoomFrame";

type UsePreviewPanArgs = {
  trace: PreviewTrace | null;
  pos: number;
  /** True during the landing animation after a swipe that passed the drag
   * threshold, or after an arrow navigation. */
  swipeReleasing: boolean;
  /** Drops a swipe that has not passed the drag threshold. False once that swipe owns it. */
  cancelPendingSwipe: () => boolean;
  /** The size of the picture fitted to the viewport without zooming. */
  fitted: CssPixelSize;
  /** The relative zoom at one physical screen pixel per original pixel. */
  actualScale: FitRelativeScale;
  viewport: CssPixelSize & { element: HTMLElement };
  /** Blocks swipe while scale differs from 1 or the spring is running. */
  isZoomedRef: { current: boolean };
};

/** Coordinate touch and desktop input on the center frame. */
export const usePreviewPan = ({
  trace,
  pos,
  swipeReleasing,
  cancelPendingSwipe,
  fitted,
  actualScale,
  viewport,
  isZoomedRef,
}: UsePreviewPanArgs) => {
  const zoom = useZoomFrame({
    trace,
    pos,
    fitted,
    actualScale,
    viewport,
    isZoomedRef,
  });
  const gesture = usePanGesture({
    trace,
    pos,
    swipeReleasing,
    cancelPendingSwipe,
    zoomPanRef: zoom.zoomPanRef,
    setZoomPan: zoom.setZoomPan,
    onZoomPanRelease: zoom.onRelease,
    stopInertia: zoom.stopInertia,
    zoomPanReleasing: zoom.releasing,
    maxScale: zoom.maxScale,
    fitted,
    viewport,
  });

  const desktop = {
    pos,
    viewport,
    fitted,
    zoomPanRef: zoom.zoomPanRef,
    setZoomPan: zoom.setZoomPan,
    // Determines if the desktop input is allowed.
    tryBeginDesktopInput: () => {
      if (
        swipeReleasing ||
        zoom.releasing ||
        gesture.hasTouches() ||
        !cancelPendingSwipe()
      )
        return false;

      // Ok, start the desktop input.
      zoom.stopInertia();
      return true;
    },
  };
  const mouse = useMousePan(desktop);
  useKeyboardPan(desktop);
  const isPinching = useWheelZoom({ ...desktop, maxScale: zoom.maxScale });

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse") {
      return mouse.onPointerDown(event);
    }

    if (mouse.isActive() || isPinching()) {
      event.stopPropagation();
      return;
    }

    gesture.onPointerDown(event);
  };

  const onPointerMove = (event: PointerEvent) =>
    event.pointerType === "mouse"
      ? mouse.onPointerMove(event)
      : gesture.onPointerMove(event);

  const onPointerUp = (event: PointerEvent) =>
    event.pointerType === "mouse"
      ? mouse.onPointerUp(event)
      : gesture.onPointerUp(event);

  return {
    cursor: zoom.zoomed ? (mouse.pressed ? "grabbing" : "grab") : "auto",
    sourceScale: zoom.sourceScale,
    presets: zoom.presets,
    transform: zoom.transform,
    releasing: zoom.releasing,
    onSettled: zoom.onSettled,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  };
};
