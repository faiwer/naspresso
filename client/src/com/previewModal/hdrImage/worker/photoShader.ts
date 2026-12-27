import type { GainMapMetadata, Rgb } from "../jpeg/gainMapMetadata";
import type { Orientation } from "../jpeg/orientation";
import type { GainMapJpeg } from "../jpeg/parseGainMapJpeg";

/**
 * WGSL that turns the stored pixels upright and applies the gain map. sRGB and
 * Display P3 share the transfer function, so one version covers both.
 */
export const createPhotoShader = ({
  size,
  orientation,
  metadata,
}: Pick<GainMapJpeg, "size" | "orientation" | "metadata">): string => `
@group(0) @binding(0) var base: texture_2d<f32>;
@group(0) @binding(1) var gain: texture_2d<f32>;
@group(0) @binding(2) var smooth_sampler: sampler;

// One triangle that covers the canvas.
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1) * 4 - 1, f32(i >> 1) * 4 - 1, 0, 1);
}

@fragment fn fs(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = position.xy / vec2f(${size.width}, ${size.height});
  let stored = ${STORED_POSITION[orientation]};
  let encoded = textureLoad(base, vec2u(stored * vec2f(textureDimensions(base))), 0).rgb;
  let recovery = textureSampleLevel(gain, smooth_sampler, stored, 0).rgb;

  let linear = select(
    pow((encoded + 0.055) / 1.055, vec3f(2.4)),
    encoded / 12.92,
    encoded <= vec3f(0.04045),
  );
  let log_boost = mix(
    ${vec3(metadata.gainMapMin)},
    ${vec3(metadata.gainMapMax)},
    pow(recovery, 1 / ${vec3(metadata.gamma)}),
  );
  let boosted = (linear + ${vec3(metadata.baseOffset)})
    * exp2(${float(getGainWeight(metadata))} * log_boost)
    - ${vec3(metadata.alternateOffset)};
  let hdr = max(boosted, vec3f(0));
  return vec4f(select(
    1.055 * pow(hdr, vec3f(1 / 2.4)) - 0.055,
    hdr * 12.92,
    hdr <= vec3f(0.0031308),
  ), 1);
}`;

/** How much of the gain to apply, from 0 to 1. */
const getGainWeight = ({
  baseHeadroom,
  alternateHeadroom,
}: Pick<GainMapMetadata, "baseHeadroom" | "alternateHeadroom">): number => {
  const weight =
    (TARGET_STOPS - baseHeadroom) / (alternateHeadroom - baseHeadroom);
  return Math.min(Math.max(weight, 0), 1);
};

/**
 * Display headroom to render for, in stops. A page can't read the real one.
 * This is the most Chrome showed on a Pixel 8 Pro.
 * TODO: replace it with the browser API once it's available.
 *       https://github.com/w3c/window-management/pull/150
 *       https://chromestatus.com/feature/5172386273689600
 */
const TARGET_STOPS = 2.3;

/** Where an upright position (`uv`) is in the stored image. */
const STORED_POSITION: Record<Orientation, string> = {
  1: "uv",
  2: "vec2f(1 - uv.x, uv.y)",
  3: "vec2f(1 - uv.x, 1 - uv.y)",
  4: "vec2f(uv.x, 1 - uv.y)",
  5: "uv.yx",
  6: "vec2f(uv.y, 1 - uv.x)",
  7: "vec2f(1 - uv.y, 1 - uv.x)",
  8: "vec2f(1 - uv.y, uv.x)",
};

const float = (value: number) => value.toFixed(8);
const vec3 = (values: Rgb) => `vec3f(${values.map(float).join(", ")})`;
