// Keep Safari's native long press and double tap off the game surface.
// The stick still gets both presses through pointerdown/up, including sprint.
export function claimTouch(event: TouchEvent) {
  if (event.cancelable) event.preventDefault();
}

type Bus = { unlock(): void; setMuted(on: boolean): void; dispose(): void };
type AudioSession = { type: string };
function mediaSession() {
  return (navigator as Navigator & { audioSession?: AudioSession }).audioSession;
}

// Ask for media playback during the same gesture that opens Web Audio.
// Leave the player's mute choice and the device volume untouched.
export function gameAudio<T extends Bus>(bus: T, session = mediaSession()): T {
  if (!session) return bus;
  let previous: string | undefined;
  let unlocked = false;
  let muted = false;
  const route = () => {
    try {
      if (unlocked && !muted) {
        if (session.type === "playback") return;
        previous = session.type;
        session.type = "playback";
      } else if (previous !== undefined) {
        if (session.type === "playback") session.type = previous;
        previous = undefined;
      }
    } catch {
      // The session hint is optional. Always let the game unlock its bus.
    }
  };
  return {
    ...bus,
    unlock() {
      unlocked = true;
      route();
      bus.unlock();
    },
    setMuted(on: boolean) {
      muted = on;
      route();
      bus.setMuted(on);
    },
    dispose() {
      unlocked = false;
      route();
      bus.dispose();
    },
  };
}
