# The shell's wiring

Every path is from the repository's root. Read the file before calling it: names move, and the code is the authority. If
a path here is gone, find where it went and correct this file in the same change.

## How an episode is put together

```
client/src/<slug>/main.ts      the page: language, settings extras, title, and import("./session.js") on New Game
client/src/<slug>/screens.ts   identity, logo, title and loading films  →  screens(...) from client/src/mini/screens.ts
client/src/<slug>/session.ts   launch(): the scene's game handed to the engine's startShell
client/src/game/<scene>/       the scene itself: the place, the rule, the creature, sound, captions, checkpoints
```

- **`main.ts`** in Ascent and Down Below are near copies (about 70 lines). It keeps the simulation, WebGPU, audio and
  the world's workers off the title page by importing `session.js` only when the player starts.
- **`session.ts`** makes a `game` from `EMPTY_GAME` (`client/src/game.ts`), wraps its `side`, `renderer` and `audio`,
  and calls `startShell`. From that one call the episode gets the pause menu, settings, the graphics tier probe,
  keyboard, mouse and touch input, mute, audio unlock, routing and the walk HUD.
  - Ascent wraps a whole scene game: `coldOpenGame(...)` from `client/src/game/coldOpen/coldGame.ts`.
  - Down Below builds on the walk game directly: `walkSide(host, true)` inside `createCapeSide(...)`, and a renderer
    made with `createLiteRenderer(canvas, level, null, options, underground(...))`. `underground`
    (`client/src/downbelow/renderer.ts`) is a scene with no terrain, forest, vehicles or town, built on `noParts`. Use
    this shape for a new place that should not load the town.
- **The scene** runs its rules from the side's `report(state, self, sprinting)`, once a tick, and draws through the
  renderer's parts. Down Below's is `client/src/game/forest/mineInside/` (stealth, race, captions, thoughts, geometry)
  and `mineScare/` (the figure, the capture, acoustics, score). Ascent's is `client/src/game/coldOpen/`.
- **Where it is in the world.** The simulation owns the seed. Down Below plays a fixed world with a known mine
  (`navigateToGame("qabtrmqem")`) and rolls a new layout each attempt. Ascent picks its route from the lobby's layout
  (`visit(run.layout)`, `client/src/ascent/night.ts`).
- **Which shape to start from.** There are two, and the choice goes in the brief to the owner:
  - *An enclosed place* (a mine, a building, a flooded interior): Down Below's shape. A fixed world, a scene of its own
    on `noParts` with no terrain, forest or town, and a layout rolled per attempt. This is the cheaper one, and nothing
    of `client/src/sim/` changes.
  - *A place out in the world* (a street, a dock, open forest): Ascent's shape. The engine draws the world at a chosen
    seed and start, and the scene adds its parts, light and rules over it. If the place must exist in the world's own
    plan (as cabins, towers and mines do), it belongs in `client/src/sim/forest/` and `client/src/game/forest/` and is
    held to the simulation's rules in `AGENTS.md`. That is the expensive one; say so before choosing it.

## Every shared piece

