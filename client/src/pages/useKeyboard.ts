import { useNavigate } from "react-router";

import { IS_MAC } from "../core/helpers/browser";
import { formatKeyChord, isTypingTarget } from "../core/helpers/keyboard";
import { useAsyncEffect } from "../core/hooks/useAsyncEffect";
import { routes } from "../core/routes";

type KeyboardArgs = {
  segments: string[];
};

/** Keyboard shortcuts for the storage page. */
export const useKeyboard = ({ segments }: KeyboardArgs) => {
  const navigate = useNavigate();

  useAsyncEffect(
    (abortSignal) => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.repeat || isTypingTarget(event.target)) return;

        const chord = formatKeyChord(event);
        const matches =
          chord === "Backspace" || (IS_MAC && chord === "cmd-ArrowUp");
        if (!matches || segments.length === 0) return;

        event.preventDefault();
        void navigate(routes.storage(segments.slice(0, -1)));
      };

      document.addEventListener("keydown", onKeyDown, { signal: abortSignal });
    },
    [segments],
  );
};
