import { useState } from "react";

import { useAsyncEffect } from "./useAsyncEffect";

/**
 * Whether `node` is fullscreen. An element is checked directly. A document
 * stands for the whole page.
 */
export const useIsFullscreened = (
  node: Document | Element = document,
): boolean => {
  const [fullscreened, setFullscreened] = useState(() => isFullscreened(node));

  useAsyncEffect(
    (abortSignal) => {
      const document = node instanceof Document ? node : node.ownerDocument;
      const onChange = () => setFullscreened(isFullscreened(node));
      document.addEventListener("fullscreenchange", onChange, {
        signal: abortSignal,
      });
    },
    [node],
  );

  return fullscreened;
};

const isFullscreened = (node: Document | Element): boolean => {
  const document = node instanceof Document ? node : node.ownerDocument;
  const element = node instanceof Document ? node.documentElement : node;
  return document.fullscreenElement === element;
};
