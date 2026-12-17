// The final phrase resolves the piano call from the walk. Keep its source
// on the game's master through the card, after the walk's effects stop.
const homeTheme = new URL("../../assets/audio/ascent.home.mp3",import.meta.url).href;

export class HomeScore {
  private buffer?: AudioBuffer;
  private source?: AudioBufferSourceNode;
  private output?: GainNode;

  async prepare(master: AudioNode, signal: AbortSignal) {
    try {
      const response = await fetch(homeTheme, { signal });
      if (!response.ok) return;
      const buffer = await master.context.decodeAudioData(await response.arrayBuffer());
      if (signal.aborted) return;
      this.buffer = buffer;
      this.output = master.context.createGain();
      this.output.connect(master);
    } catch {
      // A missing recording leaves the walk's live chords available.
    }
  }

  play(seconds: number): boolean {
    if (!this.buffer || !this.output) return false;
    if (this.source) return true;
    const ctx = this.output.context;
    const source = this.source = ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.output);
    this.output.gain.cancelScheduledValues(ctx.currentTime);
    this.output.gain.setValueAtTime(0,ctx.currentTime);
    this.output.gain.linearRampToValueAtTime(1,ctx.currentTime+.08);
    source.start(ctx.currentTime,seconds);
    return true;
  }

  pause() {
    if (!this.source || !this.output) return;
    const now = this.output.context.currentTime;
    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setTargetAtTime(0,now,.012);
    this.source.stop(now+.06);
    delete this.source;
  }

  end(card: boolean) {
    const output = this.output, source = this.source;
    if (card && source && output) {
      const now = output.context.currentTime;
      output.gain.setValueAtTime(1, now+4.25);
      output.gain.linearRampToValueAtTime(0, now+7.35);
      source.stop(now+7.4);
      source.onended = () => output.disconnect();
    } else {
      source?.stop();
      output?.disconnect();
    }
    delete this.buffer;
    delete this.source;
    delete this.output;
  }
}
