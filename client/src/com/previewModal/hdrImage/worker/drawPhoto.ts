import type { GainMapJpeg } from "../jpeg/parseGainMapJpeg";
import { createHdrContext } from "./createHdrContext";
import { nextFrame } from "./nextFrame";
import { createPhotoShader } from "./photoShader";
import { uploadBitmap } from "./uploadBitmap";

/** Draws the photo with its gain map once, at full resolution. */
export const drawPhoto = async (
  canvas: OffscreenCanvas,
  photo: GainMapJpeg,
): Promise<void> => {
  const bitmaps = await Promise.all([
    decode(photo.photo),
    decode(photo.gainMap),
  ]);
  const { device, context } = await createHdrContext(canvas, photo);

  const work = async () => {
    device.pushErrorScope("validation");
    device.pushErrorScope("out-of-memory");

    const textures: GPUTexture[] = [];
    for (const bitmap of bitmaps) {
      textures.push(await uploadBitmap(device, bitmap));
      bitmap.close();
    }
    await render(device, context, photo, textures);

    const errors = [await device.popErrorScope(), await device.popErrorScope()];
    const error = errors.find((found) => found != null);
    if (error) throw new Error(error.message);

    // The canvas is presented on a frame. The worker must outlive it.
    await nextFrame();
    await nextFrame();
  };
  await Promise.race([work(), rejectWhenLost(device)]);
};

/** The encoded values as stored. The shader does all the color math. */
const decode = (jpeg: Uint8Array<ArrayBuffer>) =>
  createImageBitmap(new Blob([jpeg], { type: "image/jpeg" }), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });

const render = async (
  device: GPUDevice,
  context: GPUCanvasContext,
  photo: GainMapJpeg,
  [base, gain]: GPUTexture[],
) => {
  const module = device.createShaderModule({ code: createPhotoShader(photo) });
  const pipeline = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: { module },
    fragment: { module, targets: [{ format: "rgba16float" }] },
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: base.createView() },
      { binding: 1, resource: gain.createView() },
      {
        binding: 2,
        resource: device.createSampler({
          magFilter: "linear",
          minFilter: "linear",
        }),
      },
    ],
  });

  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: context.getCurrentTexture().createView(),
        loadOp: "clear",
        storeOp: "store",
      },
    ],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
};

const rejectWhenLost = async (device: GPUDevice): Promise<never> => {
  const { message } = await device.lost;
  throw new Error(`GPU device lost: ${message}`);
};
