# Debugging the preview modal on a phone

How to find out why the preview modal stutters, freezes or loses HDR on Android Chrome. Everything here was used on a Pixel 8 Pro. What the investigations found is in [hdr.md](hdr.md).

There are no helper scripts in the repository. Each run needs a small node script written for the question at hand; the sections below say what such a script must do and where it goes wrong.

## The app's own traces

- **Turn them on** with `?profilePreview=1` in the URL. The flag is read once at page load, so it survives in-app navigation but not a reload without it.
- **What they add.** `previewTrace.ts` writes `preview:*` marks and measures. The Performance panel shows them as a "Preview" group with two tracks:
  - "Motion": `pinch`, `pan`, `swipe`, `swipe-settle`, `zoom-settle`, `inertia`. Each span carries the number of pointer moves and the number of React commits per component.
  - "Images": `image:decode` spans, plus marks for `mounted`, `load`, `decoded`, `selected`, `visible-commit` and `discarded`, with the source size of each.
- **Why they matter.** The same marks land in a Chrome trace (category `blink.user_timing`), so the app's view and Chrome's internals share one timeline.
- **Limit.** They show what the app asked for. They do not show Chrome decoding an image again by itself, which is the cause of most stalls.

## Connecting to the phone

- **The page.** `adb reverse tcp:5173 tcp:5173` lets the phone open `http://localhost:5173`. It must be `localhost`: WebGPU exists only on HTTPS and localhost.
- **DevTools.** `adb forward tcp:PORT localabstract:SOCKET`, then `http://127.0.0.1:PORT/json/version` returns the Chrome version and the WebSocket to talk to.
- **Which socket.** The Chrome that started first owns `chrome_devtools_remote`. Every other running Chrome gets `chrome_devtools_remote_<pid>`. List them with `adb shell "cat /proc/net/unix | grep devtools_remote"` and match the pid with `adb shell ps -A -o PID,NAME`.
- **Check the version** that `/json/version` reports before every run. Stable, Beta and Canary are easy to confuse, and they behave differently.
- **A Chrome in the background is frozen** and does not answer on its socket. Bring it to the front first.
- **The forward dies** when Chrome restarts or adb reconnects. Set it again.
- **`chrome://inspect` cannot save a trace** from the phone when the desktop Chrome is 157–159: the save is dropped without a message. Desktop Chrome 160 or newer shows a Save As dialog. Recording over the DevTools protocol, as below, avoids the problem.

## Recording a Chrome trace

What the recorder must do:

1. Connect to the browser WebSocket from `/json/version`, not to a page. Tracing covers all of Chrome, including the GPU process.
2. Call `Tracing.start` with `transferMode: "ReturnAsStream"`, the categories, and a buffer size.
3. Run the scenario, then call `Tracing.end` and wait for the `Tracing.tracingComplete` event. It carries the stream handle.
4. Read the stream with `IO.read` until `eof`. A chunk can be base64.

Tricky parts:

- **Buffer size.** The default buffer fills in a few seconds with these categories. 200,000 KB was enough for a 30 s scripted run; the recorder for hand traces used 600,000 KB. `tracingComplete` reports `dataLossOccurred`; check it.
- **Mark the scenario.** Emit a `performance.mark` from the page at the start and at each step. Without marks there is no way to tell the phases apart later.
- **The trace covers every tab.** Count only events of the renderer process that emitted your marks. The file also holds the URLs of the open tabs, so look before sharing it.
- **Sizes.** A 30 s run with three categories gave 69 MB. It compressed to 4.7 MB.
- **Recording by hand.** A person needs a start and stop control on the phone. A button injected into the page works (`Runtime.addBinding` plus `Page.addScriptToEvaluateOnNewDocument`), with two catches:
  - an open modal `<dialog>` makes everything outside it untappable, so the button has to be moved inside the dialog;
  - its pointer events must not reach the app, or a tap becomes a gesture.
- **Android state next to the trace.** Chrome's trace does not contain the display's HDR/SDR ratio or the brightness. Sample them with adb during the recording (see below) and write a clock sync: trace timestamps are the phone's monotonic clock in microseconds, and one `logcat` line printed with `-v epoch` and again with `-v monotonic` gives the offset to wall time.

