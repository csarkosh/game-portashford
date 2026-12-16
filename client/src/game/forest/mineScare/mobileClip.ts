import type { ClipFrames } from "../../scare/frames.js";
import sheet from "../../../../assets/video/mine.frames.jpg?url";

// Safari can stall on the first seek of an offscreen video. Decode all
// 30 frames together, then copy only the requested tile into one canvas.
// Source clip at 30 fps, ffmpeg -vf "scale=480:270,tile=6x5" -frames:v 1 -q:v 4
export function mobileClip(): ClipFrames {
  const width = 480, height = 270, count = 30;
  const image = new Image();
  const tile = document.createElement("canvas");
  tile.width = width;
  tile.height = height;
  const ctx = tile.getContext("2d");
  let loaded = false, failed = !ctx, disposed = false, previous = -1;
  image.onload = () => {
    loaded = image.naturalWidth === width * 6 && image.naturalHeight === height * 5;
    failed = !loaded;
  };
  image.onerror = () => { failed = true; };
  if (ctx) image.src = sheet;
  return {
    width, height, count,
    get decoded() { return loaded ? count : 0; },
    get failed() { return failed; },
    step() {},
    image(i) {
      if (disposed || !ctx || !loaded || i < 0 || i >= count) return null;
      if (previous !== i) {
        ctx.drawImage(image, i % 6 * width, Math.floor(i / 6) * height, width, height, 0, 0, width, height);
        previous = i;
      }
      return tile;
    },
    dispose() {
      disposed = true;
      loaded = false;
      image.onload = image.onerror = null;
      image.removeAttribute("src");
      tile.width = tile.height = 0;
    },
  };
}