| The player sees | Call this | Where | Worked example |
| --- | --- | --- | --- |
| Title screen: series line, logo, film, New Game, flashing warning, donation link, Settings, Credits, the Games link and account circle | `screens(identity, createLobby, words, logo, media, donationsPath, loadCredits, "<slug>", victory?)` → `title(...)` | `client/src/mini/screens.ts` over `titleLayout.ts`, `credits.ts`, `client/src/game/titleCorners.ts` | `client/src/ascent/screens.ts` |
| Loading film with the three progress bars, and the hand-off into play | the same call → `loading(...)`; the session returns `screen.opening` from `openingFor()` | `client/src/mini/loading.ts` | `ascent/session.ts` |
| The episode's colours and title lettering | Set `--menu-paper`, `--menu-accent`, `--menu-night`, `--episode-ink`, `--episode-action`, `--episode-action-hover`, `--episode-action-press`, `--episode-button-text`, `--episode-secondary` on `html.<slug>` | the episode's own `screens.css` | `client/src/ascent/screens.css` |
| Pause menu, settings panel, graphics tiers, mute | `startShell(...)`; extras through `setSettingsExtra` in `main.ts`; `layoutPauseSettings` for the pause layout | `@csarkosh/engine/shell`, `client/src/game/pause.ts` | `client/src/downbelow/main.ts` |
| Language choice, live | `await useLanguage(startLanguage())`, `setWords(tr)`, `renderLanguageChoice(panel, back, place, undefined, { live: true })`, `onLanguageChange(translateShell)`; every string shown goes through `tr()` | `client/src/i18n/` (read its `README.md`), `client/src/mini/translateShell.ts` | both `main.ts` and `session.ts` |
| Walking, looking, sprint, crouch and prone on keys, mouse and touch | Comes with the walk game: `EMPTY_GAME`, `walkSide(host)`. Posture is `WalkControls` | `client/src/game.ts`, `client/src/game/coldOpen/walkControls.ts`, `client/src/hudIcons.ts` | Down Below's `SNEAK` in `game/forest/mineInside/stealth.ts` |
| HUD: status line, pause button, posture and sprint buttons, touch stick | `createWalkHud`, `createStatusLine` | `client/src/hud.ts` | passed as `statusLine` in both sessions |
| Captions for speech, self-talk and sounds, in the one caption look | `host.hud.setHeard(...)`, `setHeardThey(...)` for a second voice; the episode's lines named once with `useCaptionTone(tone)` in `session.ts` | `client/src/hud.ts`, `client/src/game/captionTone.ts` | `ascent/captions.ts` and `session.ts`; `game/forest/mineInside/captions.ts` (`mineTone`). See [one caption look](#one-caption-look-in-every-episode) |
| Objective pointer, HUD objective, first-minute teaching | `createGuide(touch)` then `step(...)` and `project(...)` each frame | `client/src/downbelow/guide.ts`, `guideSettings.ts`, `guide.css` | `downbelow/session.ts`. A second episode that needs it moves it to `client/src/mini/` in the same change (rule 3), keeping `client/test/forest/mineGuide.test.ts` passing |
| Reduced flashing | `flashChoice` | `client/src/game/flashing.ts` | `game/coldOpen/coldGame.ts` |
| Capture scare over the live picture | `createScare` and a score; read the `scare-scene` skill first | `client/src/game/scare/` | `game/coldOpen/coldScare.ts` (`makeColdScare`), `game/forest/mineScare/` |
| Death returns to the last checkpoint with no screen | The scene resets its own state and keeps earned progress | scene code | `game/coldOpen/walkHome.ts` (`checkpoint`), `game/forest/mineInside/race.ts` |
| Two players by invite link: lobby, names, ready room, party kept from play back to the title | `lobbyFor<Pair>({ key, prefix }, () => import("./party.js"), words, layout)`; `connect(Pair, "<slug>/<n>", signalingUrl, ...)` | `client/src/mini/lobby.ts`, `party.ts`, `readyRoom.ts`, `partyTab.ts` | `client/src/ascent/lobby.ts`, `party.ts`; the episode writes only its `pair.ts` and `partner.ts`. The party box is one element with one look on the title and through loading (`db-framed`, `titleLayout.ts`); an episode's colour tokens must reach it on the body, so set them on `html.<slug>` |
| Analytics | `report(name, fields)`, `titleEvents(landing)`, `shellEvents(page.telemetry)`, `membership(pair)`; a progress trace for checkpoints, deaths and the win | `client/src/mini/events.ts` | `client/src/ascent/journey.ts`, `client/src/downbelow/trace.ts` |
| Credits: the owner first, then only the works this episode ships | export `creditsEntries()` from the episode's `credits.ts`; it is rendered by `renderEpisodeCredits` | `client/src/mini/credits.ts`, `client/src/game/credits.ts` | `client/src/ascent/credits.ts` |
| Sound on phones, and mute across the whole mix | wrap the game's bus in `gameAudio(...)`; `claimTouch` on the canvas | `client/src/mini/mobile.ts` | both sessions |
| Audio output setting (headphones, computer speakers, surround) and the mix for each | `enableOutput()` and `renderAudioSettings(panel, back)` in `main.ts`; then the scene's sound through `createMix`, or `createStage` with `follow` and `ears` | `client/src/mini/output.ts`, `audioSettings.ts`, `audition.ts`, `deviceMix.ts` | `ascent/main.ts`; see [the mix by output device](#the-mix-by-output-device) |
| Ending: voiced exchange, score, "Thanks for playing", back to the title | `finale(done)` from `screens(...)` for the card; Down Below's `Victory` for a voiced, scored ending | `client/src/mini/screens.ts`, `client/src/downbelow/victory.ts` | `ascent/session.ts` (`escaped`), `downbelow/session.ts` |
| A controller: play, and the title, settings and pause menus | play comes with `startShell`; `startPadMenu()` in `main.ts` for the menus | `@csarkosh/engine/game/gamepad`, `padMenu` | `client/src/ascent/main.ts` |
| Key caps and hint lines that name the controller's buttons while one is in use | `bindKey(el, key)`; `shown(english)` | `@csarkosh/engine/game/inputDevice`, `client/src/mini/padWords.ts` | `client/src/hud.ts`, `client/src/downbelow/guide.ts` |
| The pause menu in front of everything of play | `PLAY_LAYERS`, `PLAY_WORDS` | `client/src/game/pause.ts` | the mine's thought line; Ascent's `play-layer` in `game/coldOpen/walkView.ts` |
| Push and deploy | the repo's `github-push` and `deploy-production` skills | `.agents/skills/` | |

