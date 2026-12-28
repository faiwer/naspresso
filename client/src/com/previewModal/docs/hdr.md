# HDR on Android Chrome: known problems

Known HDR problems of the preview modal on Android Chrome:

- what happens;
- what was tried and failed;
- what the code does about it
- and what that costs.

Measured in December 2026 on a Pixel 8 Pro (Android 17) with Chrome Canary 162 and Chrome Stable 159. Nothing here was checked on another phone.

Terms used below:

- **HDR/SDR ratio**, or headroom: how much brighter than SDR white the display can go right now. Android changes it with the screen brightness. On the Pixel it is 4.93 (2.3 stops) at usual brightness and 1 when the display is not in HDR mode.
- **Gain-map photo**: a file holding an SDR picture plus a second picture (the gain map) that says how much brighter each pixel is in HDR. Ultra HDR JPEGs from a Pixel are of this kind, and so are the server's AVIF previews of them.

## Chrome Stable 159 loses HDR

- **Problem.** Chrome Stable 159 sometimes stops asking Android for HDR. With HDR photos and the HDR pixel on screen, its surface asked for a ratio of 1, so the display stayed in SDR. Canary 162 on the same phone asks for 4.93.
- **Cause.** A catch-22 in Chrome. It asks Android for HDR mode only when it has drawn into an HDR surface, and it picks an HDR surface only when the display is already in HDR mode. So once the display is in SDR, Chrome cannot get it out by itself.
- **Doesn't work.** Reloading the tab. Sending Chrome to the background and back.
- **Brings it back.** Switching to another app that has HDR content on screen, and then back to Chrome. The other app puts the display in HDR mode, which breaks the loop.
- **Fixed in Chromium.** [Android: Make the HDR color space be ... HDR](https://chromium-review.googlesource.com/c/chromium/src/+/8911002) landed on December 7, 2026 ([bug 40263227](https://issues.chromium.org/issues/40263227)). Stable `159.0.8154.112` does not have it. Beta `161.0.8219.7` and Canary `162.0.8242.0` do.
- **Applied.** Nothing in the app. Development and measurements use Canary 162.
- **How to check.** With a photo open, `adb shell dumpsys SurfaceFlinger | grep ChromeChildSurface` shows `desiredHdrSdrRatio=1` when HDR is lost and `4.92611` when it is on.

## The display leaves HDR while a photo loads

- **Problem.** The display is in HDR mode only while HDR content is on screen. Swiping to a photo that is still loading shows a skeleton, so the brightness could jump HDR → SDR → HDR.
- **Applied.** `HdrPixel`: a 1×1 BT.2020 PQ PNG, brighter than SDR white, in every frame of an HDR photo (`gain_map`, `pq`, `hlg`). The loaded photo covers it.
- **Rule.** The pixel must really be painted. Hiding it would let the display leave HDR mode, so `useHideOnRotation` skips it.

## A brightness change re-decodes every photo

- **Problem.** Every time the HDR/SDR ratio changes, Chrome decodes every painted gain-map `<img>` again, once per step of the change. With a steady ratio there are no decodes.
- **What triggers it.** Any change of screen brightness: the slider, or adaptive brightness following the room light. In all three hand-held traces the light reading fell 4–5 s after a rotation and the screen dimmed. Why it fell (a hand over the sensor, the new angle) was not measured.
- **What the user sees.** The decodes run on a raster thread, not on the main thread. But the main thread waits for the commits behind them, and touch events are barely delivered.
  - Canary 162, two 1152×2048 AVIF previews as neighbours: 27 decodes in a row over 4.3 s, still running when the trace ended. A swipe made in that time delivered 2 `pointermove` events.
  - Stable 159, three 1024×576 AVIF previews: 25–32 decodes longer than 20 ms per brightness change, and the main thread blocked for 600–700 ms out of 4 s. The HDR pixel PNG was decoded again on every step too.
- **Cause in Chromium.** Android reports every ratio change and Chrome forwards each one with no throttling. The ratio is built into the HDR output colour space, and the decode cache rejects a cached image when that colour space differs. Chromium's own comment calls that check "overly pessimistic". Reported as [issue 600808138](https://issues.chromium.org/issues/600808138). macOS had the same lag and got a throttle in 2024; Android has none.
- **Doesn't work.**
  - Detecting or preventing the change. A page has no brightness API and no light sensor, and Screen Wake Lock only stops the idle dimming.
  - Keeping the neighbours hidden until a swipe starts. A hidden `<img>` is not decoded again, but showing it can cost one decode per image (about 150 ms). Shown at touch start, that held the screen for 165–328 ms.
- **Not affected.** The HDR canvas: it applies the gain map itself for a fixed headroom, so Chrome only sees finished pixels. It is not used for the neighbours because of its other problems, described below.
- **Applied.** Nothing.
- **Tradeoff.** Swipes stutter for a few seconds after the screen brightness changes, until Chromium fixes it.

## Rotation re-decodes every photo

- **Problem.** Android's rotation animation puts a screenshot of the screen on top, and that layer asks for a ratio of 1. Chrome keeps asking for 4.93 the whole time. The display ratio dips for a few hundred milliseconds, to 2.2–3.6 and once to 1, and is back at 4.93 about 340 ms after `resize`.
- **What the user sees.** The dip is a ratio change like any other, so every painted gain-map `<img>` is decoded again for each step (see "A brightness change re-decodes every photo"). Chrome kept decoding for 0.5–8 s after one rotation: 44 decodes and 7.9 s of decoding in the worst trace.
- **Doesn't work.**
  - Hiding only the neighbours. The centre photo is an `<img>` too, unless it is on the canvas.
  - `screen.orientation.lock()`. It is refused outside of fullscreen.
- **Applied.** `useHideOnRotation`: on a `resize` that flips portrait and landscape, every photo `<img>` in the modal gets `visibility: hidden` for 700 ms. The HDR pixel and the canvases stay. The hook changes the DOM directly, because a React update could land after decoding has started.
- **Result.** 0 decodes and no frame gap in 6 rotations, including the first rotation of a freshly opened photo. Showing the photos again cost no decode in these runs: by then the ratio was back at the value they were last decoded for.
- **Tradeoff.** The photos are not drawn for 0.7 s around a rotation.
- **Not covered.** The dimming that often follows a rotation a few seconds later. That is the brightness problem above. A 180° flip was not tested.

## Large photos freeze the page on zoom

- **Problem.** Chrome keeps at most 128 MiB of decoded images in use, summed over all images, not per image. A photo that does not fit gets no background decode. It is decoded inside the GPU raster task, which stops new frames from reaching the screen: 0.5–0.9 s the first time it is drawn at full size.
- **Which photos.** A gain-map JPEG needs up to 6 bytes per pixel decoded. The 37 MP test photo (4:4:4, full-size gain map) needs 225 MB.
- **When.** Chrome decodes at full size only above a draw scale of 0.5, which is about 2.28× zoom on the Pixel. Below that it uses a half-size decode that fits.
- **It repeats.** In the app the original was decoded three times within 2.3 s. The likely reason is the GPU-side cache, which is limited to 128 MB as well and drops what does not fit. Chrome does not trace that, so it was not observed directly.
- **Doesn't work.**
  - `img.decode()`. It does nothing for an over-budget image.
  - The `<img>` on its own compositor layer, or a hidden warm-up layer. Still froze, or froze longer.
  - Drawing the original in a 2 px box while the fingers are up. It moves the freeze to that moment and does not remove it.
  - Cutting the JPEG into strips. Lossless and possible, but it added new stalls on zoom and showed seams between the strips.
- **Applied.** `HdrImage`, an HDR canvas, replaces the `<img>` of the original for gain-map JPEGs above 16 MP on Android with WebGPU and an HDR display (`shouldUseHdrCanvas`). Freezes of 545–629 ms with `<img>` became gaps of 59–89 ms.
- **Tradeoff.** Everything in the three canvas sections below. That is why the canvas is used for as few photos as possible, and `<img>` stays the renderer everywhere else.

## PQ and HLG photos

- **Problem.** HDR formats with absolute brightness values, such as PQ, are shown by Chrome, but the tone mapping looks bad. This was not measured.
- **Known from the tests.**
  - A canvas cannot use them at all: WebGPU rejects `rec2100-pq`, `rec2100-hlg`, `rec2100-linear` and `rec2020` as colour spaces. An HDR canvas works in values relative to SDR white, not in nits.
  - Copying a PQ PNG into a WebGPU texture loses everything above SDR white.
  - A PQ image does put the display into HDR mode. The HDR pixel relies on that.
- **Applied.** Nothing. `pq` and `hlg` photos are shown with `<img>`.

## A canvas can't follow the display's headroom

- **Problem.** A page cannot read the current HDR/SDR ratio or subscribe to its changes. It cannot read the screen brightness either, so a table of per-phone values would not help. An `<img>` adapts a gain-map photo to the live headroom. A canvas cannot.
- **What exists instead.**
  - `(dynamic-range: high)` only says that the display can do HDR.
  - `globalLinearHDRHeadroom` (Canvas 2D, behind a flag) is a target the page supplies, not a reading.
  - A headroom value on `ScreenDetailed` is a proposal and has not shipped.
- **No single value is right.** The value that matched `<img>` by eye changed on the same phone: 2.25–2.30 stops at usual brightness, 1.95 at minimum. Even at full gain a three-stripe test photo showed two of its stripes alike on the canvas while `<img>` showed three.
- **Applied.** `HdrImage` renders for a fixed 2.3 stops (`TARGET_STOPS`).
- **Tradeoff.** The canvas does not follow the display. Highlights can come out too bright or too dim compared with `<img>`. The target only matters for photos whose own HDR range is above 2.3 stops; below that the photo gets its full gain either way. The brightness at the moment `<img>` is replaced by the canvas was not compared by eye.

## A canvas can't import HDR images

- **Problem.** Every way a page can hand a decoded image to a canvas drops the gain map and gives the SDR picture only: `createImageBitmap`, `drawImage`, WebCodecs `ImageDecoder` and `copyExternalImageToTexture`. A float canvas does not bring back what the copy lost.
- **Applied.** `HdrImage` does the browser's work itself, in a worker:
  - parses the JPEG and cuts out the gain map, which is a second JPEG inside the file;
  - reads the gain-map metadata, ISO 21496-1 first and Adobe's `hdrgm` XMP as the fallback;
  - decodes both pictures as SDR, uploads them as two WebGPU textures and applies the gain in a shader.
- **Tradeoff.** It works for gain-map JPEGs only. Each further format (AVIF, PQ, HLG) would need its own decoding and maths.

## Canvas image quality and cost

- **Softer when zoomed out.** In the prototype the canvas was softer than `<img>` below about 3.46× zoom: 0.58 of the `<img>`'s detail at 1×, 0.83 at 2.3×, equal from 3.46× up. The prototype drew a screen-sized canvas with mipmaps. The app draws the photo once at full resolution and moves it with CSS, and its sharpness was not measured.
- **Slow to appear.** The canvas shows up 1.1–1.9 s after the first pinch. An `<img>` takes 0.35–0.4 s. The preview stays on screen until then.
- **GPU memory.** Zoomed in on the test photo, Chrome's GPU memory was 720–738 MB with the canvas and 1042–1084 MB with `<img>`. So the canvas is not the heavier one here, but several canvases alive at once were not measured.
- **Size limit.** The photo's longer side must fit the GPU's maximum texture size. WebGPU's default is 8192, so the canvas asks for a higher limit and fails if the adapter cannot give it.
- **No fallback.** If drawing fails, the preview stays. The original is never shown with `<img>` for these photos.

## `will-change: transform` on photos

- **Never on a node that gets scaled.** With `will-change: transform` Chrome keeps the layer at the scale it was first drawn at and does not draw it again at the new zoom, so the zoomed photo is blurry. That is why `.center` in `PreviewFrame.module.css` does not have it. On the `<img>` of the 37 MP original it also made the freeze longer: 1086 ms.
- **Needed on the neighbours.** `.left` and `.right` do have it. Without it the first move of a swipe took up to 300 ms on the Pixel, because Chrome prepares the content of the neighbour `<img>` only when it first moves.
