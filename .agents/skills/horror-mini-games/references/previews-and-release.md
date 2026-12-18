# Previews and release

## Review the work in the game

- Make the core route playable early. Give the user the normal starting link and, when useful, a direct link or reproducible seed for the changed scene. For a review-only request, assess the current build against its intended beats and tie each finding to a moment the user can inspect.
- Show actual in-engine frames for camera, creature and lighting decisions before recording final menu loops. For voice, offer editable lines keyed to beats and a short take or A/B in the actual game mix before recording the batch. Compare a sound edit at its gameplay level alongside music, ambience and dialogue.
- Treat recordings and playtest notes as repro steps. Replay the reported action in the relevant build, device and graphics tier. Show motion for pop-in, jitter and transition problems, sound for mix problems, and gameplay for fairness. Give the user the revised preview and say what was actually observed.

## Match the preview to the decision

| Decision or symptom | Evidence to provide |
| --- | --- |
| Is the scene cinematic and grounded? | Actual title and loading angle stills at High, with the UI in frame where it matters. Compare equivalent views. Show a short motion clip once the framing works. |
| Does the threat or ending feel right? | Playable link to the normal start and a direct encounter, ending or seeded repro link when available. Include the short sequence before and after the changed beat. |
| Does the voice or Foley fit? | A short in-game mix with unchanged surrounding music and ambience. Use identical background and levels for comparisons. For dialogue, include the wording and where it plays. |
| Does an effect disappear, pop or stutter? | Movement at the reported angle, tier and device where possible. Show the reported failure and the corrected pass. A frame or shader test alone misses temporal and device-specific faults. |
| Does it work on a phone or with a friend? | A touch playthrough in Safari on physical iPhone hardware when available. Exercise the exact scare and audio, and test the real invite link across separate sessions or devices. |

Keep updates easy to play. Lead with the right build and say where to go or what to try. Report whether a result is from a physical device, emulation, an automated route or a recording. Report what is still unverified. Use focused deterministic checks and recorded playback before spending on a new capture or paid service. Follow current project tooling and cost authorization.

## Standalone Port Ashford baseline

- Give the episode a dedicated URL and entry point in the shared source tree, built and registered as [the shell's wiring](shell-wiring.md) says. Check it against [the done list](done-list.md). Import only the needed game code and media. Check the network from a cold start, and make loading progress reflect real work. Exercise the first gesture, audio unlock, and a smooth handoff into play.
- Match title, loading, settings, pause, caption, HUD and victory styling to the episode. Record ominous in-game footage on High once the shots are chosen. Prefer stable pacing over a nominal capture rate. Smooth 30 fps is acceptable for menu media, and 60 Hz is the gameplay target for the web episodes. Check decode and dropped frames in the browser. Test representative gameplay scenes and the cheaper tier on actual target hardware when available.
- Keep controls familiar and stateful. Display only usable controls. Put desktop posture and sprint indicators at the bottom left. On touch, align the posture control just above the movement stick with its left margin and respect safe areas. Check held sprint after pause or focus loss, sprinting out of crouch, touch gestures, portrait and landscape, and reduced flashing where the episode uses flicker.
- Reuse the live locale selector and shared translation workflow. Localize the player-facing shell, HUD, objectives, captions, lobby and ending. Verify a language change during play preserves progress and any session, updates existing UI, and persists the preference. Follow the episode's voice language scope.
- When supporting the two-player baseline, reuse the established lobby and signaling flow. A single invite URL joins the friend without codes. Solo can start immediately, a friend can join during play, and a player's pause should not stall the other. Keep title, pause and gameplay roster UI compact and translucent. Exercise join, late join, pause, retry and end states on the review build.
- Route analytics through the existing pipeline with the episode's own identity. Apply the current consent and preview conventions. Verify actual delivery and attribution for the relevant start, checkpoint or encounter, failure, retry, victory and multiplayer events. Check any requested dashboard against the right game.

## Verify the transition seams

Exercise a normal title-to-play-to-victory-to-title run and the death-to-retry path. Pay particular attention to these seams when related code changes.

- **Cutscene to control** checks camera and input handoff, effect warm-up and smooth reveal. Turn through the full sightline where water, fog or source lighting was changed.
- **Pause to resume** checks audio channels, focus or visibility changes, and stale movement or sprint input.
- **Automatic checkpoint restart** follows every capture and every other death. Leave the controls alone through the impact, cut and restart. Require live movement and audio to resume at the last completed checkpoint with earned progress intact. Before the first checkpoint, return to the start. No game-over screen, retry button, quit decision, click to focus, or acknowledgement is allowed. Keep the current input and audio session through the black if reacquiring them needs a gesture. Check consecutive deaths in both flash modes, stale actions, restored music and effects, and a voluntary quit from pause after respawn.
- **Victory to menu** checks that the score and visual release have time to land and that restarting clears the previous run's state.
- **Preview to production** follows the project's current release procedure and the user's authorization. Match the deployed build to the checked revision and verify the real route and in-scope services.