Categories, and the event each one is needed for:

| Event                                     | Category                                      | What it tells                         |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------- |
| `preview:*` and your own marks            | `blink.user_timing`                           | Where the scenario is                 |
| `ImageDecodeTask`                         | `disabled-by-default-devtools.timeline`       | Chrome decoded an image               |
| `GpuImageDecodeCache::DecodeImage`        | `cc`                                          | The same decode, one level down       |
| `Decode LazyPixelRef`, `Decode Image`     | `disabled-by-default-devtools.timeline`       | The codec work inside it              |
| `RasterTask`, `TileManager::PrepareTiles` | `cc`                                          | Tiles drawn again                     |
| `LayerTreeHost::WaitForCommitCompletion`  | `cc`                                          | The main thread was blocked           |
| `GpuImageDecodeCache::CreateImageData`    | `disabled-by-default-cc.debug`                | The compositor found no cached decode |
| `Display::DrawAndSwap`                    | `viz`                                         | The screen was really updated         |
| `DroppedFrame`                            | `disabled-by-default-devtools.timeline.frame` | A frame was missed                    |
| `EventDispatch`                           | `devtools.timeline`                           | An input event reached the page       |
| `LayerTreeHostSize`                       | `cc`                                          | The viewport changed size             |

`cc`, `blink.user_timing` and `disabled-by-default-devtools.timeline` are enough to count decodes. Add `viz` and `devtools.timeline` to see what the user saw.

## What to look for in a trace

- **Decodes without a reason.** `ImageDecodeTask` events while the page changes nothing. With a steady display there are none. A burst of them means Chrome is decoding the same images again.
- **Which format was decoded.** `Decode Image` has `args.imageType` (`avif`, `jpg`, `png` and so on). Read it, do not assume it: the previews are always AVIF, the HDR pixel is PNG, and an original can be any format.
- **A gain-map decode has two parts.** In our traces one `ImageDecodeTask` held a long `Decode LazyPixelRef` (20–40 ms for a 1024×576 preview) and a short one (2 ms) with a `Decode Image` inside. Going by the sizes, the long one is the picture and the short one the gain map. Only the short one had a `Decode Image` event, so counting `Decode Image` undercounts.
- **A decode inside a `RasterTask`.** The image is over Chrome's budget and freezes the screen while it decodes.
- **A blocked page.** Sum `LayerTreeHost::WaitForCommitCompletion` on the main thread. During a decode burst it reaches 600–700 ms out of 4 s.
- **Lost input.** Count `EventDispatch` with `args.data.type === "pointermove"` during a swipe. A swipe that delivers 2 moves is a stalled one.
- **Screen against page.** Gaps between `Display::DrawAndSwap` are what the screen did. Gaps between `requestAnimationFrame` callbacks are what the page saw. They differ when the GPU process stalls, so read both.

Counting traps:

- `ImageDecodeTask`, `GpuImageDecodeCache::DecodeImage` and `Decode Image` are levels of the same work. Never add them together.
- Some `ImageDecodeTask` events last 0.1–0.3 ms. Count by duration, or the 1×1 HDR pixel inflates the number.
- `pixelRefId` in `ImageDecodeTask` is not a stable id of an image. It changes between decodes of the same image.

## Android state over adb

- **Display HDR/SDR ratio.** `adb shell dumpsys display` prints `hdrSdrRatio` several times. Take the first one. The one inside `mOverrideDisplayInfo` was stale in one run: it said 4.93 while the display was in SDR.
- **In the same dump:** `mMaxDesiredHdrRatio` (the highest ratio any layer asks for), `mSdrScreenBrightness` and `mAmbientLux` (the light sensor).
- **What Chrome asks for.** `adb shell dumpsys SurfaceFlinger | grep ChromeChildSurface` prints `desiredHdrSdrRatio` of Chrome's surface. The line starts with the package: `com.android.chrome`, `com.chrome.beta` or `com.chrome.canary`.
- **Android's HDR log.** The same dump has lines like `numHdrLayers(1), size(1008x2244), flags(...), desiredRatio(1.00)` with timestamps. They show which layers held the display in HDR and when, for example during the rotation animation.
- **Sampling.** To follow these values during a recording, run the loop as one shell script on the phone, not as one adb call per sample, and print a timestamp before and after each read.
- **Versions.** `adb shell dumpsys package com.android.chrome | grep versionName`, and `adb shell getprop ro.build.version.release` for Android.

