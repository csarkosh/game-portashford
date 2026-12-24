// Two or three display frames per pose at 60 Hz. A missed beat followed
// by a smaller echo makes a different silhouette from the regular breath.
const SINGLE = [0.84, 1, -0.29, 0.12, 0.06];
const DOUBLE = [1, 0.81, -0.36, 0, 0.67, 0.44, -0.15, 0.07];
const CLENCH = [-0.23, 0.95, 0.95, 0.94, 0.28, -0.18, 0.08];

const PERIOD = 1.1;

// Sample the mine clock once per figure, never per vertex. Each window
// contains one burst with a varying start, side and intensity. Its tail
// finishes before the next window, even on a long frame.
export function idleTwitch(turn: number[], seconds: number, watching = false): void {
  // Double the number of bursts in sneak rooms, keeping each pose
  // on screen for the same time and leaving room for the longest echo.
  const period = watching ? PERIOD / 2 : PERIOD;
  const window = Math.floor(seconds / period);
  const noise = Math.sin(12.9898 * window + 2.53) * 43758.5453;
  const seed = noise - Math.floor(noise);
  const beat = Math.floor((seconds - window * period - (watching ? .04 + .12 * seed : .10 + .53 * seed)) * 24);
  const poses = seed < .33 ? SINGLE : seed < .72 ? DOUBLE : CLENCH;
  const strength = (Math.floor(seed * 32) % 2 ? -1 : 1) * (.69 + .31 * ((seed * 7) % 1));
  turn[1] = (poses[beat] ?? 0) * strength;
  // Feed the existing shoulder lag one beat after the skull. The actual
  // turn angle, line of sight and world transform are untouched.
  turn[0] = turn[0]! + (poses[beat - 1] ?? 0) * strength * .31;
}
