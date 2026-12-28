---
name: horror-mini-games
description: Use when designing, building, extending or reviewing a Port Ashford horror mini game, a standalone episode such as The Ascent from Darkness, There's Something Down Below or The Red Hunt. Covers "a new episode", "a new mini game", "a playable preview", an encounter, creature, capture scare, sound, voice, music or lighting pass, an episode's title, loading, pause, HUD, controller support, co-op or ending, and its standalone release.
---

# Horror mini games

An episode is **a scene of the Port Ashford walk game, shown through the shared episode shell**. The frame the player sees
(title, loading, pause, settings, HUD, controls, languages, co-op, capture, checkpoint, ending, credits) is already built
and is the same in every episode. A new episode adds a place, one supernatural rule, a creature, sound and a story. It
does not add a page, a renderer, a menu, a HUD or a control scheme.

The Ascent from Darkness (`client/src/ascent/`, 932 lines) and Down Below (`client/src/downbelow/`, 2,053 lines) are
built this way: thin glue around scenes in `client/src/game/`. The Red Hunt (`client/src/wood/`, about 7,700 lines) was not. It
was started as "a separate WebGL preview" on three.js, and its menus, HUD, pause and loading then had to be matched to
the others by hand over about a dozen requests. It still has no languages, no tier probe and no in-game shell analytics.
This skill exists so that does not happen again.

