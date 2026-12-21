import { useEffect, useRef } from "react";

/**
 * A ref that turns `true` once the component unmounts. Read it from work that
 * outlives the render, such as a promise callback, to skip the update.
 */
export const useIsUnmounted = (): { current: boolean } => {
  const isUnmounted = useRef(false);
  useEffect(
    () => () => {
      isUnmounted.current = true;
    },
    [],
  );
  return isUnmounted;
};
