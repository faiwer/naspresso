import { useRef, useState } from "react";

import { IS_ANDROID } from "../../core/helpers/browser";
import { formatKeyChord } from "../../core/helpers/keyboard";
import { nullthrows } from "../../core/helpers/nullthrows";
import { updateIfChanged } from "../../core/helpers/object";
import {
  useAsyncEffect,
  useAsyncLayoutEffect,
} from "../../core/hooks/useAsyncEffect";
import { usePixelRatio } from "../../core/hooks/usePixelRatio";
import type { PreviewSession } from "./context";
import { UpgradeIndicator } from "./controls/UpgradeIndicator";
import type { Viewport } from "./fittedSize";
import type { PreviewSource } from "./pickPreviewSource";
import { asCssPixelSize, type CssPixelSize } from "./pixels";
import { PreviewStrip } from "./PreviewStrip";
import {
  createPreviewTrace,
  usePreviewCommitCount,
  type PreviewTrace,
} from "./previewTrace";
import { asDevicePixelRatio } from "./scales";
import { usePreviewSwipe } from "./swipe/usePreviewSwipe";
import { useHideOnRotation } from "./useHideOnRotation";

import styles from "./PreviewModal.module.css";

type PreviewModalProps = {
  session: PreviewSession;
  /** Asks the caller for files after the last one. */
  onRequestMore: () => void;
  onClose: () => void;
};

/** Full-screen preview of one image from `session`. */
export const PreviewModal = ({
  session,
  onRequestMore,
  onClose,
}: PreviewModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  // Should be outside of <PreviewStip/> in HTML but inside logically. Thus,
  // <PreviewControls/> uses a portal to render into this container, made here.
  const [controlsContainer, setControlsContainer] =
    useState<HTMLDivElement | null>(null);

  const [viewportSize, setViewportSize] = useState<MeasuredViewport | null>(
    null,
  );
  const pixelRatio = asDevicePixelRatio(usePixelRatio());
  const viewport = viewportSize && { ...viewportSize, pixelRatio };
  const [pos, setPos] = useState(session.initialPos);
  const zoomedRef = useRef(false);
  const [upgrading, setUpgrading] = useState(false);
  const [rememberedSources] = useState(() => new Map<string, PreviewSource>());
  const [trace] = useState(createPreviewTrace);
  const swipe = usePreviewSwipe(
    session.files,
    pos,
    setPos,
    viewport,
    zoomedRef,
    trace,
  );
  const file = nullthrows(session.files[pos]);
  const isLast = pos === session.files.length - 1;

  usePreviewCommitCount(trace, "PreviewModal");
  useViewportTrace(trace, viewport);
  if (IS_ANDROID) {
    // oxlint-disable-next-line react/hooks -- constant.
    useHideOnRotation(viewportRef);
  }

  const navigate = (delta: -1 | 1) => {
    if (delta === 1 && isLast) {
      onRequestMore();
    } else {
      swipe.navigate(delta);
    }
  };

  // A failed request waits for `pos` to move, so it isn't retried in a loop.
  useAsyncEffect(() => {
    if (pos >= session.files.length - 1 - LOOKAHEAD) {
      onRequestMore();
    }
  }, [pos, session.files.length]);

  useAsyncLayoutEffect(() => {
    const dialog = nullthrows(dialogRef.current);
    const element = nullthrows(viewportRef.current);
    // A closed dialog gives its viewport a size of 0 × 0.
    dialog.showModal();

    const update = () => {
      const { clientWidth: width, clientHeight: height } = element;
      const next =
        width > 0 && height > 0
          ? { element, ...asCssPixelSize({ width, height }) }
          : null;
      setViewportSize((prev) => updateIfChanged(prev, next));
    };

    update();
    const observer = new ResizeObserver(() => {
      trace?.mark("viewport:resize-observer");
      update();
    });
    observer.observe(element);
    return () => {
      trace?.close();
      observer.disconnect();
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.overlay}
      aria-label={file.name}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        const chord = formatKeyChord(event.nativeEvent);
        if (chord !== "ArrowLeft" && chord !== "ArrowRight") return;
        event.preventDefault();
        if (zoomedRef.current) return;
        navigate(chord === "ArrowLeft" ? -1 : 1);
      }}
      onPointerDown={swipe.onPointerDown}
      onPointerMove={swipe.onPointerMove}
      onPointerUp={swipe.onPointerUp}
      onPointerCancel={swipe.onPointerCancel}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        ref={viewportRef}
        className={styles.viewport}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        {viewport && (
          <PreviewStrip
            trace={trace}
            files={session.files}
            pos={pos}
            session={session}
            rememberedSources={rememberedSources}
            controlsContainer={nullthrows(controlsContainer)}
            viewport={viewport}
            translateX={swipe.translateX}
            swipeReleasing={swipe.settling}
            promoted={swipe.promoted}
            downloaded={swipe.downloaded}
            onDownloaded={swipe.markDownloaded}
            onSwipeSettled={swipe.onSettled}
            cancelPendingSwipe={swipe.cancelPending}
            isZoomedRef={zoomedRef}
            onUpgradingChange={setUpgrading}
            onNavigate={navigate}
            onClose={onClose}
          />
        )}
      </div>
      <UpgradeIndicator visible={upgrading} />
      <div ref={setControlsContainer} />
    </dialog>
  );
};

/** Reports each committed viewport change to the trace. */
const useViewportTrace = (
  trace: PreviewTrace | null,
  viewport: Viewport | null,
) => {
  const previousRef = useRef<Viewport | null>(null);

  useAsyncLayoutEffect(() => {
    if (!trace || !viewport) return;

    // The modal's viewport also holds a DOM element, which can't be cloned
    // into a performance entry.
    const { width, height, pixelRatio } = viewport;
    const current = { width, height, pixelRatio };
    trace.viewport(previousRef.current, current);
    previousRef.current = current;
  }, [viewport?.width, viewport?.height, viewport?.pixelRatio]);
};

type MeasuredViewport = CssPixelSize & { element: HTMLDivElement };

/** How many files before the last one the next request starts. */
const LOOKAHEAD = 3;
