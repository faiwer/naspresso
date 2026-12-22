import {
  asCssPixelSize,
  type CssPixelSize,
  type ImagePixelSize,
} from "./pixels";
import {
  asFitRelativeScale,
  type FitRelativeScale,
  type DevicePixelRatio,
} from "./scales";

export type Viewport = CssPixelSize & { pixelRatio: DevicePixelRatio };

/** CSS size at Fit, and the zoom relative to Fit that maps to physical pixels. */
export const fittedSize = (
  image: ImagePixelSize,
  viewport: Viewport,
): { size: CssPixelSize; actualScale: FitRelativeScale } => {
  const actualFactor = 1 / viewport.pixelRatio;
  const fitFactor = Math.min(
    actualFactor,
    viewport.width / image.width,
    viewport.height / image.height,
  );
  return {
    size: asCssPixelSize({
      width: image.width * fitFactor,
      height: image.height * fitFactor,
    }),
    actualScale: asFitRelativeScale(actualFactor / fitFactor),
  };
};
