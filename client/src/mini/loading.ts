import { registerGameWorker } from "@csarkosh/engine/game/gameWorkerLink";
import { loadManifestUrl, readLoadManifest } from "@csarkosh/engine/game/loadManifest";
import { createMuteButton, readMuted, writeMuted } from "@csarkosh/engine/game/muteButton";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import { titleLoopEnv } from "@csarkosh/engine/game/titleLoop";
import { slowConnection } from "@csarkosh/engine/game/titleLoopModel";
import { createFilmTurn } from "../game/filmTurn.js";
import { installChrome } from "../game/chrome.js";
import { createFootage, type FootageUrls } from "../game/opening/footage.js";
import { createOpening, pageResources, startLoadCheck, type LoadCheck } from "../game/opening/opening.js";
import { OPENING_WORDS } from "../game/opening/openingWords.js";
import { tr } from "../i18n/tr.js";

export type TitleFrame = HTMLVideoElement | HTMLImageElement | null;

export function stillLoadingFilm(): boolean {
  const env = titleLoopEnv();
  return env.reducedMotion || slowConnection(env);
}

/** The first title and download appear before the standalone imports the engine shell. */
export function loadingMute() {
  installChrome();
  const storage = pageStorage();
  return createMuteButton(document.body, {
    muted: readMuted(storage),
    showKey: !matchMedia("(pointer: coarse)").matches,
    onChange: muted => { writeMuted(storage, muted); },
  });
}

export function loadingScreens(name: string, failure: string, base = import.meta.env.BASE_URL, worker = true) {
  let resources: ReturnType<typeof pageResources> | undefined;
  let check: LoadCheck | undefined;
  let waitingFilm: ReturnType<typeof createFootage> | null = null;
  function discardFilm() {
    waitingFilm?.stop();
    waitingFilm = null;
  }
  function makeFilm(urls: FootageUrls, stillOnly: boolean, rate = 1) {
    const footage = createFootage(urls, stillOnly);
    for (const video of footage.drift ?? []) video.defaultPlaybackRate = video.playbackRate = rate;
    return footage;
  }
  function prepareFilm(urls: FootageUrls, rate?: number) {
    discardFilm();
    waitingFilm = makeFilm(urls, stillLoadingFilm(), rate);
  }
  function prepare() {
    resources ??= pageResources();
    check ??= startLoadCheck({
      manifestUrl: () => {
        const url = loadManifestUrl(document);
        return url && new URL(url, worker ? location.href : new URL(base, location.href)).href;
      },
      read: readLoadManifest,
      register: () => worker ? registerGameWorker(base) : Promise.resolve(null),
    });
  }

  function open(options: {
    back(): void;
    film?: FootageUrls;
    from?: TitleFrame;
    hold?: () => Promise<void> | null;
    start?: () => void;
    rate?: number;
    graphicsTotal?: number;
  }) {
    prepare();
    const stillOnly = stillLoadingFilm();
    const footage = options.film ? waitingFilm ?? makeFilm(options.film, stillOnly, options.rate) : null;
    waitingFilm = null;
    const turn = createFilmTurn();
    if (footage !== null && !stillOnly) turn.begin();
    const opening = createOpening(document.body, {
      words: {
        name,
        downloadLabel: tr(OPENING_WORDS.downloadLabel),
        waiting: tr(OPENING_WORDS.waiting),
        settling: tr(OPENING_WORDS.settling),
        start: tr(OPENING_WORDS.start),
        tapStart: tr(OPENING_WORDS.tapStart),
        back: tr(OPENING_WORDS.back),
      },
      check: check!,
      resources: resources!,
      footage,
      turn,
      ended: turn.end,
      stillOnly,
      base,
      page: location.href,
      storage: pageStorage(),
      back: options.back,
      onStart: options.start,
      now: () => performance.now(),
      hold: options.hold,
      finger: matchMedia("(pointer: coarse)").matches,
      failure: tr(failure),
      stageBars: true,
      graphicsTotal: options.graphicsTotal,
      liveBackdrop: footage === null,
    });
    opening.play(options.from ?? null);
    return opening;
  }
  return { prepare, prepareFilm, discardFilm, open };
}
