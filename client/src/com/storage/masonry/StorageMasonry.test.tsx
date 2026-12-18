import { createRoot } from "react";
import { act } from "react/testing";
import { expect, it, vi } from "vitest";

import { StorageMasonry } from "./StorageMasonry";

vi.mock("./Tile", () => ({
  Tile: ({ entry }: { entry: { name: string } }) => <span>{entry.name}</span>,
}));

vi.mock("antd", () => ({ Skeleton: {} }));

it.each([
  { width: 360, regularColumns: 1 },
  { width: 800, regularColumns: 3 },
])(
  "uses exactly two columns in compact portrait at a listing width of $width",
  async ({ width, regularColumns }) => {
    const portraitQuery = Object.assign(new EventTarget(), { matches: true });
    const matchMedia = vi.fn(() => portraitQuery);
    vi.stubGlobal("matchMedia", matchMedia);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const clientWidth = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(width);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const columns = () => Array.from(host.firstElementChild?.children ?? []);

    try {
      await act(() => {
        root.render(
          <StorageMasonry
            segments={[]}
            entries={["First", "Second"].map((name) => ({
              kind: "dir",
              name,
              modifiedAt: 0,
              createdAt: null,
            }))}
            skeletons={0}
            scrollContainer={host}
            openImage={() => {}}
            encryption="none"
          />,
        );
      });

      expect(matchMedia).toHaveBeenCalledWith(
        "(orientation: portrait) and (width < 61.25rem)",
      );
      expect(columns().map((column) => column.textContent)).toEqual([
        "First",
        "Second",
      ]);

      await act(() => {
        portraitQuery.matches = false;
        portraitQuery.dispatchEvent(new Event("change"));
      });
      expect(columns()).toHaveLength(regularColumns);
    } finally {
      await act(() => root.unmount());
      host.remove();
      clientWidth.mockRestore();
      vi.unstubAllGlobals();
    }
  },
);