## The mix by output device

Every episode has it, from the first preview that makes a sound. The player picks the device in Settings (Headphones,
Computer speakers, Surround / soundbar); the choice is one for every episode on the site and Headphones is the default.

- **There is no "Auto", and none is to be added.** A page cannot learn what is plugged in: browsers give no output names
  or ids without microphone permission, and an episode never asks for the microphone. The first version tried, and every
  player silently got one neutral mix.
- **The page** calls `enableOutput()` once and `renderAudioSettings(panel, back)` inside `setSettingsExtra`, before
  `layoutPauseSettings`. The control, its Test audio button and its styles are shared; an episode adds no markup for it.
- **A new scene sorts its sounds onto the mix's buses**, as Down Below does (`createMix(ctx, bus, true)` in
  `game/forest/mineScare/mineScare.ts`): `voice` for speech, `score` for music, `hit` for impacts, `room` for the late
  field, and `spatial(source, x, z, ...)` for anything with a place in the world. The mix then does the rest by device:
  tone and dynamics, binaural placement on headphones, and on a 5.1 device the centre for speech, the rear pair and the LFE.
- **A scene that already has a graph of its own** (Ascent's cold open, The Red Hunt) plays its master through
  `createStage(ctx, master)`, holds its room return and its impact level to the profile with `stage.follow(gain, "room" |
  "impact")`, and gives each sound it places a binaural path with `ears(ctx, monoFeed, to)`, aimed whenever its pan is set.
  Dispose the stage with the scene.
- A scene shared with the detective game makes none of this unless `standaloneAudio` is set (`game/coldOpen/coldSound.ts`).
- The profiles' numbers (`profiles`) are shared. Do not retune them for one episode: a change is for every episode, and
  is the owner's to hear.

## The controller

Every episode is played from start to end with a controller alone, from the first preview. The owner plays on a
television with a PS5 controller and nothing else in reach.

- **Play comes with the shell.** `startShell` reads the first controller the browser reports and joins it to the keys
  and the touch layer. An episode writes no controller code and calls nothing of `navigator.getGamepads`.

  | Control | Button (PlayStation / Xbox) |
  | --- | --- |
  | Move, look | left stick, right stick |
  | Sprint | L3 / LS, pressed once; it ends when the stick rests |
  | Jump | ✕ / A |
  | Crouch (tap), prone (hold) | ○ / B |
  | Torch | △ / Y |
  | The scene's interaction (`game.actions.interact`) | R2 or □ / RT or X |
  | Pause | Options / Menu |
  | Full screen | Create / View |

- **The menus need one call.** An episode shows its title before the shell starts, so `main.ts` calls `startPadMenu()`
  itself, before the title. The D-pad or the left stick then moves between the page's controls, ✕ presses, ○ and
  Options go back, and ✕ on a dropdown opens a list that up and down walk and ✕ chooses. This works on any shared
  screen because it reads the page's own buttons, selects and sliders: a control built from a `div` with a click
  handler is not reached. Use the shared screens' controls and it needs nothing more.
- **A scene reads keys the controller sends.** The scene's own keys reach it as key events on `window` whichever device
  pressed them: Space, C, F and Shift. A scene that wants another key has no button for it. Ask before adding one,
  and never read a key only while the pointer is locked: a controller locks no pointer.
- **Sound starts from a controller's press.** The shell's bus opens on a controller's first press as it does on a
  click, and asks again while the browser holds it suspended. A scene plays through that bus (`host.sound`) and never
  opens an `AudioContext` of its own that waits for a mouse or a key.
- **Hints name the device in use.** That is the last one pressed: a controller's button or stick switches every hint
  to its buttons, and a real key or mouse button switches them back. PlayStation shapes or Xbox letters are chosen
  from the controller's name.
  - A key cap is filled with `bindKey(el, "C")`, never `el.textContent = "C"`. A key with no button (M, G) hides
    its cap while a controller is in use.
  - A line that names a key or the mouse is shown with `shown("Tap C to crouch")`, never bare `tr(...)`. A line
    whose wording changes for a controller ("Click to …", "Move the mouse to look", "WASD · Move") gets its
    controller wording in `client/src/mini/padWords.ts`, and a line that only names a key is listed in its `NAMED`.
  - The HUD repaints on `onInputDevice`; a line painted once (a lesson, a prompt) is painted again from it.
- **Check it with the diagnostics panel**: `?paddebug=1` on any episode shows the controller the page sees, whether
  play has the controls, whether the browser took the press as leave to start sound, and the device's channel count.

## One layout in every episode

Every episode puts the same pieces in the same places, so a player who has played one knows where everything is in the
next (the owner's ruling, 2026-12-18: "All my mini horror games should have common layouts, buttons, etc so it's
familiar to the player").

| Piece | Where, in every episode |
| --- | --- |
| The party box (invite, names) | The bottom right corner, on the title, the loading screen and its "Click to start", with one look on all three (16rem wide at most, a third of the height at most; on a title narrower than 600px and 730px tall or more, never held under 17.25rem, so that an invite link and Leave party show). On a screen narrower than 600px it stands at the left under the warning, with the warning's width and left line; once it has grown, the warning scrolls in the panel above it rather than the box shrinking. In play it becomes the shell's roster. |
| The Games link | The top left of the title. |
| The account circle | The top right of the title. It is drawn by the account script, which nothing waits for. |
| "Buy me tokens" | A small line at the bottom middle of the title. On a screen narrower than 720px the warning and the party box stand above it. |
| Back, on the loading screen | The top left. |
| The mute button | The top left: under the Games link on the title, at the top in Settings, Credits and play, and under Back while the loading screen is up. |
| The loading screen's progress lines | The bottom left. On a screen narrower than 720px they stand above the party box, by its height (`--party-height`, written by `lobby.ts`). |
| "Click to start" | The middle of the screen. |
| Sprint and posture | The bottom left on a desktop; on touch, the posture control just above the movement stick. |

- Where a piece stands is set once, in the shared code (`client/src/mini/titleLayout.ts`, `screens.css`,
  `client/src/game/landing.ts`, `client/src/game/titleCorners.ts`, the engine). An episode's stylesheet (`ascent/screens.css`,
  `wood/wood.css`) sets colours and pictures only.
- A rule keyed on a state of the screen (`body.opening-up` while loading, `.db-hud` in play) changes a piece's look,
  never its place. The party box sat at the top right through every episode's loading because one such rule moved it;
  `client/test/mini/partyCorner.test.ts` now fails on any rule that does.
- There is one way from one game to another: the games page (`/` on the same host). A title has no arrows or swipe to
  another episode, and a party ends when either player leaves for that page: they invite each other again in the next
  game. An invitation opened on another episode's title is sent on to its own episode (`client/src/mini/party.ts`).
- Coming back to the title (Back on the loading screen, Exit on the pause menu) is a fade, never a cut: the title
  fades up over the loading screen, which is ended once it is up, and Exit first takes play down to black
  (`client/src/mini/handBack.ts`; the episode passes `title(..., back)` the function that ends what was under it).
- Check it by measuring: a piece's rectangle on the title, the loading screen and "Click to start" is the same in each
  episode, and the same across episodes, on a desktop and on a phone in portrait.

## One caption look in every episode

Every caption of play (speech, self-talk, a creature's voice, a sound) wears Down Below's framed, gamified look, in every
episode (the owner's ruling, 2026-12-18: the closed captions of The Red Hunt and The Ascent were made to match There's
Something Down Below's, and every new episode shares it).

- The look is `.mine-line` on the shared walk HUD's caption lines (`client/src/hud.ts`): a dark band fading out at both
  ends, a pair of short ink bars each side, italic, at the foot of the view (`.walk-hud.mine-sound .heards`). A tone
  changes its ink: `plain` (grey-blue), `dread` (copper, a breath of colour on entry) and `danger` (red, heavier, a
  short tear on entry; neither moves under reduced flashing or reduced motion). Do not restyle it in an episode's stylesheet: change it in
  `hud.ts` for every episode.
- The HUD gives a line the look when its tone is known, read from the English key before translation, so every
  language matches. Down Below's lines are known in `game/captionTone.ts`. A new episode writes a `captions.ts` that
  names each of its spoken and sounded lines with a tone (Ascent's: her lines and thoughts `plain`, her fear and the
  creature's taunts `dread`, screams and the creature's last word `danger`), and calls
  `useCaptionTone(<slug>CaptionTone)` in `session.ts` before `startShell`. A line not named keeps the town's plain box,
  so a caption that is missing from the table shows at once in a preview.
- Name only captions there. Objectives, prompts and hints keep their own look, unless the episode means them as Down
  Below's case notes and prompts are.
- A second voice at once (a creature over her) goes on `setHeardThey`, which takes its own tone, over the first.
- The Red Hunt, still on three.js until it is moved to the shell, carries a copy of these rules in `wood/hud.css`
  (`#thought` is `heard mine-line`). Once it runs on the shell, the copy goes and its lines go in a `captions.ts`.
- `client/test/game/hud.test.ts` checks an episode's lines and both voices take the look and its prompts do not.

## The pause menu is in front

Nothing of play is ever in front of the pause menu, in any game (the owner's ruling, 2026-12-18).

- The engine stacks the pause menu at 18. A layer of play stacks **under 18**.
- A layer that has to stack at or over 18 to do its work (a scare's picture over the HUD, the mine's thought line over
  a scare) is listed in `PLAY_LAYERS` in `client/src/game/pause.ts`, which puts it under the menu for as long as the
  menu is open. A layer with no class of its own takes the class `play-layer`.
- The menu's ground lets the world show through, so words under it are still read across its buttons. Every line of
  words of play (a thought, a caption, a prompt, an episode's own hint) is listed in `PLAY_WORDS`, which hides it
  while the menu is open. Pictures stay, dimmed, as the world does.
- What may stand over the menu is the frame's own: the party box, the mute button, the reconnect panel, a fade.

## The episode folder

Start from Ascent's glue, which is the smallest complete set:

| File | Keep or rewrite |
| --- | --- |
| `main.ts` | Keep, with its `enableOutput()` and `renderAudioSettings(...)`. Change the class added to `<html>` (it keeps `downbelow`, which the shared CSS is keyed on, and adds the episode's own) and the dev-only ending preview. |
| `screens.ts` | Rewrite `identity`, `logo()`, `media()`, the two lines of words and the donations path. |
| `screens.css` | Rewrite the tokens and the title lettering. Nothing else. |
| `session.ts` | Keep the `startShell` call and its `side`. Replace the scene's game. |
| `lobby.ts`, `party.ts` | Keep. Change the storage key, the name prefix, the two lobby lines, the party id and the signaling variable. |
| `pair.ts`, `partner.ts` | Rewrite for what two players share in this scene and how the partner is drawn. |
| `credits.ts` | Rewrite the list of works. |
| `assets.ts` | Rewrite for the scene's files. |
| `night.ts`, `journey.ts` | Rewrite: the route's seed and layout, and the analytics trace. |
| `fog*.ts`, `*.wgsl`, `homeScore.ts`, `endingPreview.ts` | Ascent's own scene pieces. Take them only if the new scene uses them. |

## Registering an episode

There is no single registry yet, so an episode's name is written in each of these. Search each file for `ascent` and add
the new episode beside it.

- `client/vite.config.ts`: the flag read from `PORTASHTON_BASE`, the `standalone-entry` plugin (entry file, and the
  page's title and description, which are `.replace(...)` strings there) and `episodeSurfaces`, the files the loader
  counts: the texture layers this episode draws (`TOWN_LAYERS` for Ascent, `mineLayers` for Down Below).
  `client/ascentAssets.mjs` is Ascent's own and is not needed by an episode that ships no town.
- `client/src/mini/events.ts`: the analytics title chosen from `BASE_URL`.
- `client/src/mini/party.ts`: `EPISODES`, those an invitation may be sent on to.
- `client/src/i18n/load.ts`: the language's storage key. `client/src/i18n/catalog.ts` and every table in
  `client/src/i18n/tables/`: each new string (`client/test/i18n/tables.test.ts` fails until every table has it). The
  tables are machine translations made from the English line and its context, as `client/src/i18n/README.md` says; fill
  them the same way before a push. A local preview does not wait for them.
- `client/src/downbelow/screens.css`: the selectors written `.downbelow:not(.ascent):not(.wood)`.
- Root `package.json`: `deploy:<slug>` and `verify:<slug>`.
- `tools/deploy/client.mjs`, `tools/deploy/verify.mjs`, `tools/deploy/lib/buildEnv.mjs` (the signaling address),
  `tools/deploy/lib/siteDeploy.mjs`, a new `tools/deploy/<slug>.rules.json`, and the tests in `tools/deploy/test/`.
- `ARCHITECTURE.md` (a section like "There's something down below"), `AGENTS.md`, `CREDITS.md`, and
  `docs/episodes/YYYY-MM-DD-<slug>.md` for the episode's design and its editable dialogue.
- Tests go in `client/test/<scene>/` with the rest of the client suite (see `client/test/forest/mine*.test.ts`), not
  under `tools/`.

If this list is being edited for a fourth episode, offer the owner one registry that the party, analytics, the build
and the deploy all read, before adding a fourth copy of each line.

## What The Red Hunt does differently, and must not be copied

The Red Hunt is to be rebuilt on the engine's shell and renderer (the owner's ruling, 2026-12-18): every row below is
something that move removes. Until it lands, nothing new is built on these files (SKILL.md, rule 4).

| Piece | The Red Hunt | Consequence |
| --- | --- | --- |
| Renderer | three.js in `client/src/wood/view.ts` | None of the engine's air, wet surfaces, rain or finish; each was rebuilt by hand |
| Page | `client/wood/index.html` with static title and HUD markup, `client/vite.wood.config.ts` | Title, loading, settings and pause each had to be matched to the shared ones later |
| Shell | `main.ts` (743 lines) calls `createPauseMenu`, `createInputSampler`, `createTouchModel`, `createMuteButton` itself | Fixed graphics tier, no `shellEvents` |
| HUD | `hud.css` (423 lines), copied from the walk HUD | Two copies to keep alike |
| Languages | none | English only |
| Tests | `tools/wood/test/` | Outside the client suite |

Its sound (`client/src/wood/sound.ts`) does play through the shared device stage and has the shared Audio output setting,
at the owner's request by name (2026-12-18): that is the one piece of the shared sound it uses, and it moves with the rest.

Its controller is wired by hand in `client/src/wood/main.ts`, also at his request by name (2026-12-18): the engine's
controller source joined to its own sampler, R1 for the next destination, R2, □ or ✕ for the hold. An episode on the
shell writes none of that.
