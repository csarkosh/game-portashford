/**
 * The rooms' build worker: the arithmetic of a room's arrays (`insideBuild.ts`), off the page's thread, so that a room is made before its door is clicked. A module worker that Vite bundles from the
 * `new Worker(new URL(...), { type: "module" })` in `insideParts.ts`; made once, soon after the town's rooms are (a `hello` it answers `ready` to once its modules are loaded), and ended with the town's rooms.
 */
import { serveMessage, type BuildMessage, type BuildReply } from "./insideBuild.js";

const scope = self as unknown as { onmessage: ((e: MessageEvent<BuildMessage>) => void) | null; postMessage(message: BuildReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  serveMessage(e.data, (reply, transfer) => scope.postMessage(reply, transfer));
};
