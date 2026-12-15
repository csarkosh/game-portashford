/**
 * Talk on the screen: the session's half that reads the player's view and state into the talk feed (`talkFeed.ts`), takes the click on the "Click to talk" line, and shows the detective's own answer. The person's line is the
 * people's hook's (`talkTarget.ts` `stepTalk`, called with the room's people): this half only says who was clicked and what state the detective is in.
 *
 * It is the inner half (handed in) with this added after each frame's sync. A click is the interact button's rising edge while the door's line says "Click to talk" (`doorLine`: it says it only where the host's press does
 * nothing); a second click within a second is the same exchange. The detective's answer shows 2 s after the person's line for 2.4 s, only while the player is still in the room and near where the person was.
 */
import type { WalkSessionHost, WALK_SIDE } from "../../../game.js";
import { INTERACT_BIT } from "../../../sim/car/tuning.js";
import { FOOT } from "../../../sim/car/types.js";
import { BUYING, INSIDE, isInRoom, roomDoorAt, roomOf } from "../../../sim/inside/rooms.js";
import { drinksNow } from "../../../sim/needs/needs.js";
import { loadTalkTable } from "../../../i18n/talkTable.js";
import { doorLine } from "../../doors.js";
import { HAND_SWITCH } from "../../hand/handSwitch.js";
import { TALK } from "../../words.js";
import { soakOf, stepSoak, type Soak } from "./soak.js";
import { REPLY_AFTER, REPLY_FOR, resetTalkFeed, TALK_FEED } from "./talkFeed.js";

export { REPLY_AFTER };
import { TALK_RANGE } from "./talkTarget.js";

/** The rain the weather must have for it to count as raining, the seconds after the person's line the answer shows and how long it shows, the lockout between exchanges, and the longest a frame's step counts (s). */
const RAIN_AT = 0.35;
const LOCKOUT = 1.0;
const DT_MAX = 0.25;
/** The seconds of play on foot after which the talk table of the player's language is fetched in the background (the cold open and the drive-in are done by then). */
const TALK_TABLE_AFTER = 5;
/** How far the player may be from where the person stood for the answer to show (m). */
const REPLY_NEAR = TALK_RANGE + 1;

/** The inner half with talk added. `now` is the frame's seconds. */
export function createTalkSide(host: WalkSessionHost, inner: typeof WALK_SIDE, now: () => number = () => performance.now() / 1000): typeof WALK_SIDE {
  const soak: Soak = { wet: 0 };
  let wasDown = false;
  // Whether the last command's press was taken by the talk (and so not sent on to the host).
  let takenByTalk = false;
  let lastT = -1;
  let playedFor = 0;
  let tableAsked = false;
  let lockedUntil = -Infinity;
  // The room the player was last in (0 none) and whether a bought order has been had since entering it.
  let roomId = 0;
  let bought = false;
  // The answer waiting: its words, when it begins and ends, the room and where the person stood.
  let reply: { text: string; from: number; to: number; room: number; x: number; z: number; drunk: boolean } | null = null;

  const reset = (): void => {
    resetTalkFeed();
    soak.wet = 0;
    wasDown = false;
    lastT = -1;
    lockedUntil = -Infinity;
    roomId = 0;
    bought = false;
    reply = null;
  };
  return {
    ...inner,
    /** At a room's door with a person within reach aimed at, the click is the talk's: the interact bit is not sent on, so the host's press does not take the player out. */
    command(sample, me, world) {
      const out = inner.command(sample, me, world);
      takenByTalk = false;
      if ((out.buttons & INTERACT_BIT) === 0 || me === undefined || world === undefined || me.ride.phase !== FOOT || me.inside.phase !== INSIDE) return out;
      if (TALK_FEED.target < 0 || TALK_FEED.line !== TALK) return out;
      const room = roomOf(world.forest.seed, me.inside.place);
      if (room === undefined || !roomDoorAt(room, me.pos) || doorLine(me, world.forest.seed) !== TALK) return out;
      takenByTalk = true;
      return { ...out, buttons: out.buttons & ~INTERACT_BIT };
    },
    worldIn(...args) {
      inner.worldIn(...args);
      reset();
    },
    atRest(...args) {
      inner.atRest(...args);
      reset();
    },
    dispose() {
      inner.dispose();
      reset();
    },
    afterSync(world, state, localId, self, cmd) {
      inner.afterSync(world, state, localId, self, cmd);
      if (self === undefined || world === undefined) {
        reset();
        return;
      }
      const t = now();
      const dt = lastT < 0 ? 0 : Math.min(DT_MAX, Math.max(0, t - lastT));
      lastT = t;
      const onFoot = self.ride.phase === FOOT;
      // A few seconds into play on foot the session is running and the opening has handed over: the talk table's fetch begins (once, in an idle moment).
      if (!tableAsked && onFoot && (playedFor += dt) >= TALK_TABLE_AFTER) {
        tableAsked = true;
        loadTalkTable();
      }
      const inRoomNow = isInRoom(self.inside) ? self.inside.place : 0;
      if (inRoomNow !== roomId) {
        roomId = inRoomNow;
        bought = false;
      }
      if (self.inside.phase === BUYING && self.order.item >= 0) bought = true;
      const rainNow = host.appliedWeather.rain;
      stepSoak(soak, rainNow, !isInRoom(self.inside), onFoot, dt);
      const drinks = drinksNow(self.needs, state.tick);
      const me = TALK_FEED.me;
      me.onFoot = onFoot;
      me.inRoom = onFoot && self.inside.phase === INSIDE ? self.inside.place : 0;
      me.rain = rainNow >= RAIN_AT;
      me.soaked = soakOf(soak);
      me.drunk = drinks >= 6 ? 2 : drinks >= 4 ? 1 : 0;
      me.torch = HAND_SWITCH.on;
      me.bought = bought;
      TALK_FEED.aimYaw = self.yaw;
      TALK_FEED.aimPitch = self.pitch;
      TALK_FEED.seed = world.forest.seed;

      // The click: the interact button's rising edge while the line says "Click to talk" (and not within a second of the last).
      const down = cmd === null ? wasDown : takenByTalk || (cmd.buttons & INTERACT_BIT) !== 0;
      const pressed = down && !wasDown;
      wasDown = down;
      if (pressed && t >= lockedUntil && TALK_FEED.target >= 0 && TALK_FEED.line === TALK && doorLine(self, world.forest.seed, state.players.values()) === TALK) {
        TALK_FEED.request = TALK_FEED.target;
        lockedUntil = t + LOCKOUT;
      }

      // The answer the people's hook left, begun 2 s after the person's line.
      if (TALK_FEED.reply !== null) {
        reply = { text: TALK_FEED.reply, from: t + REPLY_AFTER, to: t + REPLY_AFTER + REPLY_FOR, room: self.inside.place, x: TALK_FEED.replyX, z: TALK_FEED.replyZ, drunk: me.drunk > 0 };
        TALK_FEED.reply = null;
      }
      if (reply !== null) {
        if (t >= reply.to || (isInRoom(self.inside) ? self.inside.place : 0) !== reply.room || !onFoot) reply = null;
        else if (t >= reply.from) {
          const dx = self.pos.x - reply.x;
          const dz = self.pos.z - reply.z;
          if (dx * dx + dz * dz > REPLY_NEAR * REPLY_NEAR) reply = null;
          else host.hud.setHeard(reply.text, reply.drunk);
        }
      }
    },
  };
}
