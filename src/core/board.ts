import { type Rng, randInt } from './rng';
import { type Board, EMPTY, type FallMove, type GameEvent, type Pos, type SpawnItem } from './types';

const idx = (b: Board, r: number, c: number) => r * b.cols + c;
export const getCell = (b: Board, p: Pos) => b.cells[idx(b, p.r, p.c)];
const setCell = (b: Board, p: Pos, v: number) => {
  b.cells[idx(b, p.r, p.c)] = v;
};

/** 创建棋盘:开局没有现成的三连,且至少有一步可走。 */
export function createBoard(rng: Rng, rows: number, cols: number, types: number): Board {
  for (;;) {
    const b: Board = { rows, cols, types, cells: new Array(rows * cols).fill(EMPTY) };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bad = new Set<number>();
        if (c >= 2 && b.cells[idx(b, r, c - 1)] === b.cells[idx(b, r, c - 2)]) bad.add(b.cells[idx(b, r, c - 1)]);
        if (r >= 2 && b.cells[idx(b, r - 1, c)] === b.cells[idx(b, r - 2, c)]) bad.add(b.cells[idx(b, r - 1, c)]);
        let t = randInt(rng, types);
        while (bad.has(t)) t = (t + 1) % types;
        b.cells[idx(b, r, c)] = t;
      }
    }
    if (hasMoves(b)) return b;
  }
}

/** 找出所有横竖 ≥3 连,把相连的同色连线合并成一组(L/T 形算一组)。 */
export function findMatches(b: Board): { cells: Pos[]; type: number }[] {
  const mark = new Array<boolean>(b.cells.length).fill(false);
  for (let r = 0; r < b.rows; r++) {
    let c = 0;
    while (c < b.cols) {
      const t = b.cells[idx(b, r, c)];
      let e = c + 1;
      while (t !== EMPTY && e < b.cols && b.cells[idx(b, r, e)] === t) e++;
      if (t !== EMPTY && e - c >= 3) for (let k = c; k < e; k++) mark[idx(b, r, k)] = true;
      c = e;
    }
  }
  for (let c = 0; c < b.cols; c++) {
    let r = 0;
    while (r < b.rows) {
      const t = b.cells[idx(b, r, c)];
      let e = r + 1;
      while (t !== EMPTY && e < b.rows && b.cells[idx(b, e, c)] === t) e++;
      if (t !== EMPTY && e - r >= 3) for (let k = r; k < e; k++) mark[idx(b, k, c)] = true;
      r = e;
    }
  }
  // 洪水填充:相邻且同色的标记格归为一组
  const seen = new Array<boolean>(b.cells.length).fill(false);
  const groups: { cells: Pos[]; type: number }[] = [];
  for (let i = 0; i < mark.length; i++) {
    if (!mark[i] || seen[i]) continue;
    const type = b.cells[i];
    const stack = [i];
    seen[i] = true;
    const cells: Pos[] = [];
    while (stack.length) {
      const k = stack.pop()!;
      const r = Math.floor(k / b.cols);
      const c = k % b.cols;
      cells.push({ r, c });
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= b.rows || nc >= b.cols) continue;
        const n = idx(b, nr, nc);
        if (mark[n] && !seen[n] && b.cells[n] === type) {
          seen[n] = true;
          stack.push(n);
        }
      }
    }
    groups.push({ cells, type });
  }
  return groups;
}

export const areAdjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

function swapCells(b: Board, x: Pos, y: Pos) {
  const t = getCell(b, x);
  setCell(b, x, getCell(b, y));
  setCell(b, y, t);
}

/** 这一换会不会形成消除(不改动棋盘)。 */
export function isValidSwap(b: Board, x: Pos, y: Pos): boolean {
  if (!areAdjacent(x, y)) return false;
  if (getCell(b, x) === getCell(b, y)) return false;
  swapCells(b, x, y);
  const ok = findMatches(b).length > 0;
  swapCells(b, x, y);
  return ok;
}

export function findHint(b: Board): [Pos, Pos] | null {
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const p = { r, c };
      for (const q of [{ r, c: c + 1 }, { r: r + 1, c }]) {
        if (q.r < b.rows && q.c < b.cols && isValidSwap(b, p, q)) return [p, q];
      }
    }
  }
  return null;
}

export const hasMoves = (b: Board) => findHint(b) !== null;

/** 重新洗牌,直到没有现成三连且至少有一步可走。 */
export function shuffleUntilPlayable(b: Board, rng: Rng): void {
  for (let tries = 0; tries < 200; tries++) {
    for (let i = b.cells.length - 1; i > 0; i--) {
      const j = randInt(rng, i + 1);
      [b.cells[i], b.cells[j]] = [b.cells[j], b.cells[i]];
    }
    if (findMatches(b).length === 0 && hasMoves(b)) return;
  }
  // 洗牌实在不行就整盘重造
  b.cells = createBoard(rng, b.rows, b.cols, b.types).cells;
}

/** 下落并补充。返回哪些宝石落了几格、哪些是新生成的。 */
export function collapse(b: Board, rng: Rng): { moves: FallMove[]; spawns: SpawnItem[] } {
  const moves: FallMove[] = [];
  const spawns: SpawnItem[] = [];
  for (let c = 0; c < b.cols; c++) {
    let write = b.rows - 1;
    for (let r = b.rows - 1; r >= 0; r--) {
      const v = b.cells[idx(b, r, c)];
      if (v === EMPTY) continue;
      if (r !== write) {
        b.cells[idx(b, write, c)] = v;
        b.cells[idx(b, r, c)] = EMPTY;
        moves.push({ from: { r, c }, to: { r: write, c } });
      }
      write--;
    }
    const n = write + 1; // 顶部空格数
    for (let r = write; r >= 0; r--) {
      const t = randInt(rng, b.types);
      b.cells[idx(b, r, c)] = t;
      spawns.push({ pos: { r, c }, type: t, drop: n });
    }
  }
  return { moves, spawns };
}

/**
 * 玩家交换两格。会修改棋盘,返回完整事件流:
 * swap → (match → fall → spawn)×连锁 → 可选 shuffle。
 * 非法交换只返回 invalid-swap,棋盘不变。
 */
export function playMove(b: Board, x: Pos, y: Pos, rng: Rng): GameEvent[] {
  if (!isValidSwap(b, x, y)) return [{ kind: 'invalid-swap', a: x, b: y }];
  const events: GameEvent[] = [{ kind: 'swap', a: x, b: y }];
  swapCells(b, x, y);
  let combo = 0;
  for (;;) {
    const groups = findMatches(b);
    if (groups.length === 0) break;
    combo++;
    for (const g of groups) {
      events.push({ kind: 'match', cells: g.cells, type: g.type, combo, points: g.cells.length * 10 * combo });
      for (const p of g.cells) setCell(b, p, EMPTY);
    }
    const { moves, spawns } = collapse(b, rng);
    if (moves.length) events.push({ kind: 'fall', moves });
    if (spawns.length) events.push({ kind: 'spawn', items: spawns });
  }
  if (!hasMoves(b)) {
    shuffleUntilPlayable(b, rng);
    events.push({ kind: 'shuffle', cells: [...b.cells] });
  }
  return events;
}
