import { usePanGesture } from "./usePanGesture";
import { useZoomFrame } from "./useZoomFrame";
import { type Size } from "./zoomPan";

type UsePreviewPanArgs = {
  pos: number;
  /** True during the landing animation after a swipe that passed the drag
   * threshold, or after an arrow navigation. */
  swipeReleasing: boolean;
  /** Drops a swipe that has not passed the drag threshold. False once that swipe owns it. */
  cancelPendingSwipe: () => boolean;
  /** The size of the picture fitted to the viewport without zooming. */
  fitted: Size;
  /** The natural size of the ORIGINAL picture. */
  natural: Size;
  viewport: Size & { element: HTMLElement };
  /** Blocks swipe while scale differs from 1 or the spring is running. */
  isZoomedRef: { current: boolean };
};

/** Pinch-zoom and one-finger pan for the center frame. Touch only. */
export const usePreviewPan = ({
  pos,
  swipeReleasing,
  cancelPendingSwipe,
  fitted,
  natural,
  viewport,
  isZoomedRef,
}: UsePreviewPanArgs) => {
  const zoom = useZoomFrame({
    pos,
    fitted,
    natural,
    viewport,
    isZoomedRef,
  });
  const gesture = usePanGesture({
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

  return {
    transform: zoom.transform,
    releasing: zoom.releasing,
    onSettled: zoom.onSettled,
    onPointerDown: gesture.onPointerDown,
    onPointerMove: gesture.onPointerMove,
    onPointerUp: gesture.onPointerUp,
    onPointerCancel: gesture.onPointerCancel,
  };
};
