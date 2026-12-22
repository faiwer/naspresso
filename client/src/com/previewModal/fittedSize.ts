import type { Size } from "./pan/zoomPan";

export type Viewport = Size & { pixelRatio: number };

/** CSS size at Fit, and the zoom relative to Fit that maps to physical pixels. */
export const fittedSize = (
  image: Size,
  viewport: Viewport,
): { size: Size; actualScale: number } => {
  const actualFactor = 1 / viewport.pixelRatio;
  const fitFactor = Math.min(
    actualFactor,
    viewport.width / image.width,
    viewport.height / image.height,
  );
  return {
    size: { width: image.width * fitFactor, height: image.height * fitFactor },
    actualScale: actualFactor / fitFactor,
  };
};
