import { createRoot, useLayoutEffect, useState } from "react";
import { act } from "react/testing";
import { describe, expect, it, onTestFinished } from "vitest";

import type { PreviewSource } from "./pickPreviewSource";
import { asImagePixels } from "./pixels";
import { usePreviewImages } from "./usePreviewImages";

describe("usePreviewImages", () => {
  it("upgrades a side image once it becomes the center", async () => {
    const small = source(1024);
    const large = source(2048);
    const frame = await mount(large);

    // A side frame cannot upgrade, so it settles on the smaller source.
    // (remembered has "1024" key)
    expect(frame.view().pending).toEqual(small);
    await frame.decode();
    expect(frame.view()).toEqual({ visible: small, pending: null });

    // Now the center. The remembered resolution is too small for it.
    await frame.promote();
    expect(frame.view()).toEqual({ visible: small, pending: large });
  });

  it("upgrades the shown image when the resolution grows", async () => {
    const small = source(1024);
    const large = source(2048);
    const frame = await mountCenter(small);

    await frame.decode();
    expect(frame.view()).toEqual({ visible: small, pending: null });

    await frame.change(large);
    expect(frame.view()).toEqual({ visible: small, pending: large });
  });

  it("doesn't remember a canvas", async () => {
    const small = source(1024);
    const canvas = canvasSource(8160);
    const frame = await mountCenter(small);
    await frame.decode();

    await frame.change(canvas);
    await frame.decode();
    expect(frame.view()).toEqual({ visible: canvas, pending: null });

    // Only the preview is safe to restore in a side frame later.
    expect(frame.rememberedSources.get("/photo.jpg")).toEqual(small);
  });
});

type View = {
  visible: PreviewSource | null;
  pending: PreviewSource | null;
};

type ProbeProps = {
  desired: PreviewSource;
  rememberedSources: Map<string, PreviewSource>;
  onPromote: (promote: () => void) => void;
};

const Probe = ({ desired, rememberedSources, onPromote }: ProbeProps) => {
  const [canUpgrade, setCanUpgrade] = useState(false);
  const images = usePreviewImages({
    desired,
    enabled: true,
    canUpgrade,
    rememberedSources,
    entryPath: "/photo.jpg",
    lastMotionAt: { current: -Infinity },
  });

  useLayoutEffect(() => {
    onPromote(() => setCanUpgrade(true));
  }, [onPromote]);

  return (
    <button
      type="button"
      data-visible={JSON.stringify(images.visible)}
      data-pending={JSON.stringify(images.pending)}
      onClick={() => {
        const url = images.pending?.url;
        if (url != null) {
          images.onDecoded(url);
        }
      }}
    />
  );
};

const mount = async (desired: PreviewSource) => {
  const rememberedSources = new Map<string, PreviewSource>([
    ["/photo.jpg", source(1024)],
  ]);
  let promote = (): void => {
    throw new Error("probe is not mounted");
  };

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  onTestFinished(async () => {
    await act(() => {
      root.unmount();
    });
    host.remove();
  });

  await act(() => {
    root.render(
      <Probe
        desired={desired}
        rememberedSources={rememberedSources}
        onPromote={(next) => {
          promote = next;
        }}
      />,
    );
  });

  return {
    promote: () => act(() => promote()),
    view: (): View => ({
      visible: read(host, "visible"),
      pending: read(host, "pending"),
    }),
    decode: () => click(host),
  };
};

type CenterProps = {
  initial: PreviewSource;
  rememberedSources: Map<string, PreviewSource>;
  onChange: (change: (desired: PreviewSource) => void) => void;
};

/** A center frame. `desired` starts fitted and then grows. */
const Center = ({ initial, rememberedSources, onChange }: CenterProps) => {
  const [desired, setDesired] = useState(initial);
  const images = usePreviewImages({
    desired,
    enabled: true,
    canUpgrade: true,
    rememberedSources,
    entryPath: "/photo.jpg",
    lastMotionAt: { current: -Infinity },
  });

  useLayoutEffect(() => {
    onChange(setDesired);
  }, [onChange]);

  return (
    <button
      type="button"
      data-visible={JSON.stringify(images.visible)}
      data-pending={JSON.stringify(images.pending)}
      onClick={() => {
        const url = images.pending?.url;
        if (url != null) {
          images.onDecoded(url);
        }
      }}
    />
  );
};

const mountCenter = async (initial: PreviewSource) => {
  const rememberedSources = new Map<string, PreviewSource>();
  let change = (_desired: PreviewSource): void => {
    throw new Error("probe is not mounted");
  };

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  onTestFinished(async () => {
    await act(() => {
      root.unmount();
    });
    host.remove();
  });

  await act(() => {
    root.render(
      <Center
        initial={initial}
        rememberedSources={rememberedSources}
        onChange={(next) => {
          change = next;
        }}
      />,
    );
  });

  return {
    rememberedSources,
    change: (desired: PreviewSource) => act(() => change(desired)),
    view: (): View => ({
      visible: read(host, "visible"),
      pending: read(host, "pending"),
    }),
    decode: () => click(host),
  };
};

const click = (host: HTMLElement) => {
  const button = host.querySelector("button");
  if (button == null) {
    throw new Error("probe is not mounted");
  }
  return act(() => {
    button.click();
  });
};

const read = (host: HTMLElement, key: keyof View): PreviewSource | null => {
  const text = host.querySelector("button")?.dataset[key];
  return text == null ? null : (JSON.parse(text) as PreviewSource);
};

const source = (edge: number): PreviewSource => ({
  url: `/preview/${edge}`,
  edge: asImagePixels(edge),
  renderer: "img",
});

const canvasSource = (edge: number): PreviewSource => ({
  ...source(edge),
  renderer: "hdrCanvas",
});
