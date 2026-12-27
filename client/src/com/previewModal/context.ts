import { createContext, useContext } from "react";

import type { StorageFile } from "../../api/storage.io";
import { nullthrows } from "../../core/helpers/nullthrows";

/** One open preview: the caller's image files and which one is showing. */
export type PreviewSession = {
  files: StorageFile[];
  /** Index into `files`. */
  initialPos: number;
  /** Directory that contains every file, as path segments. */
  segments: string[];
  /** MIME types whose browser decode probe failed; use generated previews for them. */
  unsupportedImageMimes: ReadonlySet<string>;
  /** More files may follow the last one. */
  hasMore: boolean;
  /** Waiting for the caller to answer {@link OpenPreviewArgs['onNearEnd']}. */
  isLoading: boolean;
};

export type OpenPreviewArgs = {
  files: StorageFile[];
  /** Index into `files`. */
  initialPos: number;
  /** Directory that contains every file, used to build its download URL. */
  segments: string[];
  /**
   * The user nears the last file. Answer through the {@link PreviewHandle}.
   * Without it, `files` is everything.
   */
  onNearEnd?: () => void;
  /** The preview closed, however it happened. The handle is dead after it. */
  onClose?: () => void;
};

/** Lets the caller feed and close the preview it opened. */
export type PreviewHandle = {
  /** Adds files after the last one and ends the pending request. */
  append: (files: StorageFile[]) => void;
  /** Ends the pending request without files; a later `onNearEnd` may retry. */
  fail: () => void;
  /** There are no more files. */
  end: () => void;
  close: () => void;
};

export type PreviewModalApi = {
  /** Opens the preview on `files[initialPos]`. `null` if one is already open. */
  openPreviewModal: (args: OpenPreviewArgs) => PreviewHandle | null;
};

export const PreviewModalContext = createContext<PreviewModalApi | null>(null);

/** The app preview modal. Throws outside {@link PreviewModalProvider}. */
export const usePreviewModalContextX = (): PreviewModalApi =>
  nullthrows(
    useContext(PreviewModalContext),
    "usePreviewModalContextX must be used inside PreviewModalProvider",
  );

/** Apart from {@link PreviewModalContext}, whose value never changes. */
export const PreviewModalOpenContext = createContext(false);

/** Whether the preview modal is on screen, covering the page. */
export const useIsPreviewModalOpen = (): boolean =>
  useContext(PreviewModalOpenContext);
