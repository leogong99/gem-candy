import { findMatches } from './board';
import { type Rng, randInt } from './rng';
import { type Board, HOLE, type Pos, Special } from './types';

/**
 * 怪物:趴在棋盘一格上,管着周围 3×3。
 * 每走 every 步发作一次:把范围内的普通球换成别的颜色,然后跳到别处。
 * 在它的范围里消球会打伤它,血掉光就被击败。
 */
export interface Monster {
  pos: Pos;
  hp: number;
  maxHp: number;
  every: number;
  countdown: number;
  /** 警戒范围半径:普通怪物 1(3×3),Boss 2(5×5) */
  radius: number;
  boss?: boolean;
}

export const inArea = (m: Pos, p: Pos, radius = 1) => Math.abs(m.r - p.r) <= radius && Math.abs(m.c - p.c) <= radius;

/** 怪物范围内的可玩格。 */
export function monsterArea(b: Board, m: Pos, radius = 1): Pos[] {
  const out: Pos[] = [];
  for (let r = m.r - radius; r <= m.r + radius; r++) {
    for (let c = m.c - radius; c <= m.c + radius; c++) {
      if (r >= 0 && c >= 0 && r < b.rows && c < b.cols && b.cells[r * b.cols + c] !== HOLE) out.push({ r, c });
    }
  }
  return out;
}

/** 随机选一个可玩格当怪物的位置;avoid 给出时尽量离它远一点(跳走用)。 */
export function pickMonsterSpot(b: Board, rng: Rng, avoid?: Pos): Pos {
  const all: Pos[] = [];
  b.cells.forEach((v, i) => {
    if (v !== HOLE) all.push({ r: Math.floor(i / b.cols), c: i % b.cols });
  });
  const far = avoid ? all.filter((p) => Math.abs(p.r - avoid.r) + Math.abs(p.c - avoid.c) >= 3) : all;
  const pool = far.length ? far : all;
  return pool[randInt(rng, pool.length)];
}

/**
 * 搞乱范围内的普通球:每个换成另一种颜色。条纹球、彩色球、冰封球不受影响。
 * 尽量不让搞乱的结果直接凑成连线(否则怪物反而送分),试 12 次,实在不行就算了。
 */
export function scramble(b: Board, rng: Rng, m: Pos, radius = 1): { pos: Pos; type: number }[] {
  const cells = monsterArea(b, m, radius).filter((p) => {
    const i = p.r * b.cols + p.c;
    return b.cells[i] >= 0 && b.specials[i] === Special.None && b.ice[i] === 0;
  });
  const before = cells.map((p) => b.cells[p.r * b.cols + p.c]);
  let changed: { pos: Pos; type: number }[] = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    changed = cells.map((p, k) => ({ pos: p, type: (before[k] + 1 + randInt(rng, b.types - 1)) % b.types }));
    changed.forEach((x) => (b.cells[x.pos.r * b.cols + x.pos.c] = x.type));
    if (findMatches(b).length === 0) return changed;
  }
  return changed;
}
