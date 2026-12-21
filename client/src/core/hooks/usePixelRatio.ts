import { useState } from "react";

import { useAsyncLayoutEffect } from "./useAsyncEffect";

/**
 * `window.devicePixelRatio`, kept current as the window moves between
 * screens or the page is zoomed. Layout-phase, so consumers paint at the
 * right resolution on the first frame.
 */
export const usePixelRatio = (): number => {
  const [ratio, setRatio] = useState(window.devicePixelRatio);

  useAsyncLayoutEffect((signal) => {
    // One controller per armed query. Aborting it drops that listener; the
    // effect's signal aborts whichever one is current.
    let armed: AbortController | null = null;
    signal.addEventListener("abort", () => armed?.abort(), { once: true });
    let media = "";

    const watch = () => {
      const current = window.devicePixelRatio;
      setRatio(current);

      // The query only fires when the ratio leaves its value, so it has to be
      // re-armed on the new one. The previous listener goes with it.
      const next = `(resolution: ${current}dppx)`;
      if (next === media) return;

      armed?.abort();

      media = next;
      armed = new AbortController();
      window
        .matchMedia(next)
        .addEventListener("change", watch, { signal: armed.signal });
    };

    watch();
    window.addEventListener("resize", watch, { signal });
  }, []);

  return ratio;
};
