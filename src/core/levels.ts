import type { Goal, LevelConfig } from './game';
import { BOSS_PLAN, type BossSpec } from './boss';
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

/** 冰封关的冰:数量随关卡增加,15 关后冰变成 3 层。 */
const iceFor = (n: number) => ({ count: Math.min(14, 4 + Math.floor(n / 6)), layers: n < 15 ? 2 : 3 });

/** 章末 Boss:每 10 关一个,三种打法按章节轮换。 */
export function bossSpecFor(n: number): BossSpec | undefined {
  if (n < 10 || n % 10 !== 0) return undefined;
  const chapter = n / 10;
  const kind = BOSS_PLAN[(chapter - 1) % BOSS_PLAN.length];
  const d = Math.min(1, (chapter - 1) / 8);
  if (kind === 'battle') return { kind, chapter, every: 4 };
  if (kind === 'feed') return { kind, chapter, every: 7, rounds: 3, need: 8 + Math.round(chapter * 0.8) };
  return { kind, chapter, every: 8, cage: 2 + (d > 0.5 ? 1 : 0) };
}

/** 开局最多送几颗特殊球:前 20 关不送,之后最多 2 颗,36 关起最多 3 颗,61 关起最多 4 颗。实际送几颗每局随机(1 到上限)。 */
export const startSpecialsFor = (n: number) => (n <= 20 ? 0 : n <= 35 ? 2 : n <= 60 ? 3 : 4);

export function getLevel(n: number): LevelConfig {
  const bossSpec = bossSpecFor(n);
  if (bossSpec) {
    const types = typesFor(n);
    const moves = bossSpec.kind === 'battle' ? 30 : bossSpec.kind === 'feed' ? 34 : 32;
    return {
      id: n,
      seed: n * 7919 + 13,
      shape: bossSpec.chapter % 2 ? 'square' : 'octagon',
      types,
      limit: { kind: 'moves', value: moves },
      goals: [{ kind: 'boss', target: 1 }],
      boss: bossSpec,
      startSpecials: startSpecialsFor(n),
    };
  }
  const d = difficulty(n);
  const shape = shapeFor(n);
  const types = typesFor(n);
  const base = BASE[shape][types];
  const kind = n % 6; // 目标轮换:1 得分,2 消色,3 打冰,4 得分+消色,5 合成,0 打冰+得分
  // 怪物关:7、13、19…要击败怪物;14、20、26… 怪物当障碍捣乱(不用打也行)
  const monsterGoal = n >= 7 && kind === 1;
  const monsterObstacle = n >= 14 && kind === 2;
  const monster = monsterGoal
    ? { hp: Math.min(8, 4 + Math.floor(n / 8)), every: Math.max(3, 6 - Math.floor(n / 12)) }
    : monsterObstacle
      ? { hp: 3, every: 5 }
      : undefined;
  // 石块关:12、24、36… 要敲碎石块(代替冰);10、16、22… 的得分+消色关里放几块石头当障碍
  const rockGoal = n >= 12 && n % 12 === 0;
  const rocks = rockGoal ? Math.min(10, 4 + Math.floor(n / 6)) : n >= 10 && kind === 4 && n % 2 === 0 ? 4 : undefined;
  // 炸弹关:16、22、28… 有炸弹(16、28… 两颗,22、34… 一颗),要在倒计时走完前拆掉
  const bombCount = n >= 16 && n % 6 === 4 ? (n % 12 === 4 ? 2 : 1) : 0;
  const bombs = bombCount ? { count: bombCount, fuse: bombCount === 2 ? 8 : 9 } : undefined;
  const stars = n >= 4 ? 2 + Math.floor(n / 15) : undefined;
  const hasIceGoal = !rockGoal && n >= 3 && (kind === 3 || kind === 0);
  const ice = hasIceGoal ? iceFor(n) : n >= 8 && n % 2 === 0 ? { count: 3, layers: 2 } : undefined; // 非冰关偶尔也有冰当障碍

  // 相当于多少步;限时关把它换算成秒。冰关要多打几次,步数给多一些
  let moves = Math.round(clamp(26 - n * 0.25, 16, 26));
  if (monsterGoal && monster) moves = Math.round((6 + monster.hp * 2.4) * (1 - 0.15 * d));
  if (hasIceGoal && ice) moves = Math.round(Math.min(40, 18 + ice.count * ice.layers * 0.8) * (1 - 0.25 * d));
  // 目标相对基准的倍数:0.55 → 1.55(40 关),之后继续缓慢上升,封顶 2.2
  if (rockGoal) moves = Math.round((20 + (rocks ?? 0)) * (1 - 0.2 * d));
  const factor = Math.min(2.2, 0.55 + d + 0.01 * Math.max(0, n - 41));
  const limit = isTimed(n)
    ? { kind: 'time' as const, value: Math.round(moves * (2.8 - 0.8 * d)) }
    : { kind: 'moves' as const, value: moves };

  const scoreGoal = (): Goal => ({ kind: 'score', target: round5(base.score * moves * factor * (hasIceGoal ? 0.6 : monsterGoal ? 0.45 : rockGoal ? 0.5 : 1)) });
  const clearGoal = (): Goal => ({
    kind: 'clear',
    type: (n * 7) % types,
    target: Math.max(8, Math.round((moves * base.cleared * factor) / types)),
  });
  const makeGoal = (): Goal => ({ kind: 'make', target: 2 + Math.min(6, Math.floor(n / 5)) });
  const iceGoal = (): Goal => ({ kind: 'ice', target: ice?.count ?? 0 });
  const monsterGoalObj = (): Goal => ({ kind: 'monster', target: 1 });

  let goals: Goal[];
  switch (kind) {
    case 1:
      goals = monsterGoal ? [monsterGoalObj(), scoreGoal()] : [scoreGoal()];
      break;
    case 2:
      goals = [clearGoal()];
      break;
    case 3:
      goals = n >= 3 ? [iceGoal()] : [scoreGoal()];
      break;
    case 4:
      goals = [scoreGoal(), clearGoal()];
      break;
    case 5:
      goals = [makeGoal()];
      break;
    default:
      goals = rockGoal ? [{ kind: 'rock', target: rocks ?? 0 }, scoreGoal()] : n >= 6 ? [iceGoal(), scoreGoal()] : [scoreGoal()];
  }
  if (bombCount) goals = [{ kind: 'bomb', target: bombCount }, ...goals];
  return { id: n, seed: n * 7919 + 13, shape, types, limit, goals, ice, rocks, stars, bombs, monster, startSpecials: startSpecialsFor(n) };
}
