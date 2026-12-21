import { useLayoutEffect, useRef, useState } from "react";

import { formatKeyChord } from "../../core/helpers/keyboard";
import { nullthrows } from "../../core/helpers/nullthrows";
import { updateIfChanged } from "../../core/helpers/object";
import type { PreviewSession } from "./context";
import { PreviewControls } from "./controls/PreviewControls";
import { UpgradeIndicator } from "./controls/UpgradeIndicator";
import type { PreviewSource } from "./pickPreviewSource";
import { PreviewStrip } from "./PreviewStrip";
import { usePreviewSwipe } from "./swipe/usePreviewSwipe";

import styles from "./PreviewModal.module.css";

type PreviewModalProps = {
  session: PreviewSession;
  onClose: () => void;
};

/** Full-screen preview of one image from `session`. */
export const PreviewModal = ({ session, onClose }: PreviewModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [pos, setPos] = useState(session.initialPos);
  const zoomedRef = useRef(false);
  const [upgrading, setUpgrading] = useState(false);
  const [rememberedSources] = useState(() => new Map<string, PreviewSource>());
  const swipe = usePreviewSwipe(
    session.files,
    pos,
    setPos,
    viewport,
    zoomedRef,
  );
  const file = nullthrows(session.files[pos]);

  useLayoutEffect(() => {
    const dialog = nullthrows(dialogRef.current);
    const element = nullthrows(viewportRef.current);
    // A closed dialog gives its viewport a size of 0 × 0.
    dialog.showModal();

    const update = () => {
      const { clientWidth: width, clientHeight: height } = element;
      const next = width > 0 && height > 0 ? { element, width, height } : null;
      setViewport((prev) => updateIfChanged(prev, next));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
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
        swipe.navigate(chord === "ArrowLeft" ? -1 : 1);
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
            files={session.files}
            pos={pos}
            segments={session.segments}
            rememberedSources={rememberedSources}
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
          />
        )}
      </div>
      <UpgradeIndicator visible={upgrading} />
      {viewport && (
        <PreviewControls
          viewport={viewport.element}
          pos={pos}
          count={session.files.length}
          onNavigate={swipe.navigate}
          onClose={onClose}
        />
      )}
    </dialog>
  );
};

type Viewport = {
  element: HTMLDivElement;
  width: number;
  height: number;
};
