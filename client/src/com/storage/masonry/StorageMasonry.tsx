import { useMemo, useRef, useState } from "react";

import { getOriginalEntryName } from "../../../api/storage";
import { rootFontSize } from "../../../core/helpers/browser";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { updateIfChanged } from "../../../core/helpers/object";
import { useAsyncLayoutEffect } from "../../../core/hooks/useAsyncEffect";
import {
  PreviewQueueProvider,
  usePreviewQueue,
} from "../queue/usePreviewQueue";
import type { StorageViewProps } from "../StorageList";
import {
  MASONRY_GAP_PX,
  MASONRY_MIN_COLUMN_REM,
  masonryColumnCount,
  masonryTileAspect,
  packMasonryColumns,
} from "./packMasonryColumns";
import { MasonrySkeleton, useMasonrySkeletons } from "./skeletons";
import { Tile } from "./Tile";

import styles from "./StorageMasonry.module.css";

export const StorageMasonry = ({
  segments,
  entries,
  skeletons,
  scrollContainer,
  openImage,
  encryption,
}: StorageViewProps) => {
  const queue = usePreviewQueue(scrollContainer);
  const rootRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, rem: 16, compactPortrait: false });

  useAsyncLayoutEffect((signal) => {
    const root = nullthrows(rootRef.current);
    const portraitQuery = window.matchMedia(COMPACT_PORTRAIT_QUERY);

    const update = () => {
      const width = root.clientWidth;
      const rem = rootFontSize();
      const compactPortrait = portraitQuery.matches;
      setBox((prev) => updateIfChanged(prev, { width, rem, compactPortrait }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    portraitQuery.addEventListener("change", update, { signal });

    return () => observer.disconnect();
  }, []);

  const { width, rem, compactPortrait } = box;
  const columnCount = compactPortrait
    ? 2
    : masonryColumnCount(width, MASONRY_MIN_COLUMN_REM * rem, MASONRY_GAP_PX);
  const columnWidth =
    (width - MASONRY_GAP_PX * (columnCount - 1)) / columnCount;
  const { columns, heights } = useMemo(
    () =>
      packMasonryColumns(
        entries.map((entry, index) => ({ entry, index })),
        columnCount,
        ({ entry }) => masonryTileAspect(entry) * columnWidth + MASONRY_GAP_PX,
      ),
    [entries, columnCount, columnWidth],
  );
  const skeletonSlots = useMasonrySkeletons(
    skeletons,
    heights,
    columnWidth,
    MASONRY_GAP_PX,
  );

  return (
    <PreviewQueueProvider queue={queue}>
      <div ref={rootRef} className={styles.root}>
        {columns.map((column, col) => (
          <div key={col} className={styles.column}>
            {column.map(({ entry, index }) => (
              <Tile
                key={getOriginalEntryName(entry)}
                entry={entry}
                index={index}
                segments={segments}
                openImage={openImage}
                encryption={encryption}
              />
            ))}
            {(skeletonSlots[col] ?? []).map((index) => (
              <MasonrySkeleton key={`skeleton-${index}`} index={index} />
            ))}
          </div>
        ))}
      </div>
    </PreviewQueueProvider>
  );
};

const COMPACT_PORTRAIT_QUERY = "(orientation: portrait) and (width < 61.25rem)";
