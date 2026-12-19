import { partyTab } from "./partyTab.js";
import { arrival, carousel } from "./carousel.js";
import { createRoster } from "@csarkosh/engine/game/roster";
import { attemptPending, type RosterAttempt, type RosterView } from "@csarkosh/engine/game/rosterModel";
import { loadName, saveName } from "@csarkosh/engine/game/playerName";
import { WAITING_FOR_HOST } from "../game/words.js";
import { MINE_WORDS as W } from "../game/forest/mineInside/words.js";

import { onLanguageChange, tr } from "../i18n/tr.js";
import { membership, report } from "./events.js";
import type { connect, Peer, LobbyEvents } from "./party.js";
import { invitationOf } from "./readyRoom.js";
import { LOADING_CLASS } from "../game/chrome.js";
import { installTitleLayout } from "./titleLayout.js";


const touch = () => matchMedia("(pointer: coarse)").matches;
type Connection = ReturnType<typeof connect>;

function names(self: string, other: string, host: boolean): RosterView["rows"] {
  const mine = { id: "self", name: self, isHost: host, isSelf: true, rttMs: null };
  const peer = { id: "other", name: other, isHost: !host, isSelf: false, rttMs: null };
  return !other ? [mine] : host ? [mine,peer] : [peer,mine];
}

// The engine mounts on body so the roster can survive route changes. Give
// this instance a local home and leave the shell's own roster untouched.
function board(handlers: Parameters<typeof createRoster>[0]) {
  const roster = createRoster(handlers);
  const root = document.body.lastElementChild as HTMLElement;
  root.classList.add("db-roster");
  function paint(view: RosterView, hideAction = false) {
    roster.setView(view);
    if (hideAction) root.querySelector(".create")?.remove();
    const mark = root.querySelector(".mark");
    if (mark) mark.textContent = tr(W.host);
    const edit = root.querySelector<HTMLElement>("li.editable");
    if (edit && !edit.querySelector("input")) {
      edit.tabIndex = 0;
      edit.setAttribute("role","button");
      edit.setAttribute("aria-label", edit.textContent + " · " + edit.title);
      edit.onkeydown = e => {
        if (e.target === edit && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          edit.click();
        }
      };
    }
  }
  return { ...roster, root, paint };
}

function action(label: string, run: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.label = label;
  b.textContent = tr(label);
  b.onclick = run;
  return b;
}

// A run owns the invitation across the title, loading screen and pause menu.
// Networking remains lazy until someone creates or opens a link.
export type Lobby<P extends Peer> = {
  layout: number;
  pair?: P;
  update(playing: boolean): void;
  dispose(): void;
};

