import { FullscreenExitOutlined, FullscreenOutlined } from "@ant-design/icons";
import { Tooltip } from "antd";
import clsx from "clsx";

import { formatKeyChord } from "../../../core/helpers/keyboard";
import { useAsyncEffect } from "../../../core/hooks/useAsyncEffect";
import { useIsFullscreened } from "../../../core/hooks/useIsFullscreened";
import { TooltipKbd } from "../../keyboard/TooltipKbd";

import chromeStyles from "./PreviewControls.module.css";
import styles from "./PreviewFullscreen.module.css";

type PreviewFullscreenProps = {
  /** The preview viewport, whose document receives the shortcut. */
  viewport: HTMLElement;
  container: HTMLElement;
};

/** Toggles the document's fullscreen mode. */
export const PreviewFullscreen = ({
  viewport,
  container,
}: PreviewFullscreenProps) => {
  const fullscreened = useIsFullscreened();

  const toggle = () => {
    const document = viewport.ownerDocument;
    const root = document.documentElement;
    if (document.fullscreenElement === root) {
      void document.exitFullscreen()?.catch(() => null);
    } else {
      void root.requestFullscreen()?.catch(() => null);
    }
  };

  // The plain "F" toggles fullscreen. A modified chord, like shift-F, does not.
  useAsyncEffect(
    (abortSignal) => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (formatKeyChord(event) !== FULLSCREEN_KEY) return;

        event.preventDefault();
        if (event.repeat) return;
        toggle();
      };

      viewport.ownerDocument.addEventListener("keydown", onKeyDown, {
        signal: abortSignal,
      });
    },
    [viewport],
  );

  return (
    <div onPointerDown={(event) => event.stopPropagation()}>
      <Tooltip
        title={
          <span className={styles.tooltip}>
            {fullscreened ? "Exit full screen" : "Full screen"}{" "}
            <TooltipKbd chord={FULLSCREEN_KEY} />
          </span>
        }
        placement="bottomRight"
        getPopupContainer={() => container}
      >
        <button
          type="button"
          className={clsx(chromeStyles.button, chromeStyles.fullscreen)}
          tabIndex={-1}
          aria-label={fullscreened ? "Exit full screen" : "Full screen"}
          aria-pressed={fullscreened}
          onClick={toggle}
        >
          {fullscreened ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
        </button>
      </Tooltip>
    </div>
  );
};

/** The plain key that toggles fullscreen. */
export const FULLSCREEN_KEY = "F";
