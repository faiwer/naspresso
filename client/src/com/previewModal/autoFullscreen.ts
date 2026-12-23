import { z } from "zod";

/** `localStorage` key for opening every preview in full screen. */
export const AUTO_FULLSCREEN_KEY = "preview.autoFullscreen";

export const AutoFullscreenSchema = z.boolean();

/** Off until the user turns the menu option on. */
export const AUTO_FULLSCREEN_DEFAULT = false;

/** Arguments shared by the menu toggle and the fullscreen request. */
export const AUTO_FULLSCREEN_STORAGE = [
  AUTO_FULLSCREEN_KEY,
  AutoFullscreenSchema,
  AUTO_FULLSCREEN_DEFAULT,
] as const;
