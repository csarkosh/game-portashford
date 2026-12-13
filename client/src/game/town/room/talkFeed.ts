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
  /** The key the reply belongs to, and the room's id. */
  replyKey: number;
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
  force: null,
};

/** The line the door's line may fall back on. */
export const talkLineNow = (): string | null => TALK_FEED.line;

/** Puts the feed back as it starts (a new world, a test). */
export function resetTalkFeed(): void {
  TALK_FEED.line = null;
  TALK_FEED.target = -1;
  TALK_FEED.aimYaw = 0;
  TALK_FEED.aimPitch = 0;
  TALK_FEED.request = -1;
  TALK_FEED.reply = null;
  TALK_FEED.replyKey = -1;
  TALK_FEED.force = null;
  const m = TALK_FEED.me;
  m.soaked = false;
  m.drunk = 0;
  m.torch = false;
  m.rain = false;
  m.bought = false;
  m.inRoom = 0;
  m.onFoot = false;
}
