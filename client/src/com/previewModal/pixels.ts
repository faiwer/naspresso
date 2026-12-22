/** A length in the source image's own pixels, independent of display scale and pixel density. */
export type ImagePixels = number & { [imagePixels]: true };

export const asImagePixels = (value: number): ImagePixels =>
  value as ImagePixels;

export type ImagePixelSize = { width: ImagePixels; height: ImagePixels };

/** Marks source image dimensions without scaling them. */
export const asImagePixelSize = ({ width, height }: Size): ImagePixelSize => ({
  width: asImagePixels(width),
  height: asImagePixels(height),
});

/** A length in the browser's rendered output, before any OS resampling. */
export type DevicePixels = number & { [devicePixels]: true };

export const asDevicePixels = (value: number): DevicePixels =>
  value as DevicePixels;

/** A length in the browser's layout coordinate system, before applying DPR. */
export type CssPixels = number & { [cssPixels]: true };

export const asCssPixels = (value: number): CssPixels => value as CssPixels;

export type CssPixelSize = { width: CssPixels; height: CssPixels };

/** Marks layout dimensions without scaling them. */
export const asCssPixelSize = ({ width, height }: Size): CssPixelSize => ({
  width: asCssPixels(width),
  height: asCssPixels(height),
});

/** A rate of movement in CSS pixels per millisecond. */
export type CssPixelsPerMs = number & { [cssPixelsPerMs]: true };

export const asCssPixelsPerMs = (value: number): CssPixelsPerMs =>
  value as CssPixelsPerMs;

type Size = { width: number; height: number };

declare const imagePixels: unique symbol;
declare const devicePixels: unique symbol;
declare const cssPixels: unique symbol;
declare const cssPixelsPerMs: unique symbol;
