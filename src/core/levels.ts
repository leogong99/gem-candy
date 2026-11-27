import type { Goal, LevelConfig } from './game';
import type { ShapeName } from './shapes';

/**
 * 基准:随机走合法步的机器人,在各形状/颜色数下平均每步的得分和消除数(scripts/sim.ts 测得)。
 * 关卡目标 = 基准 × 步数 × 难度系数,系数随关卡数上升,所以每一局都比上一局难。
 */
const BASE: Record<ShapeName, Record<4 | 5 | 6, { score: number; cleared: number }>> = {
  square: { 4: { score: 348, cleared: 14.0 }, 5: { score: 129, cleared: 7.2 }, 6: { score: 81, cleared: 5.2 } },
  small: { 4: { score: 175, cleared: 8.8 }, 5: { score: 87, cleared: 5.5 }, 6: { score: 65, cleared: 4.6 } },
  tall: { 4: { score: 352, cleared: 13.8 }, 5: { score: 130, cleared: 7.2 }, 6: { score: 77, cleared: 5.2 } },
  octagon: { 4: { score: 277, cleared: 12.0 }, 5: { score: 104, cleared: 6.2 }, 6: { score: 74, cleared: 5.1 } },
  heart: { 4: { score: 147, cleared: 7.7 }, 5: { score: 76, cleared: 5.1 }, 6: { score: 55, cleared: 4.2 } },
  diamond: { 4: { score: 201, cleared: 9.6 }, 5: { score: 101, cleared: 6.0 }, 6: { score: 62, cleared: 4.6 } },
  cross: { 4: { score: 168, cleared: 8.5 }, 5: { score: 86, cleared: 5.6 }, 6: { score: 61, cleared: 4.5 } },
  pyramid: { 4: { score: 138, cleared: 7.6 }, 5: { score: 78, cleared: 5.2 }, 6: { score: 54, cleared: 4.2 } },
};

/** 形状轮换顺序:先小后大,再各种花样。 */
const SHAPE_CYCLE: ShapeName[] = ['small', 'square', 'heart', 'diamond', 'octagon', 'cross', 'tall', 'pyramid'];

const round5 = (x: number) => Math.max(5, Math.round(x / 5) * 5);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** 难度:1 关约 0,41 关起为 1。 */
export const difficulty = (n: number) => clamp((n - 1) / 40, 0, 1);

/** 颜色越多越难:前 2 关 4 色,之后 5 色,17 关起 6 色。 */
export const typesFor = (n: number): 4 | 5 | 6 => (n <= 2 ? 4 : n <= 16 ? 5 : 6);

export const shapeFor = (n: number): ShapeName => SHAPE_CYCLE[(n - 1) % SHAPE_CYCLE.length];

/** 每 4 关有一关限时,其余限步。 */
export const isTimed = (n: number) => n >= 4 && n % 4 === 0;

export function getLevel(n: number): LevelConfig {
  const d = difficulty(n);
  const shape = shapeFor(n);
  const types = typesFor(n);
  const base = BASE[shape][types];
  // 相当于多少步;限时关把它换算成秒
  const moves = Math.round(clamp(26 - n * 0.25, 16, 26));
  // 目标相对基准的倍数:0.55 → 1.55(40 关),之后继续缓慢上升,封顶 2.2
  const factor = Math.min(2.2, 0.55 + d + 0.01 * Math.max(0, n - 41));
  const limit = isTimed(n)
    ? { kind: 'time' as const, value: Math.round(moves * (2.8 - 0.8 * d)) }
    : { kind: 'moves' as const, value: moves };

  const scoreGoal = (): Goal => ({ kind: 'score', target: round5(base.score * moves * factor) });
  const clearGoal = (): Goal => ({
    kind: 'clear',
    type: (n * 7) % types,
    target: Math.max(8, Math.round((moves * base.cleared * factor) / types)),
  });
  const makeGoal = (): Goal => ({ kind: 'make', target: 2 + Math.min(6, Math.floor(n / 5)) });

  let goals: Goal[];
  switch (n % 4) {
    case 1:
      goals = [scoreGoal()];
      break;
    case 2:
      goals = [clearGoal()];
      break;
    case 3:
      goals = n >= 3 ? [makeGoal()] : [scoreGoal()];
      break;
    default:
      goals = [scoreGoal(), clearGoal()];
  }
  return { id: n, seed: n * 7919 + 13, shape, types, limit, goals };
}
