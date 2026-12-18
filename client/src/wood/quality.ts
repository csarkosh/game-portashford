// Hysteresis avoids reallocating render targets on individual stalls.
// Use real animation intervals only for image quality, never for game rules.
export class Resolution {
  level = 0;
  private elapsed = 0;
  private samples = 0;
  private steady = 0;
  get scale() {
    return [1, 0.86, 0.73, 0.62, 0.53][this.level]!;
  }
  consider(dt: number) {
    if (dt <= 0 || dt >= 0.1) return false;
    this.elapsed += dt;
    this.samples++;
    if (this.elapsed < 0.72) return false;
    const interval = this.elapsed / this.samples;
    this.elapsed = this.samples = 0;
    const previous = this.level;
    const target = 1 / 60;
    if (interval > target * 1.065) {
      this.level = Math.min(4, this.level + (interval > target * 1.55 ? 2 : 1));
      this.steady = 0;
    } else if (interval < target * 1.01) {
      if (++this.steady >= 10) {
        this.level = Math.max(0, this.level - 1);
        this.steady = 0;
      }
    } else this.steady = 0;
    return this.level !== previous;
  }
}
