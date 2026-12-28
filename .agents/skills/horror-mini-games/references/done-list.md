# The done list

Every line is something the owner has asked for in each episode so far, usually after it was missing. Check the list
before saying an episode, or a preview of the whole journey, is ready. A focused revision checks the lines it touches.
The first grey-box preview is not held to this list: it has to run the shared frame from title to ending, and nothing
more.

## Frame

- [ ] Its own URL and entry in the shared source tree; the session, WebGPU, audio and workers load only after New Game.
- [ ] Title from the shared `screens(...)`: the small "Port Ashford" series line above the episode's own title
      lettering, in the episode's colour scheme taken from its in-game palette.
- [ ] The start button reads "New Game".
- [ ] The warning reads "This game contains flashing images, sudden sounds, and horror imagery."
- [ ] Title film and loading film recorded in the game on High; the loading film's colour matches the title's.
- [ ] Loading shows Port Ashford's three progress bars (download, shader compiling, world building) in Port Ashford's
      units, and no other bar.
- [ ] Title, loading, settings and pause match Port Ashford's layout and inputs, and every move between them is smooth.
      No unstyled page flashes when arriving from the games page.
- [ ] Every shared piece is where it is in the other episodes ([the places](shell-wiring.md#one-layout-in-every-episode)):
      the Games link and the account circle in the top corners of the title, "Buy me tokens" bottom middle, the party
      box bottom right (under the warning on a narrow phone), Back and mute top left, the loading lines bottom left,
      "Click to start" in the middle, sprint and posture bottom left. The episode's own styles set no place or size.
- [ ] Nothing on the title lies on anything else, down to 320 by 568, with a full party, an invite link and an error.
- [ ] No arrows or swipe to another episode: the games page is the one way between games, and a party ends when either
      player leaves for it.
- [ ] Settings: graphics, language, sound, audio output, reduced flashing. The language changes live and keeps progress.
- [ ] Audio output offers Headphones, Computer speakers and Surround / soundbar, with no "Auto", and Test audio plays.
      The episode's sound is mixed for the choice: its whole mix by the profile, placed sounds binaural on headphones.
- [ ] With a controller alone, from the title: New Game, Settings and every dropdown in it (✕ opens its list, the D-pad
      walks it), Credits, "Click to start", pause, resume and Exit. No step needs a mouse or a key.
- [ ] Credits: the owner first, his name linked to his portfolio; then only the works this episode ships, in the shared
      format.
- [ ] "Buy me tokens" at the bottom middle of the title, leading to the episode's own donations page: a door at
      `donate.csarko.sh/<slug>`, added in the csarko.sh repository (`admin/api/src/donate/doors.mjs`, then its
      admin service's donate step makes the payment links and `donate/deploy.sh` ships the page). The address answers
      200 before the episode is released; a link to a door that does not exist is a 404.
- [ ] Analytics under the episode's own identity: start, checkpoint or encounter, death, retry, victory, party events.

## Play

- [ ] One immediate objective, with a pointer in the world and a line on the HUD. Movement, sprint, crouch and prone
      are taught through play in the first minute.
- [ ] HUD and controls are the shared walk HUD's, on desktop and touch. Nothing on the HUD is the episode's own markup.
- [ ] The whole episode is played with a controller alone, and its sound is heard from a controller-only start.
- [ ] Every key cap and every line that names a key or the mouse shows the controller's button while a controller is in
      use, and the key again after a key or the mouse is pressed.
- [ ] With the pause menu open, nothing of play is in front of it and none of play's words can be read through it:
      pause while a caption, a thought, a prompt and a scare are on screen.
- [ ] Every caption (speech, self-talk, a creature, a sound) wears Down Below's framed caption look with a tone, named
      in the episode's `captions.ts` and registered with `useCaptionTone` ([shell wiring](shell-wiring.md#one-caption-look-in-every-episode)).
      None shows in the town's plain box.
- [ ] Self-talk is voiced and captioned. Filler lines (wrong way, get back on track) pause while the threat is active;
      lines that mark progress still play.
- [ ] A capture drags the camera to face what caught the player, then plays the overlay scare (`scare-scene`), with a
      calm version under reduced flashing.
- [ ] **Every** way to die plays that same Alan Wake 2 overlay scare (the skill's rule 6): photographic, hard-lit media
      on true black made for that killer, over the live game, with static, breakup, black gaps and the cut to black.
      Stills through each killer's scare have been compared with the cold open's, the mine's and The Red Hunt's.
- [ ] After any death the player is back in live play at the last checkpoint, with no screen, prompt or click.
- [ ] Difficulty rises after each checkpoint (the threat's duration, density or reach).
- [ ] The layout varies by seed, so a replay feels like a different world, and every layout has a fair route.
- [ ] Ambient music for the calm state and for the threat, blending into each other as the state changes.
- [ ] Footsteps for every surface the player can walk on.
- [ ] Two players by one invite link, with the party's UI on the title, the loading screen and in play. On the title,
      the loading screen and its "Click to start", the party box keeps one place and look: the bottom right corner, or
      under the warning at the left on a narrow phone. The loading lines stand above it there, not under it.

## Ending

- [ ] A voiced two-person exchange that pays off the theme, over warm, gentle music that begins on the other person's
      first line while the game's ambience fades quickly.
- [ ] "Thanks for playing" has time to land before the return to the title, and a new game starts clean.

## Release, on the owner's word

- [ ] Checked on a phone as well as a desktop, on Low as well as High, alone and with a friend.
- [ ] Pushed and deployed with the repo's skills; the live build verified against the checked commit.
- [ ] A project card on his portfolio's projects page showing the episode's title screen (portrait and landscape), and
      an admin page for its analytics.

# The owner's rulings

His words, so they are not argued again.

- 2026-12-18, on sound: "I like that There's Something Down Below optimizes for the player's audio output device. I want
  the other 2 mini games (The Red Hunt, The Ascent From Darkness) to also have these audio optimizations." "Remove the
  'Auto' option from the audio devices."
- 2026-12-18, on the party box while loading: "It should look the same as the title screen and be placed in the same
  location."
- 2026-12-18, on a controller: "I only play on my TV with my PS5 controller." "All the HUD buttons need to be updated
  when the gamepad is detected." "In the settings page, for the dropdown inputs, I should be able to click on the
  setting for the dropdown to appear and then navigate between them using the D-pad."
- 2026-12-18, on the pause menu: "Nothing in-game should ever appear in front of the pause menu."
- 2026-12-18, on the donation pages: "Make sure all the donation pages are working for the 3 mini games." "The Red
  Hunt is missing a donation page."
- 2026-12-18, on the party box and the layout: "fix the multiplayer widget in the loading screen so it stays fixed to
  the bottom right corner." "All my mini horror games should have common layouts, buttons, etc so it's familiar to the
  player."

- 2026-12-16, on the first forest preview: "They are not atmospheric like my 2 previous game that I listed and don't
  follow their graphics / visual style." "The sound effects are cartoonish and do not represent AAA quality." "The jump
  scare that punishes the user for failure does not follow Alan Wake 2's jump scare effect."
- 2026-12-16: "get rid of that cartoonish drumroll. Use shaders to obfuscate the appearance of the monsters because you
  cannot build photo realistic monsters so we need to mask it."
- 2026-12-16: "the worlds needs more volumetric elements and light & shadow sources to feel more cinematic."
- 2026-12-16: "the game can never have a 'failure' screen that waits for the user's input to decide whether to retry or
  return to the title. When the user dies, they must always restart at the last checkpoint and re-attempt. They can
  open the pause menu and quit if they like."
- 2026-12-16, on a capture: "the player's camera should be dragged to face the monster before the jump scare plays so
  the player knows they were caught."
- 2026-12-19, on a new killer (The Ascent's red eye) whose death was drawn as vector eyeballs: "The death screen from the
  eye needs to be the Alan Wake 2 jump scare style that all 3 mini games follow. Fix it and add a rule to the mini
  horror game skill because this is a repeated problem."
- 2026-12-16, on the HUD: "fix the player's HUD so it mirrors Down Below and The Ascent. The buttons aren't right and
  neither is the instructional text. Everything should mirror those 2 previous games."
- 2026-12-16, on smoke: "blend better into the monsters so it looks like the monster's mesh is emitting the smoke",
  strongest at the mesh and thinning with distance.
- 2026-12-16, on replay: "It's important that it's dynamic so it can be replayed. It's also important that each area is
  fully themed to its environment and objective."
- 2026-12-17, on difficulty: "The difficulty also needs to grow with each time a checkpoint is passed."
- 2026-12-17, on a voice: "The voice is horrible and doesn't sound human-like at all." He chose a gentle voice with a
  Pacific Northwest accent, different from the other episodes' voices.
- 2026-12-17, on a guiding camera zoom: "It feels too clunky / poorly thought out. Remove it."
- 2026-12-17, on the frame: "Mirror how Port Ashford does it's loading." "Make sure all the UI inputs that Port Ashford
  has are present on these games." "All the transitions should be smooth like Port Ashford's too." "Give each game it's
  own title text it it's own color scheme and theme style."
- 2026-12-17, on credits: "All games must follow the same format and only include the assets that each game uses
  respectively."
- 2026-12-17, after a playtest of Down Below: players "didn't know the game mechanics or objectives." He asked for
  "gameplay-driven instructionals" for moving, sprinting, crouching and going prone, and "an in-game waypoint and
  HUD-fixed objective so the player knows where to go and why."
- 2026-12-16, on stealth pacing: "The crawl and crouch parts to avoid light / hearing make it feel too dragged on."
