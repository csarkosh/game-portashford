/**
 * The rooms' build worker: the arithmetic of a room's arrays (`insideBuild.ts`), off the page's thread, so that a room is made before its door is clicked. A module worker that Vite bundles from the
 * `new Worker(new URL(...), { type: "module" })` in `insideParts.ts`; made once, the first time a room is made ahead, and ended with the town's rooms.
 */
import { serveBuild, type BuildReply, type BuildRequest } from "./insideBuild.js";

const scope = self as unknown as { onmessage: ((e: MessageEvent<BuildRequest>) => void) | null; postMessage(message: BuildReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  serveBuild(e.data, (reply, transfer) => scope.postMessage(reply, transfer));
};
