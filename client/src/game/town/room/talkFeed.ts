// What the talk reads and writes each frame, as one mutable object so a frame allocates nothing. The people's hook (`talkTarget.ts`, called from `stepRoomLife`) writes who can be talked to (`line`, `target`) and takes a
// press waiting in `request`; the session's side (`talkSide.ts`) writes the view's aim, the player's state and the press. `doors.ts` reads only `line`, where the host's press would do nothing. Screen only: nothing is on the wire.

/** The player's state as the line tables read it: soaked (derived, `soak.ts`), drunk (0 sober, 1 shows it, 2 stumbles), the torch lit, rain outside, an order bought in this visit, the room's id and whether the player is on foot. */
export type TalkMe = { soaked: boolean; drunk: 0 | 1 | 2; torch: boolean; rain: boolean; bought: boolean; inRoom: number; onFoot: boolean };

/** What a rig set in place of the real state (`talk.force`): each member left undefined is the real one. */
export type TalkForce = { soaked?: boolean; drunk?: 0 | 1 | 2; rain?: boolean; torch?: boolean };

export type TalkFeed = {
  /** The line to show where the door's does ("Click to talk"), or null. */
  line: string | null;
  /** The `Seen.key` of the person aimed at, or -1. */
  target: number;
  /** The view's yaw and pitch (radians), written by the side. */
  aimYaw: number;
  aimPitch: number;
  me: TalkMe;
  /** A press waiting to be taken: the target's key, or -1. */
  request: number;
  /** The detective's own line for the exchange just made, for the side to show, or null. */
  reply: string | null;
  /** The key the reply belongs to, and where the person stood (plan). */
  replyKey: number;
  /** The key of the person whose line has a detective's answer coming (the room's life reads it to have them listen for it, then clears it), or -1. */
  heard: number;
  replyX: number;
  replyZ: number;
  /** The key of a person the detective has talked to three times in a row (the remarks read it), or -1. */
  pestered: number;
  /** The world's seed, written by the side: the line memory starts again when it changes. */
  seed: number;
  /** A rig's override of the player's state, or null. */
  force: TalkForce | null;
};

export const TALK_FEED: TalkFeed = {
  line: null,
  target: -1,
  aimYaw: 0,
  aimPitch: 0,
  me: { soaked: false, drunk: 0, torch: false, rain: false, bought: false, inRoom: 0, onFoot: false },
  request: -1,
  reply: null,
  replyKey: -1,
  heard: -1,
  replyX: 0,
  replyZ: 0,
  pestered: -1,
  seed: 0,
  force: null,
};

/** The seconds after a person's line the detective's answer shows, and how long it shows. */
export const REPLY_AFTER = 2.0;
export const REPLY_FOR = 2.4;

/** The line the door's line may fall back on. */
export const talkLineNow = (): string | null => TALK_FEED.line;

const EFFECTIVE: TalkMe = { soaked: false, drunk: 0, torch: false, rain: false, bought: false, inRoom: 0, onFoot: false };

/** The player's state as the picker and the remarks read it: the real one, with what a rig forced (`talk.force`) laid over it. One record, rewritten at each call. */
export function effectiveMe(): TalkMe {
  const m = TALK_FEED.me;
  const f = TALK_FEED.force;
  EFFECTIVE.soaked = f !== null && f.soaked !== undefined ? f.soaked : m.soaked;
  EFFECTIVE.drunk = f !== null && f.drunk !== undefined ? f.drunk : m.drunk;
  EFFECTIVE.torch = f !== null && f.torch !== undefined ? f.torch : m.torch;
  EFFECTIVE.rain = f !== null && f.rain !== undefined ? f.rain : m.rain;
  EFFECTIVE.bought = m.bought;
  EFFECTIVE.inRoom = m.inRoom;
  EFFECTIVE.onFoot = m.onFoot;
  return EFFECTIVE;
}

/** What to call to forget the line memory (`talkTarget.ts` sets it; the feed does not import the picker's state). */
let resetTalkMemory: () => void = () => undefined;
export const onTalkReset = (f: () => void): void => {
  resetTalkMemory = f;
};

/** Puts the feed back as it starts (a new world, a test). */
export function resetTalkFeed(): void {
  TALK_FEED.line = null;
  TALK_FEED.target = -1;
  TALK_FEED.aimYaw = 0;
  TALK_FEED.aimPitch = 0;
  TALK_FEED.request = -1;
  TALK_FEED.reply = null;
  TALK_FEED.replyKey = -1;
  TALK_FEED.heard = -1;
  TALK_FEED.replyX = 0;
  TALK_FEED.replyZ = 0;
  TALK_FEED.pestered = -1;
  TALK_FEED.seed = 0;
  TALK_FEED.force = null;
  resetTalkMemory();
  const m = TALK_FEED.me;
  m.soaked = false;
  m.drunk = 0;
  m.torch = false;
  m.rain = false;
  m.bought = false;
  m.inRoom = 0;
  m.onFoot = false;
}
