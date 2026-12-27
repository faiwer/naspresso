/** macOS or iOS. `navigator.platform` is deprecated; the UA string still names the OS. */
export const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

export const IS_ANDROID = /Android/.test(navigator.userAgent);

/** The document's root `font-size` in px, or 16 if it can't be read. */
export const rootFontSize = (): number => {
  const size = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(size) && size > 0 ? size : 16;
};
