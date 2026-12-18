import type { Direction } from "./carousel.js";
import type { openConnection } from "./party.js";

// The original document owns the sockets. Only a same-origin game frame
// created here can take over the controls for this tab's live connection.
type Tab = {
  open?: typeof openConnection;
  connection?: ReturnType<typeof openConnection>;
  incoming?: { direction: Direction; name: string };
  show?(path: string, direction: Direction, name: string): void;
};
type PartyWindow = Window & { ashfordTab?: Tab };

export function partyTab(): Tab {
  const owner = (window.frameElement?.hasAttribute("data-ashford-game") ? window.parent : window) as PartyWindow;
  return owner.ashfordTab ??= {};
}

export function showGame(path: string, direction: Direction, name: string) {
  const tab = partyTab();
  // Retain a top-level closure so subsequent switches replace the frame,
  // never stack frames or keep a previous game's document alive.
  tab.show ??= (url, dir, player) => {
    const frame = document.createElement("iframe");
    frame.dataset.ashfordGame = "";
    frame.title = "Port Ashford";
    frame.allow = "autoplay; fullscreen; gamepad";
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:#060d10";
    tab.incoming = { direction: dir, name: player };
    history.replaceState(null, "", url);
    frame.src = url;
    document.querySelectorAll("audio,video").forEach(el => (el as HTMLMediaElement).pause());
    document.body.replaceChildren(frame);
    frame.focus();
  };
  tab.show(path, direction, name);
}

export function takeEntry() {
  const tab = partyTab();
  const incoming = tab.incoming;
  delete tab.incoming;
  if (incoming && window.frameElement) {
    window.parent.document.title = document.title;
    window.frameElement.setAttribute("title", document.title);
  }
  return incoming;
}
