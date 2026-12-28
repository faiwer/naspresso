import clsx from "clsx";
import { useRef, useState } from "react";

import { nullthrows } from "../../../core/helpers/nullthrows";
import { useAsyncLayoutEffect } from "../../../core/hooks/useAsyncEffect";

import styles from "./MobileBreadcrumbs.module.css";

type MobileBreadcrumbsProps = {
  /** The listed directory. A new one resets the strip to its right end. */
  path: string;
  items: { title: React.ReactNode }[];
};

/** One-line breadcrumbs that open at their right end and scroll sideways. */
export const MobileBreadcrumbs = ({ path, items }: MobileBreadcrumbsProps) => {
  const rootRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const [hiddenLeft, setHiddenLeft] = useState(false);

  useAsyncLayoutEffect(
    (signal) => {
      const root = nullthrows(rootRef.current);
      const update = () => setHiddenLeft(hasHiddenLeft(root));

      const observer = new ResizeObserver(update);
      observer.observe(root);
      observer.observe(nullthrows(listRef.current));
      root.addEventListener("scroll", update, { signal, passive: true });
      root.scrollLeft = 0;
      update();

      return () => observer.disconnect();
    },
    [path],
  );

  return (
    <nav
      ref={rootRef}
      className={clsx(styles.root, hiddenLeft && styles.hiddenLeft)}
      aria-label="Breadcrumbs"
    >
      <ol ref={listRef} className={styles.list}>
        {items.map(({ title }, index) => (
          <li key={index} className={styles.item}>
            {title}
          </li>
        ))}
      </ol>
    </nav>
  );
};

/** `scrollLeft` is 0 at the right end of a `row-reverse` scroller and negative
 * to the left. */
const hasHiddenLeft = ({ scrollWidth, clientWidth, scrollLeft }: HTMLElement) =>
  scrollWidth - clientWidth + scrollLeft > 1;
