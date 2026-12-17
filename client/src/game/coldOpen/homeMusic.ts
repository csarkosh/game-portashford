import type { WalkHome } from "./walkHome.js";
import { distance } from "./hunt.js";

const takes = import.meta.glob("../../../assets/audio/walk.thoughts.mp3", { query: "?url", import: "default", eager: true });
export const recording = Object.values(takes)[0] as string | undefined;
export { THOUGHTS } from "./words.js";

export const HOMECOMING = [10,11,12,19,13] as const;

// Offset and length in the shared performance, in caption order.
export const CUES = [
  [0.0, 6.292],
  [6.512, 3.782],
  [10.514, 3.0212],
  [13.7552, 3.3512],
  [17.3264, 3.6962],
  [21.2426, 3.5412],
  [25.0037, 4.8612],
  [30.0849, 4.001],
  [34.3059, 3.231],
  [37.7569, 3.686],
  [41.6629, 5.297],
  [47.1799, 4.817],
  [52.2168, 2.867],
  [55.3039, 3.927],
  [59.4509, 4.5462],
  [64.2171, 3.938],
  [68.3751, 3.257],
  [71.852, 4.5212],
  [76.5932, 3.7612],
  [80.5744, 5.4645],
  [86.2589, 4.782],
  [91.2609, 3.3812],
  [94.8621, 2.971]
] as const;

// A single felt key calls up a sixth. A lower voice starts answering it
// across town. Only at the table do the two phrases land on the same chord.
const call = [64,73,71,64,66,73,71,68];
const answer = [57,61,59,56,54,61,59,57];
const intervals = [1.35,2.6,6.8,2.1,7.5,1.9,3.2,8.6];

export class HomeMusic {
  private bus?: GainNode;
  private room?: DelayNode;
  private voice?: AudioBuffer;
  private line: AudioBufferSourceNode | null = null;
  private gone = false;
  private enabled = false;
  private last = -1;
  private offset = 0;
  private start = 0;
  private next = 0;
  private beat = 0;
  private foot = 0;
  private alert = false;
  private arrival = 0;
  private sweep = false;
  private warningKind="";
  private brownout=false;
  private pulse = 0;
  private latched = false;
  private lamp = -1;
  private load = new AbortController();

  constructor(private readonly score?: import("../../ascent/homeScore.js").HomeScore) {
    if (recording) void fetch(recording, { signal: this.load.signal })
      .then(r => r.arrayBuffer()).then(bytes => {
        if (this.gone) return;
        this.bytes = bytes;
        this.decode();
      }).catch(() => undefined);
  }

  private bytes?: ArrayBuffer;
  private decode(): void {
    if (!this.bytes || !this.bus) return;
    void this.bus.context.decodeAudioData(this.bytes).then(buffer => {
      if (!this.gone) this.voice = buffer;
    }).catch(() => undefined);
    delete this.bytes;
  }

  private connect(master: AudioNode): void {
    const ctx = master.context;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(master);
    void this.score?.prepare(master, this.load.signal);
    this.room = ctx.createDelay();
    this.room.delayTime.value = .276;
    const returnGain = ctx.createGain();
    returnGain.gain.value = .22;
    this.room.connect(returnGain).connect(this.room);
    returnGain.connect(this.bus);
    this.decode();
  }