**Every episode uses the engine, always** (the owner's ruling, 2026-12-18). That includes The Red Hunt, which is to be
rebuilt on the engine's shell and renderer. There is no exception to hold up as a precedent and none to ask for.

## Rules that bind, before any code

Violating the letter of these is violating their spirit.

1. **The engine's shell, the engine's renderer. Always.** An episode runs inside `startShell` on Babylon Lite (WebGPU),
   as `ascent/session.ts` and `downbelow/session.ts` do. No second renderer (three.js or any other), no new HTML page
   and no second Vite config, for any episode, at any stage, for any reason. Do not ask the owner for an exception: he
   has ruled that there is none. If a request seems to need one, it is rule 5.
   A new npm dependency is a separate matter: none without the owner's yes to that exact package in this conversation.
   (Installing the repository's existing dependencies in a new worktree is expected. The rule is about adding one.)
2. **The first preview is the shell with a grey-box scene.** The first link the owner gets already runs shared title →
   loading → walk → pause → capture → checkpoint → ending → title, with a placeholder place. All creative work goes into
   that build. There is no throwaway prototype.
3. **Call it, do not copy it.** Every piece in the wiring table is called from where it lives. Do not write markup or CSS
   that imitates a shared screen. If a shared piece lacks something the episode needs, change the shared piece for every
   episode and say so.
   **One layout in every episode** (the owner's ruling, 2026-12-18), so the player is at home in each one: the same
   buttons, in the same places, at the same sizes, on every screen of every episode. An episode's own styles change its
   colours and pictures (the `--episode-*` variables, its films), never where a shared piece stands or how big it is.
   The places are listed in [the shell's wiring](references/shell-wiring.md#one-layout-in-every-episode); one that is
   wrong is fixed in the shared code, for every episode at once.
   **One caption look in every episode** (2026-12-18): every caption of play wears Down Below's framed look, with a
   tone; see [the shell's wiring](references/shell-wiring.md#one-caption-look-in-every-episode).
4. **`client/src/wood/` is not a model, and it is on its way out.** Read The Red Hunt for its ideas (the bell's two
   worlds, the crowds, the dialogue file). Never copy its `main.ts`, `index.html`, `hud.css`, `controls.ts` or
   `vite.wood.config.ts`. Work on The Red Hunt itself follows from what the work touches:
   - If it touches only the rules, the dialogue or their tests (files that import no renderer and no DOM, such as
     `hunt.ts`, `region.ts`, `story.ts`, `lines.ts`, `pair.ts`), do it where they are. They move to the shell as they
     stand.
   - If it draws, sounds, or touches the page, a menu, the HUD or the controls, build it on the engine's shell as part
     of moving the episode there. Nothing new is built on the three.js files.
   - If the owner asks for a fix to the live three.js build by name, make that fix and nothing more.
5. **Blocked means stop and ask.** If the shell cannot do what the premise needs, say what is missing and offer two
   routes: extend the shared piece (in `client/src/mini/` or the engine), or change the premise. Do not route around
   it. A second renderer or a page of the episode's own is never one of the routes.
6. **Every death is shown by the Alan Wake 2 overlay scare. Every killer, every episode.** (The owner's ruling,
   2026-12-19, after a third episode got it wrong: "The death screen from the eye needs to be the Alan Wake 2 jump scare
   style that all 3 mini games follow.") A new way to die gets the same scare as the old ones, built with the
   repository's `scare-scene` skill on the shared player and layers (`client/src/game/scare/`), and it has all of
   these or it is not done:
   - **Photographic media, made for this killer.** A real-looking, close, wet, detailed thing, hard-lit grey on true
     black, as `client/assets/video/coldopen.catch.mp4`, `mine.frames.jpg` and `wood.faces.png` are. Open those three
     before designing one. Never a drawing, an SVG, a canvas painting, a vector shape, a coloured illustration, a
     gameplay mesh pushed at the camera or a shader effect standing in for the figure. If the media does not exist
     yet, getting it made is the first step: ask the owner (it costs money on his account, and he picks the still).
   - **Laid over the live game**, screened, with the game's picture going on under the build-up: never a full-screen
     picture of its own that replaces the game before the finish.
   - **The measured grammar** of `scare-scene` section 2: single frames cutting in, warnings, then a finish of short
     runs and black gaps with hard jumps of crop, scale and exposure, patterned white static behind the dark figure,
     picture breakup, and a cut to black. Nothing eases in.
   - **The shared sound**: the silence before the hit and the capture instruments of `client/src/game/coldOpen/sound/`,
     driven from the same score as the picture.
   - **A calm version** for reduced flashing, and the automatic return to the last checkpoint after it.
   Check it against the other episodes' captures side by side, in stills taken through the scare, before showing it.

| The thought | What is true |
| --- | --- |
| "This killer is different (an eye, a light, a fall), so its death can be its own drawn screen" | Rule 6. The Ascent's eye was first shipped to the owner as drawn vector eyeballs and sent back the same day. The killer changes the media, never the style. |
| "I cannot make photoreal media, so I will draw it in the game's ink style" | The ink style is for the world. A capture is photographic footage over the world. Ask for the media to be made. |
| "A separate preview so the episode runs without loading the town" | Down Below already runs without the town: `downbelow/renderer.ts` builds its scene on `noParts`, and `main.ts` imports the session on demand. Do that. |
| "Only for a quick look. I will move it into the shell later" | The preview becomes the game. The Red Hunt was never moved. |
| "Assembling pause, settings and input by hand is faster than the shell's types" | The two `session.ts` files are 108 and 129 lines. The Red Hunt's hand assembly is 743, and it dropped languages, the tier probe and shell analytics on the way. |
| "I will use the same class names so it looks the same" | Imitated markup drifts the first time the shared screen changes. Every title, pause and loading change then needs a second fix. |
| "This world is too different from the town" | A forest, a mine, a dock and a church are all places in this world (`client/src/game/forest/`, `client/src/sim/forest/`). If it truly is not, rule 5. |
| "Reuse where it fits" | That wording is gone. The engine's shell and renderer are used always; nothing about them is asked for as an exception. |
| "The Red Hunt is on three.js, so this Red Hunt change goes there too" | Only a change to its rules, dialogue or tests does. Anything seen, heard or pressed is built on the shell (rule 4). |
| "The owner will say yes to a small three.js page just this once" | He ruled on 2026-12-18 that every episode uses the engine. Do not ask. |

**Stop and go back to rule 1 if you are about to:** run `npm install` for a library, create a `.html` or `vite.*.config.ts`
file, import `three`, call `createPauseMenu`, `createInputSampler` or `createTouchModel` from episode code, write
`document.getElementById("pause")`, add a `hud.css` or `controls.ts` to an episode folder, or set where a shared piece
stands (`top`, `right`, `bottom`, `left`, `inset`, a width) in an episode's own stylesheet.

## Start here

1. **Read**, in a worktree made from `origin/main` (the root checkout is behind):
   [the shell's wiring](references/shell-wiring.md), then `client/src/ascent/main.ts`, `screens.ts` and `session.ts`,
   `client/src/downbelow/session.ts` and `renderer.ts`, and `client/src/mini/screens.ts`.
2. **Brief the owner before building.** One short message: the theme and emotional arc, the one rule, the threats, the
   ending, and *where it lives in the code* (which existing place or scene it builds on, and what is new). Where there
   is a real creative choice, give two or three options with one recommended. Say when the first link will exist. It
   takes longer than a throwaway page would, and a wish for speed does not change rule 2: offer a smaller grey-box
   instead.
3. **Make the episode folder** from Ascent's glue files and register it; the list is in
   [the shell's wiring](references/shell-wiring.md#registering-an-episode).
4. **Grey-box the route** inside the shell and send the preview link (rule 2). Wrap every string in `tr()` from the
   first line. Until the episode's own films are recorded, pass another episode's title and loading films to
   `screens(...)` and say so. The link is either local, at the episode's base path
   (`http://127.0.0.1:<port>/<slug>/`, built with `PORTASHTON_BASE=/<slug>/`), or a hosting preview channel
   (`npm run deploy:<slug> -- --channel <name>`, the `deploy-production` skill) when he wants it on a phone or with a
   friend.
5. **Then iterate** on the place, the threat, picture, sound and voice against
   [the design direction](references/design.md) and [the audiovisual standard](references/audiovisual-standard.md).
6. **Before calling anything ready**, go down [the done list](references/done-list.md). Each line is something the
   owner has asked for in every episode so far.

For a focused change to an existing episode (a voice line, a shader, one encounter), start at the affected beat. Rules
1, 3 and 4 still apply.

## What to call

| The player sees | Call | Where it lives |
| --- | --- | --- |
| Title, loading film and bars, "Thanks for playing" | `screens(identity, createLobby, words, logo, media, donationsPath, loadCredits, "<slug>")` → `{ title, loading, finale }` | `client/src/mini/screens.ts` |
| Pause, settings, graphics tiers, keys, mouse, touch, a controller in play, mute | `startShell({ identity, game, protocol, side, ... })` | the episode's `session.ts`; `@csarkosh/engine/shell` |
| A controller on the title, settings and pause | `startPadMenu()` in `main.ts`, before the title is shown | `@csarkosh/engine/game/padMenu` |
| Key hints that follow the device in use | `bindKey(el, key)` for a key cap, `shown(english)` for a line that names a key | `@csarkosh/engine/game/inputDevice`, `client/src/mini/padWords.ts` |
| The pause menu in front of everything of play | list a new layer in `PLAY_LAYERS`, a new line of words in `PLAY_WORDS` | `client/src/game/pause.ts` |
| The walk, its HUD, sprint and posture | `EMPTY_GAME`, `walkSide(host)`; `createWalkHud` | `client/src/game.ts`, `client/src/hud.ts` |
| Captions, in the one framed caption look every episode shares | `host.hud.setHeard`, `setHeardThey`; every line named with a tone in the episode's `captions.ts`, registered by `useCaptionTone` | `client/src/hud.ts`, `client/src/game/captionTone.ts`; Ascent's `captions.ts` |
| Languages | `useLanguage`, `setWords(tr)`, `renderLanguageChoice`, `tr()` on every string | `client/src/i18n/` |
| Capture scare | `createScare`, and the repo's `scare-scene` skill | `client/src/game/scare/` |
| Two players by invite link | `lobbyFor`, `connect`, `readyRoom` | `client/src/mini/lobby.ts`, `party.ts`, `readyRoom.ts` |
| The title's Games link, account circle and tokens line | nothing: `screens(...)` adds them; pass the episode's slug, which the account circle is told | `client/src/game/titleCorners.ts`, `client/src/mini/titleLayout.ts` |
| The party box on the title and through loading: bottom right, or under the warning at the left where the screen is narrower than 600px | nothing: `lobbyFor` places it, and no episode style moves it | `client/src/mini/lobby.ts`, `titleLayout.ts` |
| Analytics | `report`, `titleEvents`, `shellEvents`, `membership` | `client/src/mini/events.ts` |
| Audio output setting, and sound mixed for the device chosen | `enableOutput`, `renderAudioSettings`; `createMix`, or `createStage` and `ears` | `client/src/mini/output.ts`, `audioSettings.ts`, `deviceMix.ts` |

The full table (objective pointer, flashing choice, checkpoints, credits, the voiced ending, deploy) is in
[the shell's wiring](references/shell-wiring.md).

## How the owner works

- **Research, then a proposal, then a build.** For a design problem he asks for how well-known horror games solve it, a
  comparison with what the game does, and two or three options. He picks one ("Go with C"), then wants a preview link.
- **He judges in the game.** Picture and sound together, at the changed beat, with the lead-in and what follows. Give
  the normal start link and a direct link or seed for the beat. See [previews and release](references/previews-and-release.md).
- **Voice is iterated by ear.** Give the script in chat and as an editable file, then one short sample in the real mix,
  before recording a batch. Expect several rounds on the voice itself.
- **He ships on his word.** Push and deploy only when he says so; use the repo's `github-push` and `deploy-production`
  skills. A release also means his portfolio's project card and admin page, when he asks.

## References

- [The shell's wiring](references/shell-wiring.md): every shared piece, the episode folder, and where an episode is registered.
- [The done list](references/done-list.md): what every episode has, and the owner's rulings in his words.
- [Design direction](references/design.md): theme, fair dread, the camera, sound and self-talk as play.
- [The audiovisual standard](references/audiovisual-standard.md): the look and sound to match, and the files that make it.
- [Previews and release](references/previews-and-release.md): what evidence to show, and the seams to verify.
