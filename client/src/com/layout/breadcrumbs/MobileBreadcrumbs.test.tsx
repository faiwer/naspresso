import { createRoot, useState } from "react";
import { act } from "react/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { makeSegmentBreadcrumbs } from "../../storage/SegmentBreadcrumb";
import { MobileBreadcrumbs } from "./MobileBreadcrumbs";

import styles from "./MobileBreadcrumbs.module.css";

vi.mock("@ant-design/icons", () => ({
  DatabaseFilled: () => null,
  LockFilled: () => null,
  UnlockFilled: () => null,
}));

vi.mock("react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("fades the left side only while something is hidden there", async () => {
  // A path wider than the strip opens at its right end, so its start is hidden.
  stubWidths({ scrollWidth: 500, clientWidth: 200 });
  const nav = await renderBreadcrumbs(["Photos", "2026"]);
  expect(nav.classList.contains(styles.hiddenLeft)).toBe(true);

  // Reaching the start of the path leaves nothing to hint at.
  await scrollTo(nav, -300);
  expect(nav.classList.contains(styles.hiddenLeft)).toBe(false);

  // Scrolling back hides the start again.
  await scrollTo(nav, -100);
  expect(nav.classList.contains(styles.hiddenLeft)).toBe(true);
});

it("doesn't fade a path that fits", async () => {
  stubWidths({ scrollWidth: 200, clientWidth: 200 });
  const nav = await renderBreadcrumbs(["Photos"]);

  expect(nav.classList.contains(styles.hiddenLeft)).toBe(false);
});

it("returns to the right end when another directory opens", async () => {
  const Harness = () => {
    const [segments, setSegments] = useState(["Photos", "2026", "Italy"]);
    return (
      <>
        <MobileBreadcrumbs
          path={segments.join("/")}
          items={makeSegmentBreadcrumbs(segments, "none")}
        />
        <button onClick={() => setSegments(["Photos", "2026"])}>
          Open parent
        </button>
      </>
    );
  };

  // The user scrolls back to reach a parent.
  stubWidths({ scrollWidth: 500, clientWidth: 200 });
  const nav = await render(<Harness />);
  await scrollTo(nav, -300);

  // Opening it must show the end of the new path, not the old offset.
  await act(() => host.querySelector("button")?.click());
  expect(nav.isConnected).toBe(true);
  expect(nav.scrollLeft).toBe(0);
  expect(nav.classList.contains(styles.hiddenLeft)).toBe(true);
});

it("links the parents but not the current folder", async () => {
  const nav = await renderBreadcrumbs(["Photos", "2026"]);
  const links = Array.from(nav.querySelectorAll("a"));

  expect(links.map((link) => link.textContent)).toEqual(["Storage", "Photos"]);
  expect(nav.textContent).toContain("2026");
});

const renderBreadcrumbs = (segments: string[]) =>
  render(
    <MobileBreadcrumbs
      path={segments.join("/")}
      items={makeSegmentBreadcrumbs(segments, "none")}
    />,
  );

const render = async (node: React.ReactNode) => {
  await act(() => {
    root.render(node);
  });

  const nav = host.querySelector("nav");
  if (!nav) throw new Error("The breadcrumbs are not rendered");
  return nav;
};

const stubWidths = (widths: { scrollWidth: number; clientWidth: number }) => {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(
    widths.scrollWidth,
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(
    widths.clientWidth,
  );
};

const scrollTo = (nav: HTMLElement, scrollLeft: number) =>
  act(() => {
    nav.scrollLeft = scrollLeft;
    nav.dispatchEvent(new Event("scroll"));
  });
