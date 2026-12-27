import { useAsyncLayoutEffect } from "../../core/hooks/useAsyncEffect";
import type { Viewport } from "./fittedSize";
import type { FrameSide } from "./frameEnabled";
import type { PreviewSource } from "./pickPreviewSource";
import type { CssPixels, ImagePixels } from "./pixels";
import type { DevicePixelRatio, FitRelativeScale } from "./scales";

export type PreviewTrace = {
  /** Returns a short number for the entry, stable while the modal is open. */
  imageId: (entry: string) => number;
  /** Remembers the center image, to attach it to the motion phases. */
  showCenter: (image: FrameDetail) => void;
  /** Opens a motion phase. An open phase with the same name is replaced. */
  start: <N extends PhaseName>(name: N, detail: PhaseStart[N]) => void;
  /** Counts a pointer move in the phase. No-op when it isn't open. */
  move: (name: PhaseName) => void;
  /** Counts a React commit of the component in every open phase. */
  commit: (component: string) => void;
  /** Closes the phase and records its measure. No-op when it isn't open. */
  end: <N extends PhaseName>(name: N, ...args: PhaseEndArgs[N]) => void;
  /** Ends every open phase as interrupted, because the modal has closed. */
  close: () => void;
  /** Marks a committed change of the viewport's size or pixel ratio. */
  viewport: (previous: Viewport | null, current: Viewport) => void;
  /** Adds a `preview:*` marker to the timeline and returns its start time. */
  mark: <N extends keyof MarkArgs>(name: N, ...args: MarkArgs[N]) => number;
  /** Adds a `preview:*` span to the "Images" track of the "Preview" group. */
  measure: (
    name: "image:decode",
    start: number,
    end: number,
    detail: ImageDetail & { failed?: true },
  ) => void;
};

export const createPreviewTrace = (): PreviewTrace | null => {
  if (!isProfiling) return null;

  const phases = new Map<PhaseName, Phase>();
  const imageIds = new Map<string, number>();
  let center: FrameDetail | null = null;

  const end = (name: PhaseName, detail?: Detail) => {
    const phase = phases.get(name);
    if (!phase) return;
    phases.delete(name);
    const summary = {
      ...detail,
      initial: phase.detail,
      center,
      pointerMoves: phase.moves,
      componentCommits: phase.commits,
    };
    const endTime = mark(`motion:${name}:end`, summary);
    measure(`motion:${name}`, phase.start, endTime, summary, "Motion");
  };

  return {
    imageId(entry: string) {
      const id = imageIds.get(entry) ?? imageIds.size + 1;
      imageIds.set(entry, id);
      return id;
    },
    showCenter(image: FrameDetail) {
      center = image;
    },
    start(name: PhaseName, detail: Detail) {
      const initial = { center, ...detail };
      phases.set(name, {
        start: mark(`motion:${name}:start`, initial),
        detail: initial,
        moves: 0,
        commits: {},
      });
    },
    move(name: PhaseName) {
      const phase = phases.get(name);
      if (phase) {
        phase.moves += 1;
      }
    },
    commit(component: string) {
      for (const phase of phases.values()) {
        phase.commits[component] = (phase.commits[component] ?? 0) + 1;
      }
    },
    end,
    close() {
      for (const name of phases.keys()) {
        end(name, { interrupted: true, event: "modal-closed" });
      }
    },
    viewport(previous: Viewport | null, current: Viewport) {
      mark("viewport:commit", { previous, current });
    },
    mark,
    measure(name: string, start: number, end: number, detail: Detail) {
      measure(name, start, end, detail, "Images");
    },
  };
};

export const usePreviewCommitCount = (
  trace: PreviewTrace | null,
  component: string,
) => {
  useAsyncLayoutEffect(() => trace?.commit(component), trace ? undefined : []);
};

export const describePreviewSource = (
  source: PreviewSource | null,
): SourceDetail | null => {
  if (source == null) return null;
  const bucket = /^\/api\/media\/preview\/(\d+)\//.exec(source.url)?.[1];
  return { edge: source.edge, bucket: bucket ? Number(bucket) : "original" };
};

// Read once at page load, because in-app navigation drops the query string.
const isProfiling =
  new URLSearchParams(location.search).get("profilePreview") === "1";

type SourceDetail = { edge: ImagePixels; bucket: number | "original" };

/** One frame of the strip and the source it shows. */
type FrameDetail = {
  imageId: number | null;
  side: FrameSide;
  fittedWidth: CssPixels;
  fittedHeight: CssPixels;
  pixelRatio: DevicePixelRatio;
  sourceZoom: FitRelativeScale;
  visible: SourceDetail | null;
};

/** One `<img>` element and its loaded size. */
type ImageDetail = {
  imageId: number | null;
  side: FrameSide;
  source: SourceDetail | null;
  naturalWidth: number;
  naturalHeight: number;
};

type PhaseStart = {
  pinch: { scale: FitRelativeScale };
  pan: { scale: FitRelativeScale };
  swipe: { side: "left" | "right" | null };
  "swipe-settle": { delta: -1 | 0 | 1; input: string };
  "zoom-settle": { fromScale: FitRelativeScale; toScale: FitRelativeScale };
  inertia: { scale: FitRelativeScale };
};
type PhaseName = keyof PhaseStart;

type PhaseEndArgs = {
  pinch: [detail: { event: string; scale?: FitRelativeScale }];
  pan: [detail: { event: string; scale?: FitRelativeScale }];
  swipe: [detail: { delta: -1 | 0 | 1; event: string }];
  "swipe-settle": [];
  "zoom-settle": [detail?: { interrupted: true }];
  inertia: [detail?: { interrupted: true }];
};

type MarkArgs = {
  "image:mounted": [detail: ImageDetail];
  "image:load": [detail: ImageDetail];
  "image:load-failed": [detail: ImageDetail];
  "image:decode-start": [detail: ImageDetail];
  "image:decoded": [detail: ImageDetail];
  "image:decode-failed": [detail: ImageDetail];
  "image:discarded": [detail: ImageDetail];
  "image:selected": [
    detail: FrameDetail & {
      pending: SourceDetail | null;
      superseded: SourceDetail | null;
    },
  ];
  "image:visible-commit": [
    detail: FrameDetail & {
      previousVisible: SourceDetail | null;
      previousSide: FrameSide | null;
    },
  ];
  "viewport:resize-observer": [];
};

/** Any payload, for the internals that only forward it. */
type Detail = Record<string, unknown>;
type Phase = {
  start: number;
  detail: Detail;
  moves: number;
  commits: Record<string, number>;
};

const mark = (name: string, detail?: Detail): number =>
  performance.mark(`preview:${name}`, {
    detail: { ...detail, devtools: { dataType: "marker" } },
  }).startTime;

const measure = (
  name: string,
  start: number,
  end: number,
  detail: Detail,
  track: "Images" | "Motion",
) =>
  performance.measure(`preview:${name}`, {
    start,
    end,
    detail: { ...detail, devtools: { trackGroup: "Preview", track } },
  });
