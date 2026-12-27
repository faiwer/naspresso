import { nextFrame } from "./nextFrame";

/** Copies the bitmap to the GPU in strips, one per frame, to keep it responsive. */
export const uploadBitmap = async (
  device: GPUDevice,
  bitmap: ImageBitmap,
): Promise<GPUTexture> => {
  const { width, height } = bitmap;
  const texture = device.createTexture({
    size: [width, height],
    format: "rgba8unorm",
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  });

  for (let y = 0; y < height; y += STRIP_ROWS) {
    device.queue.copyExternalImageToTexture(
      { source: bitmap, origin: [0, y] },
      { texture, origin: [0, y] },
      [width, Math.min(STRIP_ROWS, height - y)],
    );
    await nextFrame();
  }
  await device.queue.onSubmittedWorkDone();
  return texture;
};

const STRIP_ROWS = 256;
