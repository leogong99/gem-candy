export type Ease = (t: number) => number;
export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inBack: (t: number) => 2.70158 * t * t * t - 1.70158 * t * t,
  outBack: (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  outBounce: (t: number) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};

interface Item {
  elapsed: number;
  delay: number;
  dur: number;
  fn: (t: number) => void;
  ease: Ease;
  done: () => void;
}

/** 极简补间引擎:add 返回 Promise,由渲染循环调用 update 驱动。 */
export class Tweens {
  private items: Item[] = [];
  add(dur: number, fn: (t: number) => void, e: Ease = ease.linear, delay = 0): Promise<void> {
    return new Promise((resolve) => {
      this.items.push({ elapsed: 0, delay, dur, fn, ease: e, done: resolve });
    });
  }
  wait(ms: number) {
    return this.add(ms, () => {});
  }
  update(dtMs: number) {
    for (const it of [...this.items]) {
      it.elapsed += dtMs;
      const local = it.elapsed - it.delay;
      if (local < 0) continue;
      const t = Math.min(1, local / it.dur);
      it.fn(it.ease(t));
      if (t >= 1) {
        this.items.splice(this.items.indexOf(it), 1);
        it.done();
      }
    }
  }
}
