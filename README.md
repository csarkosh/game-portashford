[![There’s something haunting Port Ashford — play in your browser](screenshots/port-ashford.png)](https://games.csarko.sh/portashford/)

<p align="center"><strong><a href="https://games.csarko.sh/portashford/">Play Port Ashford in your browser</a></strong></p>

You’re a detective on the Washington coast with a file full of paranormal reports. Your briefing begins on the coast highway. By the time it ends, the first blocks of Port Ashford are in sight and the wheel is yours.

**Port Ashford is in development.** You can play the opening and explore the town today. The first investigation is still to come.

## [There's something down below](https://games.csarko.sh/downbelow)

Follow the rails into an abandoned mine. Listen for movement in the dark and find a way back to daylight. This standalone game shares the mine with Port Ashford. It keeps your detective's progress separate.

## Spend a day on the waterfront

<p align="center">
  <img src="screenshots/pier.jpg" width="49%" alt="Looking back at Port Ashford from the end of a wooden pier at noon">
  <img src="screenshots/front-street.jpg" width="49%" alt="A diner’s neon sign glows beside the waterfront after dark">
</p>

Park by the quay and walk out to the end of the pier. Look back at the skyline. The game generates the town from the shape of the coast, so the streets you follow back to the office can change from one world to the next.

Pull up a chair at the café and order a coffee. Listen in on the next table. On the walk back to the car, the locals greet you as “Detective.” Lean on the horn and you’ll hear a different side of the locals.

You’ll need food, sleep and the occasional shower. Forget that last one and somebody will remind you.

> “Seriously, detective. A shower. Please.”

<details>
<summary><strong>Keyboard and mouse controls</strong></summary>

| Action | Control |
| --- | --- |
| Walk or drive | W A S D |
| Open the map | Tab |
| Enter or leave a building or stopped car | Click the door |
| Handbrake | Space |
| Switch between Drive and Sport | Shift |
| Headlights / horn | F / hold H |
| Look behind / toggle cinematic view | Hold C / V |

If you lose the car, the host can type `/carhome` in the command bar to return it to the office.

</details>

<details>
<summary><strong>Run the game locally</strong></summary>

Use Git LFS and a [supported Node.js version](package.json), then run these commands from the repository root.

```sh
git lfs pull
npm ci
npm run dev
```

Open [the game](http://localhost:5174/) or browse [twelve generated town maps](http://localhost:5174/town.html?sheet=12&from=1).

Port Ashford uses the [same engine](https://github.com/csarkosh/engine) as [Day Hike](https://games.csarko.sh/dayhike). See [Architecture](ARCHITECTURE.md) for details.

</details>

[GPL-3.0-only](LICENSE) · [Credits and third-party licences](CREDITS.md)
