# The audiovisual standard

Apply these requirements to playable previews as well as releases. Before building a new look or mix, open actual gameplay or title frames from **both** The Ascent from Darkness and There’s Something Down Below and inspect their lighting, sound and capture implementation. Reuse the shared systems. Compare the result in motion from the player’s eye. See [the reference checks](design.md#port-ashford-reference-checks).

- Preserve the earlier episodes’ oppressive, grounded night photography. Control exposure, wet material response, layered moving haze, rain, shadow, restrained colour and selective light. Conceal creatures until a detail can hold up. A bright fantasy forest or a fully lit low-detail enemy on the title fails this check.
- Build cinematic depth into every world state. Use motivated sources at different distances, visible light scattering through moving volumes, occlusion, cast and contact shadows, reflected spill on wet materials and deep negative space. Check the lighting in motion from the player’s eye on both tiers, including the transition between worlds.
- Mask every visibly artificial creature with shaders. Use light-resistant shadow materials, irregular dissolving edges and depth-tested flowing smoke to obscure faces, seams, rigid limbs and simple geometry. Check the nearest approach, side view, strong backlight, flashlight and pre-capture frames. Preserve distinctive silhouettes, tells and navigable gaps.
- No cartoon drumrolls. Reject percussive buildups, rapid synthetic pulses and repeated transients that turn into a roll when footsteps, reflections, hunting cues and failure effects overlap. Use a physical warning, sustained texture and space for silence. Audition the combined approach and capture.
- Aim for AAA horror sound design. Use convincing source recordings and the games’ detailed instruments, spatial perspective, material-specific Foley, variation, dynamics and silence. Reject cartoon growls, oscillator chirps, identical synthetic steps and conspicuous loops. Review the whole mix at gameplay level.
- On capture use the Alan Wake 2 style of abrupt, frame-scored audiovisual intrusion with original episode-specific media. Use the repository’s scare-scene skill and shared scare player. Layer hard-lit close-ups, picture breakup, interrupted silence, a synchronized impact, patterned static and a decisive cut to black over the live game. A camera push into a gameplay mesh followed by a fade does not qualify. Offer reduced flashing before play and respect device settings. Verify every killer, the calm version and retry with sound and picture together.

## The files that make the look and the sound

Read these before building a new look or mix, and build on them. They are WGSL and TypeScript for the engine's renderer
and audio, which is one reason an episode stays on that renderer. Paths are from the repository's root.

| What | Where |
| --- | --- |
| The look of a scene (palette, weather, rain, grain, edge, line, halation) | A `GameLook` handed to the game: `COLD_LOOK` in `client/src/game/coldOpen/coldGame.ts`, `client/src/titleLook.ts`, `client/src/look.ts` |
| Ascent's moving fog wall | `client/src/ascent/fog.ts`, `fogField.ts`, `fog.wgsl`, `fog.compute.wgsl` |
| Ascent's street air, window mist, smoke and glow | `client/src/game/coldOpen/roadFog.ts`, `windowMist.ts`, `smoke.ts`, `glow.ts`, `coldLight.ts`, `shelterLight.ts` |
| Red light through rain on wet ground; the beam home | `client/src/film/wetLight.ts`, `client/src/game/beacon/` |
| The mine's dark air, lamp beams and ground mist | `client/src/game/forest/shaders/workingAir.wgsl`, `caveBeam.wgsl`, `caveLamps.wgsl`, `brineMist.wgsl`, `brineBreath.wgsl`; `client/src/game/forest/mineInside/lampLight.ts`, `mineAir.ts` |
| Lights in the air as rigid shafts | `client/src/game/sceneAir.ts`, and the engine's `game/airLights.ts` and `game/lite/atmospherePlugin.ts` |
| A creature hidden in smoke and shadow | `client/src/game/coldOpen/creatureParts.ts`, `creature.ts`, `smoke.ts`; `client/src/game/forest/mineScare/figure.ts`, `smoke.ts`, `brine.ts` |
| The capture: score, player, layers, patterned static | `client/src/game/scare/`; `client/src/game/coldOpen/coldScore.ts`, `coldScare.ts`, `coldCatch.ts`; `client/src/game/forest/mineScare/mineScore.ts`, `caught.ts`, `intrusion.ts` |
| Capture and creature instruments (crack, roar, air, shriek, blast, tear, sting, strings, swell, breath, steps) | `client/src/game/coldOpen/sound/` |
| The mine's acoustics, pressure wave, undertone, footfalls and encounter score | `client/src/game/forest/mineScare/mineAcoustics.ts`, `resonance.ts`, `undertone.ts`, `footfalls.ts`, `workingScore.ts` |
| The creature's motif and the scene's mix | `client/src/game/coldOpen/motif.ts`, `motifVoice.ts`, `motifSound.ts`, `coldMix.ts`, `coldBus.ts`, `coldSound.ts` |
| Inner voice and spoken lines | `client/src/game/forest/mineScare/thoughtVoice.ts`, `voices.ts`; `client/src/game/coldOpen/herVoice.ts` |
| Ending music | `client/src/game/coldOpen/homeMusic.ts`, `client/src/ascent/homeScore.ts`, `client/src/downbelow/victory.ts` |
| The mix by output device (every episode; see [the shell's wiring](shell-wiring.md#the-mix-by-output-device)) | `client/src/mini/deviceMix.ts`, `output.ts`, `audioSettings.ts` |

The Red Hunt's own pieces (`client/src/wood/shroud.ts`, `vapour.ts`, `weather.ts`, `sound.ts`, `music.ts`) are three.js
and hand-built audio made to imitate the above. Read them for what the owner approved in that episode, and build the
next one, and The Red Hunt's own move to the engine, on the files in the table.
