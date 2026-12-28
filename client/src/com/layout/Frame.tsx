import type { ReactNode } from "react";

import { AppRow } from "./AppRow";

import styles from "./Frame.module.css";

type FrameProps = {
  header?: ReactNode;
  /** Receives the element that scrolls `children`, e.g. to observe scrolling inside it. */
  scrollContainerRef?: (element: HTMLElement | null) => void;
  children: ReactNode;
};

/**
 * Full-height centered page frame with the {@link AppRow} above it; its content scrolls
 * inside, the page never does. The `header` row stays put above the scrolling content; use
 * {@link Gap} to push items apart.
 */
export const Frame = ({ header, scrollContainerRef, children }: FrameProps) => (
  <div className={styles.root}>
    <AppRow />
    <main className={styles.frame}>
      {header != null && <header className={styles.header}>{header}</header>}
      <div ref={scrollContainerRef} className={styles.content}>
        {children}
      </div>
    </main>
  </div>
);