export function lobbyFor<P extends Peer>(player: { key: string; prefix: string }, load: () => Promise<{
  connect: (key: string, self: string, ui: LobbyEvents<P>, layout: number) => Connection;
}>, messages = { paired: String(W.paired), together: String(W.together) }, layout?:()=>number) {
  return function createLobby(title?: {
    root: HTMLElement; start: HTMLButtonElement; invitation: string; play(run: Lobby<P>): void;
  }): Lobby<P> {
    const incoming = title && !title.invitation ? arrival() : undefined;
    const live = title && !title.invitation ? partyTab().connection : undefined;
    const fixed = player.key === "downbelow.playerName" && (import.meta.env.DEV || import.meta.env.VITE_MINE_CASE === "1") && new URLSearchParams(location.search).get("mineLayout");
    let launched = !title, playing = !title;
    const run: Lobby<P> = {
      layout: fixed && /^\d{1,10}$/.test(fixed) ? Number(fixed) >>> 0 : layout?.() ?? crypto.getRandomValues(new Uint32Array(1))[0]!,
      update(next) {
        if (disposed) return;
        if (run.pair?.closed) {
          delete run.pair;
          membership();
          reset();
          paint();
        }
        // The engine can engage touch controls while the Start overlay
        // is still visible. Keep party actions available until dismissal.
        const loading = document.body.classList.contains(LOADING_CLASS);
        if (next && loading) next = false;
        // Every loading screen shows the title's box in the title's corner, a game started without
        // the title (a direct link) included, whose page has not installed the title's styles.
        if (loading && !box.classList.contains("db-framed")) {
          installTitleLayout();
          box.classList.add("db-framed");
        }
        if (playing === next) return;
        playing = next;
        // The title's look and place hold through loading, until play begins.
        if (next) box.classList.remove("db-framed");
        paint();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        unwatch();
        switcher?.dispose();
        size?.disconnect();
        loadingCue?.disconnect();
        document.documentElement.style.removeProperty("--party-height");
        if (launched && link) {
          run.pair?.close();
          link.detach();
          link = undefined;
        }
        reset();
        roster.dispose();
        box.remove();
      },
    };
    const box = document.createElement("section");
    box.className = title ? "db-lobby db-framed" : "db-lobby";
    const status = document.createElement("p"), error = document.createElement("p");
    status.setAttribute("role","status");
    error.setAttribute("role","alert");
    error.className = "db-error";
    let errorKey = "";
    function showError(key: string) {
      errorKey = key;
      error.textContent = tr(key);
    }
    const detail = document.createElement("div");
    detail.className = "db-detail";
    let self = live?.self || incoming?.name || loadName(player), other = "", target = "", share = "";
    let active = false, generation = 0, disposed = false;
    let link: Connection | undefined, timer: number | undefined;
    let attempt: RosterAttempt | null = null;
    // The box's height, for what must clear it: the title's buttons (`--roster-height` on the title)
    // and, on a narrow loading screen, the progress lines (`--party-height` on the page).
    const size = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      const height = box.getBoundingClientRect().height + "px";
      title?.root.style.setProperty("--roster-height", height);
      document.documentElement.style.setProperty("--party-height", height);
    }) : undefined;
    const switcher = title && carousel(title.root, incoming?.direction, dir => {
      if (other) link?.move(dir);
      else if (!active || (share && link)) switcher?.slide(dir,self);
    });
    const roster = board({
      onInvite: () => begin(""),
      onRetry: () => begin(target),
      onRename(name) {
        self = saveName(player, name);
        link?.rename(self);
        paint();
      },
      onInviteCopied: () => report("invite_copied"),
    });
    box.append(roster.root,detail,error,status);
    (title?.root ?? document.body).append(box);
    size?.observe(box);
    // A game started without the title (a direct link) is loading before its session asks for the box: the loading
    // screen's class going on is the cue to show it as the title would.
    const loadingCue = typeof MutationObserver !== "undefined" ? new MutationObserver(() => {
      if (document.body.classList.contains(LOADING_CLASS)) run.update(false);
    }) : undefined;
    loadingCue?.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    if (document.body.classList.contains(LOADING_CLASS)) run.update(false);
    if (title) title.start.onclick = () => {
      if (launched || switcher?.moving || (active && (target || !link))) return;
      link?.start();
      // A slower partner may still be mounting the new game. Wait for the
      // ordered Start exchange instead of starting the host in solo mode.
      if (!launched && !other) launch();
    };

    function launch() {
      if (!title || launched) return;
      launched = true;
      playing = false;
      switcher?.dispose();
      document.body.append(box);
      paint();
      title.play(run);
      title = undefined;
    }

    function paint() {
      const hud = launched && playing;
      box.hidden = hud && !run.pair;
      box.classList.toggle("db-hud",hud);
      box.classList.toggle("paired",!!run.pair);
      const pending = attempt && attemptPending(attempt);
      const rows = names(self,other,active && !target && !!(share || other));
      roster.paint({
        rows, count: { members: rows.length, max: 2 },
        invite: pending ? { pending } : share && !other ? { url: share } : { action:"create", busy: active },
        editable: !run.pair, interactive: !hud, presence: hud ? "subdued" : "full", share: touch() && !target, joining: false,
      }, !!other);
      const stage = roster.root.querySelector(".stage");
      if (stage) stage.textContent = tr(target ? "Joining…" : W.connecting);
      const field = roster.root.querySelector<HTMLInputElement>(".invite input");
      if (field) field.setAttribute("aria-label", tr(W.copy));
      if (title) title.start.hidden = !!(active && target);
      status.textContent = run.pair || !active ? "" : other ? (target ? tr(WAITING_FOR_HOST) : tr(messages.paired))
        : share ? "" : tr(W.connecting);
    }
    function reset() {
      generation++;
      clearInterval(timer);
      link?.dispose();
      link = undefined;
      active = false;
      attempt = null;
      other = share = "";
      detail.replaceChildren();
      showError("");
    }
    function cancel() {
      if (run.pair) {
        run.pair.close();
        delete run.pair;
        membership();
      }
      reset();
      paint();
      title?.start.focus();
    }
    function begin(key: string, existing?: Connection) {
      reset();
      const epoch = generation;
      target = existing && !existing.host ? existing.invitation : key;
      if (existing) {
        other = existing.other;
        share = existing.share;
      }
      active = true;
      const since = performance.now();
      attempt = existing ? null : { kind: key ? "join" : "invite", elapsedMs: 0, connectedAtMs: null };
      const leave = action(W.leaveParty,cancel);
      detail.append(leave);
      paint();
      if (!existing) timer = window.setInterval(() => {
        if (!attempt) return;
        const before = attemptPending(attempt);
        attempt.elapsedMs = performance.now()-since;
        const after = attemptPending(attempt);
        if (before?.label !== after?.label || before?.overrun !== after?.overrun) paint();
        else if (after) roster.setPendingProgress(after.progress);
      },100);
      const failed = () => {
        if (epoch !== generation || switcher?.moving) return;
        if (run.pair) {
          run.pair.close();
          delete run.pair;
          membership();
        }
        reset();
        paint();
        showError(W.failedJoin);
        detail.append(action("Retry", () => begin(target)));
      };
      void load().then(({ connect }) => {
        if (epoch !== generation) return;
        if (existing && partyTab().connection !== existing) return failed();
        link = connect(key,self,{
          navigate(dir, destination) {
            if (epoch === generation && !launched) switcher?.slide(dir, self, destination, destination ? key : undefined);
          },
          opened() { if (attempt && epoch === generation) attempt.connectedAtMs = performance.now()-since; },
          prepared(text) {
            if (epoch !== generation) return;
            clearInterval(timer);
            attempt = null;
            share = text;
            const note = document.createElement("p");
            note.textContent = tr(messages.together);
            detail.prepend(note);
            paint();
          },
          member(name) {
            if (epoch !== generation) return;
            clearInterval(timer);
            attempt = null;
            other = name;
            share = "";
            showError("");
            detail.replaceChildren(leave);
            paint();
          },
          failed,
          play(pair) {
            if (epoch !== generation) { pair.close(); return; }
            run.pair = pair;
            run.layout = pair.layout;
            detail.replaceChildren(leave);
            if (launched) {
              membership(pair);
              paint();
            } else launch();
          },
        },run.layout);
        paint();
        if (launched && !key) link.start();
      }).catch(failed);
    }
    const unwatch = onLanguageChange(() => {
      paint();
      showError(errorKey);
      const note = detail.querySelector("p");
      if (note) note.textContent = tr(messages.together);
      detail.querySelectorAll("button").forEach(button => {
        if (button.dataset.label) button.textContent = tr(button.dataset.label);
      });
    });
    paint();
    if (live) begin("", live);
    else if (title?.invitation) {
      const key = invitationOf(title.invitation);
      if (key) begin(key);
      else showError(W.invalid);
    }
    return run;
  };
}
