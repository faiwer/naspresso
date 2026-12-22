/**
 * The multiplier applied to the image's fitted width and height in CSS pixels.
 * The fitted size is the largest size that shows the whole image in the
 * viewport without using more than one device pixel per original image pixel.
 *
 * A scale of `1` displays the fitted size. A scale of `2` doubles each fitted
 * dimension; it does not necessarily mean two device pixels per image pixel.
 * The scale for 1:1 (one device pixel per image pixel) is `1` only if the
 * image already fits at 1:1; otherwise it is greater than `1`.
 *
 * This is relative to the fitted size, not to the start of a zoom gesture,
 * and is not the browser's device-pixel ratio.
 */
export type FitRelativeScale = number & { [fitRelativeScale]: true };

export const asFitRelativeScale = (value: number): FitRelativeScale =>
  value as FitRelativeScale;

export const FIT_SCALE = asFitRelativeScale(1);

/** Device pixels per CSS pixel, as reported by the browser. */
export type DevicePixelRatio = number & { [devicePixelRatio]: true };

export const asDevicePixelRatio = (value: number): DevicePixelRatio =>
  value as DevicePixelRatio;

declare const fitRelativeScale: unique symbol;
declare const devicePixelRatio: unique symbol;
