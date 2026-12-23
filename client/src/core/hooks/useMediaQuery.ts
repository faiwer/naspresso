import { useState } from "react";

import { useAsyncEffect } from "./useAsyncEffect";

/** Whether `query` matches, kept current as the viewport changes. */
export const useMediaQuery = (query: string): boolean => {
  const [matches, setMatches] = useState(
    () => window.matchMedia(query).matches,
  );

  useAsyncEffect(
    (signal) => {
      const media = window.matchMedia(query);
      setMatches(media.matches);
      media.addEventListener("change", () => setMatches(media.matches), {
        signal,
      });
    },
    [query],
  );

  return matches;
};
