import { parseGainMapJpeg } from "../jpeg/parseGainMapJpeg";
import { drawPhoto } from "./drawPhoto";
import type { HdrWorkerReply, HdrWorkerRequest } from "./protocol";

self.addEventListener(
  "message",
  async ({ data }: MessageEvent<HdrWorkerRequest>) => {
    try {
      const file = new Uint8Array(await data.file.arrayBuffer());
      const photo = parseGainMapJpeg(file);
      reply({ type: "parsed", size: photo.size });

      await drawPhoto(data.canvas, photo);
      reply({ type: "drawn" });
    } catch (error) {
      reply({ type: "failed", message: String(error) });
    }
  },
);

const reply = (message: HdrWorkerReply) =>
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker's postMessage has no target origin.
  self.postMessage(message);
