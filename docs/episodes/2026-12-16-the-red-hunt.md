# The Red Hunt

An old church bell hangs in a forest above Port Ashford. Every path out turns back uphill. You helped persuade your mother to sell the family home when Dad died, left her to clear it alone, then let her Sunday calls go unanswered. Tonight the line rings once, then goes dead.

## Play

Run `npm run preview:wood` from the workspace root. Open [the trailhead](http://127.0.0.1:5186/wood/), [the first toll](http://127.0.0.1:5186/wood/?scene=bell) or [the final approach](http://127.0.0.1:5186/wood/?scene=phone). The latter starts with the three lights restored. Flashing images and sudden sounds occur on capture. The title offers a quieter, non-flashing version.

Walk with WASD, turn with the mouse or arrows and sprint with Shift. Tap C to crouch or hold it to go prone. Sprinting brings you to your feet. M toggles sound. Press Q to cycle the unlit sites. Hold E, Space or the primary mouse button at a mechanism, gate, record or phone. Esc or P pauses the game. On touch, drag to look, use the left stick, hold the runner to sprint, tap or hold the crouch button to lower your stance, tap the bearing to change destination and hold the action button to interact.

Lift the receiver at the church. The player tries the dead line, checks the power light and looks toward the next repair. Two yards are open. The third has two different locks. Each open yard supplies a tool that can get you in. The side gates are the way in until you reconnect a line. The centre path opens on completion. The repair lights a window at the phone and a search beam above the trees.

| Area | Repair | Tool |
| --- | --- | --- |
| [Old mill](http://127.0.0.1:5186/wood/?scene=mill) | Read the pressure gauge. Set the dry sluice, then the other one. Engage the clutch at the post. | Block and tackle |
| [Churchyard](http://127.0.0.1:5186/wood/?scene=yard) | Compare the keeper’s rubbing to two carvings. Go through the centre of the iron fence, trace the cable and bridge it at the post. | Bolt cutters |
| [Stone well](http://127.0.0.1:5186/wood/?scene=well) | Read the pump log. Free the shaking drum and wind it through three catches. Splice the raised line at the post. | Valve handle |

The area links start at an entrance with Dad’s diagram already found. A normal entry picks one of 24 runs, changing the locked site and the three faults. A run number fixes the setup. Open a URL with `?run=` and the run number to repeat it from the beginning. [Run 19](http://127.0.0.1:5186/wood/?run=19) starts with the well locked.

## Listen for the axle

No hunt comes before you pick up the phone. Every completed repair rings the phone once, and a hunt follows that lasts at least 6 seconds, then until you are back at the church or 60 seconds pass. The arrow points you home from the first ring. Between repairs, hunts come 20 to 110 seconds apart while you are away from the church, and each lasts 6 to 40 seconds. Sometimes the axle groans and nothing follows. If the hunt that follows a repair catches you alone, you wake at that repair with its last switch undone. Pull it again and the hunt begins again. Two players are hunted at the same moments, each by their own shadows. The groan of the axle warns of every toll. The forest turns red, rain gives way to rising ash and the hunt begins. The encounter previews shorten the first quiet interval to 3.8 seconds. The following toll clears every threat. The forest stays dangerous even after the last repair until you make the call. Within 12 metres of the bell tower nothing can reach you: the shadows and the Sexton wait at that edge, and the time between hunts only runs while you are away from it.

[Try the last hunt](http://127.0.0.1:5186/wood/?scene=late&run=19) with all three repairs complete. Each repair adds a figure to the groups between the routes and in each yard. New groups of four to ten shadows rise every 3.65 to 2.45 seconds. Breaking a hold or travelling twelve metres can bring the next group forward. The rustle comes from their direction. Their hands cannot catch you for the first 0.72 seconds.

Under the rain, a felt piano picks out E, B and G from the bell. A bowed answer grows with each repair. The first toll narrows the fifth to a tritone, with low strings pulling out of tune and high bows approaching from the other side. Each return starts on a different part of the phrase. The music shares the forest reflections and recedes for the phone, the axle and the rising shadows. The family piano returns over the guitar when Mum mentions it.

| Threat | Tell | Response |
| --- | --- | --- |
| [The congregation](http://127.0.0.1:5186/wood/?scene=crowd) | Staggered groups three rows deep close in from the flanks, behind you and along the three paths. The edges of the screen pulse as they pull you in. | Run along the escape arrow. In this preview, hold Shift and S to back away. Linger and the shadows kill you. |
| [The Sexton behind you](http://127.0.0.1:5186/wood/?scene=behind) | A low bellow and a long ivory beak in the mist. | Keep moving. If you get more than 16 metres from the nearest Sexton, two more can rise across your route. Watch for a gap between them. |

[Try the three-Sexton pursuit](http://127.0.0.1:5186/wood/?scene=pursuit&run=19). You start with a head start on the first hunter. Look toward the tower after the bell to see two more rise from the fog. The original keeps tracking you. If you keep running, one hunter rises in your path while the other approaches from one side. Change direction when the fog starts to rise. Once all three are more than 10.5 metres away, the pair can rise again 8 to 9.5 metres from you after a 2.35 second cooldown and a short fade. If fewer than six shadows are within eight metres, a closer rank can rise every 1.5 seconds. The axle warning ends new arrivals.

After the shadows materialize, spending about half a second within two metres starts the pull. At 3.15 seconds of exposure they catch you. Several shadows share one timer and one pull. Break free to let the timer drain or survive until the quiet toll clears it. The arrow then points back to your destination.

On capture the camera turns to face the attacker over 0.43 seconds and holds there before the scare at 0.8 seconds. Reduced motion cuts directly to the attacker and replaces the pulsing darkness with steady shading. The sound drops away just before impact. The hunter fills the screen with a shriek, then the game cuts to black. Play resumes automatically by your last repair, or at the trailhead. The run, tools, read clues, opened gates, sluice settings and individual ratchets survive capture. Quit through pause. Progress lasts for the current run.

## Ending spoilers

Come back to the belfry and hold the emergency phone control. The protagonist finally answers the call they have avoided for months. The player apologises for leaving. Mum says they could have used the help and makes it clear the player is still welcome.

The [English script](../../client/src/wood/dialogue.yaml) drives the captions and preview voices. Edit the text under each cue. The three locked entrances are alternatives, and the memories play in repair order. Times in the last conversation are seconds from pickup. The shadows whisper from each side within ten metres. The player uses a Pacific Northwest–inspired male voice generated locally with Chatterbox. Mum uses a gentler, Pacific Northwest–inspired performance generated locally with Chatterbox. The shadows are processed from af_bella. During the hunt, only filler dialogue is paused. The repair dialogue still plays. The phone keeps ringing until pickup, with occasional reminders in the quiet woods.

Changed lines stay silent until replaced. To repack the audio, supply a directory of mono 24 kHz WAVs named for each cue, including unchanged takes. Run `python3 tools/wood/voices.py /path/to/takes` with PyYAML, NumPy, SoundFile and FFmpeg installed. Rebuild with `npm run build:wood`.

Run `npm run test:tools -- wood/test` for the continuous route, bell timing, threats, checkpoints and capture score.
