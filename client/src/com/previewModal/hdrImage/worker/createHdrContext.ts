import type { GainMapJpeg } from "../jpeg/parseGainMapJpeg";

/**
 * Resizes the canvas to the photo and sets it up for brighter-than-white
 * output. Throws when the device can't do it.
 */
export const createHdrContext = async (
  canvas: OffscreenCanvas,
  { size, colorSpace }: Pick<GainMapJpeg, "size" | "colorSpace">,
): Promise<{ device: GPUDevice; context: GPUCanvasContext }> => {
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter) throw new Error("No WebGPU adapter");

  const longest = Math.max(size.width, size.height);
  if (longest > adapter.limits.maxTextureDimension2D) {
    throw new Error("The photo is too large for the GPU");
  }

  const device = await adapter.requestDevice({
    // The default limit is 8192, below what most GPUs support.
    requiredLimits: { maxTextureDimension2D: longest },
  });

  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("webgpu");
  if (!context) throw new Error("No WebGPU canvas context");

  context.configure({
    device,
    format: "rgba16float",
    alphaMode: "opaque",
    colorSpace,
    toneMapping: { mode: "extended" },
  });
  // Browsers without HDR canvases ignore the option.
  if (context.getConfiguration()?.toneMapping?.mode !== "extended") {
    throw new Error("No HDR canvas output");
  }

  return { device, context };
};