## Triggering things from the Mac

- **Brightness.** `settings put system screen_brightness_mode 0` turns adaptive brightness off, then `settings put system screen_brightness N` (0–255) sets a level. Going between 8 and 140 moved the HDR/SDR ratio between 1.7 and 5.6.
- **Rotation.** `settings put system accelerometer_rotation 0`, then `settings put system user_rotation 1` for landscape and `0` for portrait.
- **Touches.** `Input.dispatchTouchEvent` with `touchStart`, `touchMove`, `touchEnd`. A pinch is two points. Send a move about every 12 ms.
- **Restore the phone.** Read the old values first and put them back at the end, also when the script fails: `screen_brightness_mode`, `screen_brightness`, `accelerometer_rotation`.
- **Scripted is not the same as a hand.** Scripted touches add 50–100 ms at the start of a gesture. A scripted rotation leaves the phone lying still, so the light sensor sees no change, while a real one is often followed by the screen dimming. Confirm a finding with a trace recorded by hand.

## Chrome flags and internal pages

- **`chrome://flags/#enable-experimental-web-platform-features`** changes what is measured: it enables WebGPU work on workers and `globalLinearHDRHeadroom` on a 2D canvas, among others. Users have it off. Write its state next to every result. A page cannot read it.
- **`chrome://version`** has the exact version for a bug report.
- **Tracing on the phone itself.** Tap the version in Settings → About Chrome seven times, then Developer options → Tracing.
- **What a stock build cannot show.** Why a cached decode was thrown away. Chrome does not trace cache evictions, and the GPU command log in `disabled-by-default-gpu.decoder` stops one level above the transfer-cache commands. Only a build with extra logging would answer that; none was made.
- **Not tried here:** command-line switches for extra logging (`chrome://flags/#enable-command-line-on-non-rooted-devices`) and `chrome://gpu`.

## Reading Chromium's source for an exact version

- **A file at a version.** `https://raw.githubusercontent.com/chromium/chromium/<version>/<path>` works with a full version such as `159.0.8154.112`, and with `main`.
- **Is a fix in this build?** Fetch the changed file at that version and search for a line the fix added. This is how the HDR-loss fix was found absent from Stable 159 and present in Beta 161.
- **A commit's message.** `https://github.com/chromium/chromium/commit/<hash>.patch` shows it with the bug number and the review link.
- **The issue tracker** needs a sign-in, so an agent cannot read `issues.chromium.org`.
- **Files that mattered:**
  - `cc/tiles/gpu_image_decode_cache.cc`: the decode cache, its budget and the check that rejects a cached image.
  - `cc/tiles/tile_manager.cc`: scheduling of decode and raster tasks.
  - `ui/android/display_android_manager.cc`: how the HDR/SDR ratio becomes the output colour space.
  - `ui/android/java/src/org/chromium/ui/display/PhysicalDisplayAndroid.java`: the listener for ratio changes.
  - `gpu/command_buffer/service/service_transfer_cache.cc`: the GPU-side cache and its limit.

## Pitfalls

- **The display was not in HDR.** With a ratio of 1 nothing about HDR is being tested, and a clean result means nothing. Check the ratio before and during every run.
- **A warm cache hides the problem.** A photo that was already decoded behaves better than a fresh one. Run the variant you hope is better first, on a photo opened for the first time.
- **The tab must be visible** and Chrome in front. A hidden tab does not paint.
- **Screenshots are SDR.** They cannot show whether HDR is right. A changed pixel in a screenshot only proves that something changed.
- **One run is not a result.** The stalls vary a lot between runs: the same rotation gave 8 decodes once and 44 another time.
- **Leftover state between scripts.** A global left on `window` by an earlier script made a later one skip its timer. Reset what you install.
- **Never touch other tabs.** Find the app tab by its `localhost:5173` URL and attach only to it.
