/** 用 WebAudio 合成音效,不需要音频文件。浏览器要求先有用户操作,首次点击时 unlock。 */
let ctx: AudioContext | null = null;
let enabled = true;

/** 声音开关:关掉时挂起音频上下文,所有音效(都走 tone)自然静音。 */
export function setSoundEnabled(on: boolean) {
  enabled = on;
  if (!ctx) return;
  if (on) void ctx.resume();
  else void ctx.suspend();
}

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (enabled && ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

// 五声音阶,连锁越多音越高
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98];

export const sfx = {
  select: () => tone(740, 0.08, 'sine', 0.12),
  swap: () => tone(380, 0.12, 'triangle', 0.14, 620),
  invalid: () => {
    tone(220, 0.16, 'sawtooth', 0.09, 150);
    tone(200, 0.16, 'sawtooth', 0.07, 130, 0.12);
  },
  match(combo: number, size: number) {
    const i = Math.min(SCALE.length - 1, combo - 1 + (size >= 4 ? 1 : 0));
    const f = SCALE[i];
    tone(f, 0.28, 'sine', 0.2);
    tone(f * 1.5, 0.22, 'triangle', 0.1, undefined, 0.03);
    tone(f * 2, 0.18, 'sine', 0.07, undefined, 0.06);
    if (size >= 4) tone(f * 2.5, 0.3, 'sine', 0.08, undefined, 0.1);
  },
  create: () => {
    tone(880, 0.16, 'sine', 0.16, 1760);
    tone(1320, 0.3, 'triangle', 0.1, undefined, 0.08);
    tone(1760, 0.35, 'sine', 0.08, undefined, 0.16);
  },
  /** 条纹球:一道由低到高的嗖声 */
  stripe: () => {
    tone(180, 0.35, 'sawtooth', 0.09, 1400);
    tone(360, 0.35, 'triangle', 0.08, 2200, 0.03);
  },
  /** 爆破球:低沉的"咚"加一声下行的爆裂 */
  burst: () => {
    tone(110, 0.4, 'sine', 0.2, 45);
    tone(520, 0.25, 'sawtooth', 0.08, 120);
    tone(1040, 0.18, 'triangle', 0.05, 300, 0.02);
  },
  /** 彩色球:上行琶音加闪烁 */
  rainbow: () => {
    SCALE.forEach((f, i) => tone(f, 0.22, 'sine', 0.12, undefined, i * 0.045));
    tone(120, 0.5, 'sawtooth', 0.09, 900);
    tone(2093, 0.4, 'triangle', 0.06, undefined, 0.35);
  },
  win: () => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      tone(f, 0.4, 'triangle', 0.14, undefined, i * 0.11);
      tone(f * 2, 0.3, 'sine', 0.06, undefined, i * 0.11 + 0.02);
    });
  },
  lose: () => {
    tone(392, 0.35, 'triangle', 0.13, 330);
    tone(330, 0.35, 'triangle', 0.13, 262, 0.22);
    tone(262, 0.6, 'triangle', 0.13, 196, 0.44);
  },
  tick: () => tone(1000, 0.05, 'square', 0.04),
  /** 冰壳裂开:短促清脆的"咔" */
  iceHit: () => {
    tone(2400, 0.06, 'square', 0.05, 1300);
    tone(1700, 0.1, 'triangle', 0.07, 900, 0.02);
  },
  /** 冰壳碎裂:玻璃一样的叮铃 */
  iceBreak: () => {
    [2093, 2637, 3136, 3951].forEach((f, i) => tone(f, 0.25, 'sine', 0.07, f * 0.8, i * 0.03));
    tone(900, 0.12, 'square', 0.04, 400);
  },
  monsterTick: (left: number) => {
    if (left <= 1) {
      tone(660, 0.08, 'square', 0.07);
      tone(660, 0.08, 'square', 0.07, undefined, 0.12);
    } else tone(440, 0.05, 'triangle', 0.05);
  },
  monsterHit: () => {
    tone(320, 0.2, 'sawtooth', 0.12, 110);
    tone(90, 0.16, 'square', 0.1, 60);
  },
  monsterDie: () => {
    tone(700, 0.5, 'square', 0.08, 120);
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, undefined, 0.2 + i * 0.07));
  },
  /** 怪物咆哮:低沉的锯齿波加一点失谐 */
  monsterRoar: () => {
    tone(95, 0.7, 'sawtooth', 0.16, 55);
    tone(101, 0.7, 'sawtooth', 0.12, 58);
    tone(48, 0.8, 'sine', 0.2, 35);
    tone(180, 0.35, 'square', 0.05, 90, 0.1);
  },
  starGet: () => {
    [988, 1319, 1568].forEach((f, i) => tone(f, 0.18, 'triangle', 0.1, undefined, i * 0.06));
  },
  defuse: () => {
    tone(600, 0.1, 'square', 0.07);
    tone(900, 0.16, 'triangle', 0.1, undefined, 0.09);
  },
  bombTick: (left: number) => {
    if (left <= 2) {
      tone(880, 0.07, 'square', 0.08);
      tone(880, 0.07, 'square', 0.08, undefined, 0.11);
    } else tone(520, 0.05, 'square', 0.05);
  },
  boom: () => {
    tone(70, 0.9, 'sawtooth', 0.22, 28);
    tone(200, 0.5, 'square', 0.12, 40);
    tone(40, 1, 'sine', 0.25, 25);
  },
  rockBreak: () => {
    tone(160, 0.14, 'square', 0.12, 60);
    tone(90, 0.2, 'sawtooth', 0.1, 40, 0.03);
    tone(420, 0.06, 'triangle', 0.07, 200, 0.06);
  },
  land: () => tone(140, 0.09, 'sine', 0.14, 80),
  shuffle: () => {
    for (let i = 0; i < 6; i++) tone(400 + i * 120, 0.12, 'triangle', 0.08, undefined, i * 0.05);
  },
};
