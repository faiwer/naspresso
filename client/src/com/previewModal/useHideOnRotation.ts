import type { RefObject } from "react";

import { nullthrows } from "../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";

import styles from "./PreviewFrame.module.css";

type RootRef = RefObject<HTMLElement | null>;

/**
 * Hides the photos inside `rootRef` while Android rotates the screen.
 *
 * The rotation animation makes the display jump HDR → SDR → HDR, and each jump
 * makes Chrome decode every painted `<img>` again. `.hdrPixel` stays visible to
 * keep HDR content on screen.
 */
export const useHideOnRotation = (rootRef: RootRef): void => {
  useAsyncLayoutEffect((signal) => {
    const root = nullthrows(rootRef.current);
    let hidden: HTMLImageElement[] = [];
    let landscape = isLandscape();
    let timer: number | undefined;

    const show = () => {
      for (const image of hidden) {
        image.style.visibility = "";
      }
      hidden = [];
    };

    const onResize = () => {
      // The browser bars and the keyboard resize the window too. One rotation
      // can also fire several events, and only the first starts the timer.
      if (isLandscape() === landscape) return;
      landscape = !landscape;

      // Without HDR content the display has no HDR mode to leave.
      if (!root.querySelector(`.${styles.hdrPixel}`)) return;

      // A React update could land after the first frame at the new size, when
      // the decoding has already started.
      const images = root.querySelectorAll<HTMLImageElement>(
        `img:not(.${styles.hdrPixel})`,
      );
      for (const image of images) {
        image.style.visibility = "hidden";
        hidden.push(image);
      }

      window.clearTimeout(timer);
      timer = window.setTimeout(show, HIDE_MS);
    };

    window.addEventListener("resize", onResize, { signal });
    return () => window.clearTimeout(timer);
  }, []);
};

/** HDR is back about 340 ms after `resize` on a Pixel. The rest is a margin. */
const HIDE_MS = 700;

const isLandscape = (): boolean => window.innerWidth > window.innerHeight;