  private note(midi: number, duration: number, level: number, pan: number, attack = .025, soft = false): void {
    if (!this.bus || !this.room) return;
    const ctx = this.bus.context, now = ctx.currentTime;
    const place = ctx.createStereoPanner();
    place.pan.value = pan;
    place.connect(this.bus);
    place.connect(this.room);
    // A soft hammer and two slightly detuned strings, or a slow breath behind them.
    const partials = soft ? [1, 1.003, 2] : [1, 2.006, 3.021];
    partials.forEach((ratio, i) => {
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      const end = duration / (soft ? 1 : 1 + i * .75);
      tone.frequency.value = 440 * 2 ** ((midi - 69) / 12) * ratio;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level / (1 + i * 2), now + attack);
      gain.gain.exponentialRampToValueAtTime(.00001, now + end);
      tone.connect(gain).connect(place);
      tone.start(now);
      tone.stop(now + end + .02);
      tone.onended = () => {
        tone.disconnect();
        gain.disconnect();
        if (i === 0) place.disconnect();
      };
    });
  }

  // The warnings share the score's room tail, with a gentler attack
  // and 4 dB less level than the original cues.
  private warning(midi: number, duration: number, level: number, pan: number, attack: number): void {
    this.note(midi, duration, level * .63, pan, Math.max(.025, attack));
  }

  private cut(): void {
    if (!this.line) return;
    this.offset += this.line.context.currentTime - this.start;
    this.line.stop();
    this.line.disconnect();
    this.line = null;
  }

  private say(id: number): void {
    if (id !== this.last) {
      this.cut();
      this.last = id;
      this.offset = 0;
    }
    if (id < 0 || !this.voice || !this.bus || this.line || this.offset >= CUES[id]![1]) return;
    const ctx = this.bus.context;
    const line = this.line = ctx.createBufferSource();
    line.buffer = this.voice;
    const gain = ctx.createGain();
    gain.gain.value = .79;
    line.connect(gain);
    gain.connect(this.bus);
    this.start = ctx.currentTime;
    const [start, duration] = CUES[id]!;
    line.start(this.start, start + this.offset, duration - this.offset);
  }

  frame(master: AudioNode | null, walk: WalkHome, dt: number, id: number, inside: number): void {
    if (!master || this.gone) return;
    if (!this.bus) this.connect(master);
    const active = dt > 0;
    if (this.enabled !== active) {
      this.enabled = active;
      this.bus!.gain.setTargetAtTime(active ? 1 : 0, master.context.currentTime, .025);
    }
    if (!active) { this.cut(); this.score?.pause(); return; }
    this.say(walk.frozen ? -1 : id);
    if (walk.frozen) return;
    if (walk.won) {
      if (this.score?.play(inside)) return;
      if (this.arrival === 0) {
        this.note(33,.55,.135,0,.008);
        this.note(47,.33,.09,.05,.009);
      }
      if (!this.latched && inside > .34) {
        this.latched = true;
        this.note(68,.105,.055,.25,.004);
        this.note(83,.085,.022,.3,.003);
      }
      const chords = [[45,52,61,64,71],[50,57,61,66],[45,52,61,64,69]];
      if (this.arrival < 3 && inside >= this.arrival * 4.15) {
        const chord = chords[this.arrival++]!;
        chord.forEach((pitch,i) => this.note(pitch,10,.043,(i-2)*.31,.72,true));
        this.note(chord.at(-1)!,6,.047,.17);
      }
      if (this.arrival === 3 && inside >= 17.5) {
        this.arrival++;
        this.note(45,8,.044,-.35,.5,true);
        this.note(61,6,.043,.35,.7,true);
        this.note(69,6,.037,0);
      }
      if (this.arrival === 4 && inside >= 21) {
        this.arrival++;
        [45,52,61,64,69].forEach((pitch,i) => this.note(pitch,7,.032,(i-2)*.27,.6,true));
      }
      return;
    }

    const cue=walk.night?.closing?"fog":walk.encounter;
    if(cue!==this.warningKind) {
      this.warningKind=cue;
      if(cue==="listen" || cue==="detour") {
        this.warning(53,2.5,.036,-.72,.31);
        this.warning(54,2.9,.029,.72,.53);
      } else if(cue==="fog") this.warning(30,3.1,.072,0,.42);
    }
    const outage=(walk.night?.dark ?? 0)>.15;
    if(outage && !this.brownout) this.warning(28,3,.049,-.3,.4);
    this.brownout=outage;
    const sweep = !!walk.cross?.warning && walk.cross.ahead > 0 && walk.cross.ahead < 16;
    if (sweep && !this.sweep) this.warning(75,.82,.033,0,.10);
    if (this.sweep && walk.cross?.clear) this.warning(64,1.6,.034,0,.06);
    this.sweep = sweep;
    this.pulse -= dt;
    if (walk.fog > .25 && this.pulse <= 0) {
      this.pulse = .87 - walk.fog*.58;
      this.warning(34,.49,.14*walk.fog,0,.025);
    }
    const h = walk.hunt;
    const watching = walk.red || h.noise > 2.7;
    if (watching && !this.alert) this.warning(85,1.9,.027,.28,.16);
    this.alert = watching;
    const body=h.body ?? walk.night?.patrolling;
    if (body) {
      this.foot -= dt;
      if (this.foot <= 0) {
        const eye = walk.stage.eye, p = body;
        const gap = distance(eye,p);
        const pan = Math.sin(Math.atan2(p.x-eye.x,p.z-eye.z) - walk.yaw);
        this.foot = h.phase === "searching" ? 1.25 : .43 + .008 * gap;
        this.warning(29,.86,.078 / (1 + gap * .055),pan,.06);
        this.warning(42,.33,.043 / (1 + gap * .05),pan,.04);
      }
      return;
    }
    if (walk.lamp >= 0 && this.lamp !== walk.lamp) {
      this.lamp = walk.lamp;
      this.note(57,8,.048,-.42,.48,true);
      this.note(64,7,.039,.33,.39,true);
    }
    this.next -= dt;
    if (this.next > 0) return;
    const step = this.beat++ % call.length;
    this.next = intervals[step]!;
    this.note(call[step]!,6,.042,-.23);
    if (walk.progress > .28 || walk.lamp >= 0) this.note(answer[step]!,10,.034,.4,1.1,true);
    if (walk.progress > .58 && step % 2 === 0) this.note(45,12,.03,-.43,1.6,true);
  }

  dispose(card = false): void {
    if (this.gone) return;
    this.score?.end(card);
    this.gone = true;
    this.load.abort();
    this.cut();
    this.room?.disconnect();
    this.bus?.disconnect();
  }
}
