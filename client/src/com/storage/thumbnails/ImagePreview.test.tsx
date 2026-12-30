import { createRoot, useState } from "react";
import { act } from "react/testing";
import { expect, it, onTestFinished, vi } from "vitest";

import type { ImageMetadata, StorageFile } from "../../../api/storage.io";
import { nullthrows } from "../../../core/helpers/nullthrows";
import { PreviewModalOpenContext } from "../../previewModal/context";
import { ImagePreview as MasonryPreview } from "../masonry/ImagePreview";
import { PreviewQueue } from "../queue/PreviewQueue";
import { PreviewQueueProvider } from "../queue/usePreviewQueue";
import { ImagePreview as ThumbnailPreview } from "./ImagePreview";

it("drops gallery images while the preview modal is open", async () => {
  // Both view modes show their cached previews.
  const gallery = await mount();
  expect(gallery.images()).toHaveLength(2);

  // The modal covers the gallery, so its images only cost memory.
  await gallery.toggleModal();
  expect(gallery.images()).toHaveLength(0);

  // Closing the modal brings them back.
  await gallery.toggleModal();
  expect(gallery.images()).toHaveLength(2);
});

const mount = async () => {
  HTMLImageElement.prototype.decode = vi.fn(() => Promise.resolve());
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const queue = new PreviewQueue(host);

  onTestFinished(async () => {
    await act(() => root.unmount());
    host.remove();
  });

  // A second `root.render` would remount the tree and lose its state.
  const Gallery = () => {
    const [open, setOpen] = useState(false);
    return (
      <PreviewModalOpenContext.Provider value={open}>
        <PreviewQueueProvider queue={queue}>
          <div>
            <button onClick={() => setOpen(!open)} />
            <MasonryPreview file={file} image={image} index={0} />
            <ThumbnailPreview file={file} image={image} index={0} />
          </div>
        </PreviewQueueProvider>
      </PreviewModalOpenContext.Provider>
    );
  };
  await act(() => root.render(<Gallery />));

  return {
    toggleModal: () =>
      act(() => nullthrows(host.querySelector("button")).click()),
    images: () => host.querySelectorAll("img"),
  };
};

const image: ImageMetadata = {
  width: 800,
  height: 800,
  hdr: "none",
  animated: false,
  geo: "none",
  takenAt: null,
};

const file: StorageFile = {
  kind: "file",
  name: "photo.jpg",
  location: "/",
  originalName: null,
  size: 1000,
  mime: "image/jpeg",
  createdAt: null,
  modifiedAt: 0,
  hasPreview: true,
  image,
};
