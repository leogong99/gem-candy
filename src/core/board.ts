import { type Rng, randInt } from './rng';
import { type Board, EMPTY, type FallMove, type GameEvent, HOLE, type Pos, RAINBOW_TYPE, Special, type SpawnItem } from './types';

const idx = (b: Board, r: number, c: number) => r * b.cols + c;
export const getCell = (b: Board, p: Pos) => b.cells[idx(b, p.r, p.c)];
/** 这一格上有没有东西(不是空,也不是洞)。 */
export const isPresent = (v: number) => v !== EMPTY && v !== HOLE;

/** 每一列的可玩格必须连续(没有"洞下面还有格子"),这样重力和补充才简单。 */
export function columnSpan(b: Board, c: number): { top: number; bottom: number } | null {
  let top = -1;
  let bottom = -1;
  for (let r = 0; r < b.rows; r++) {
    if (b.cells[idx(b, r, c)] !== HOLE) {
      if (top < 0) top = r;
      bottom = r;
    }
  }
  if (top < 0) return null;
  for (let r = top; r <= bottom; r++) if (b.cells[idx(b, r, c)] === HOLE) throw new Error(`第 ${c} 列的可玩格不连续`);
  return { top, bottom };
}

/** 创建棋盘:开局没有现成的三连,且至少有一步可走。mask 为 false 的格子是洞(异形棋盘)。 */
export function createBoard(rng: Rng, rows: number, cols: number, types: number, mask?: boolean[]): Board {
  for (;;) {
    const b: Board = { rows, cols, types, cells: new Array(rows * cols).fill(EMPTY), specials: new Array(rows * cols).fill(0), ice: new Array(rows * cols).fill(0), star: new Array(rows * cols).fill(0), fuse: new Array(rows * cols).fill(0), rock: new Array(rows * cols).fill(0) };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (mask && !mask[r * cols + c]) {
          b.cells[idx(b, r, c)] = HOLE;
          continue;
        }
        const bad = new Set<number>();
        if (c >= 2 && b.cells[idx(b, r, c - 1)] === b.cells[idx(b, r, c - 2)]) bad.add(b.cells[idx(b, r, c - 1)]);
        if (r >= 2 && b.cells[idx(b, r - 1, c)] === b.cells[idx(b, r - 2, c)]) bad.add(b.cells[idx(b, r - 1, c)]);
        let t = randInt(rng, types);
        while (bad.has(t)) t = (t + 1) % types;
        b.cells[idx(b, r, c)] = t;
      }
    }
    for (let c = 0; c < cols; c++) columnSpan(b, c);
    if (hasMoves(b)) return b;
  }
}

export interface Run {
  cells: Pos[];
  dir: 'h' | 'v';
}
export interface MatchGroup {
  cells: Pos[];
  type: number;
  runs: Run[];
}

/** 找出所有横竖 ≥3 连,把相连的同色连线合并成一组(L/T 形算一组)。彩色球和空格不参与。 */
export function findMatches(b: Board): MatchGroup[] {
  const runs: Run[] = [];
  for (let r = 0; r < b.rows; r++) {
    let c = 0;
    while (c < b.cols) {
      const t = b.cells[idx(b, r, c)];
      let e = c + 1;
      while (t >= 0 && e < b.cols && b.cells[idx(b, r, e)] === t) e++;
      if (t >= 0 && e - c >= 3) runs.push({ dir: 'h', cells: Array.from({ length: e - c }, (_, k) => ({ r, c: c + k })) });
      c = e;
    }
  }
  for (let c = 0; c < b.cols; c++) {
    let r = 0;
    while (r < b.rows) {
      const t = b.cells[idx(b, r, c)];
      let e = r + 1;
      while (t >= 0 && e < b.rows && b.cells[idx(b, e, c)] === t) e++;
      if (t >= 0 && e - r >= 3) runs.push({ dir: 'v', cells: Array.from({ length: e - r }, (_, k) => ({ r: r + k, c })) });
      r = e;
    }
  }
  const mark = new Array<boolean>(b.cells.length).fill(false);
  for (const run of runs) for (const p of run.cells) mark[idx(b, p.r, p.c)] = true;
  // 洪水填充:相邻且同色的标记格归为一组
  const seen = new Array<boolean>(b.cells.length).fill(false);
  const groups: MatchGroup[] = [];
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
    const inGroup = new Set(cells.map((p) => idx(b, p.r, p.c)));
    groups.push({ cells, type, runs: runs.filter((run) => inGroup.has(idx(b, run.cells[0].r, run.cells[0].c)) && b.cells[idx(b, run.cells[0].r, run.cells[0].c)] === type) });
  }
  return groups;
}

export const areAdjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

function swapCells(b: Board, x: Pos, y: Pos) {
  const i = idx(b, x.r, x.c);
  const j = idx(b, y.r, y.c);
  [b.cells[i], b.cells[j]] = [b.cells[j], b.cells[i]];
  [b.specials[i], b.specials[j]] = [b.specials[j], b.specials[i]];
  [b.ice[i], b.ice[j]] = [b.ice[j], b.ice[i]];
  [b.star[i], b.star[j]] = [b.star[j], b.star[i]];
  [b.fuse[i], b.fuse[j]] = [b.fuse[j], b.fuse[i]];
  [b.rock[i], b.rock[j]] = [b.rock[j], b.rock[i]];
}

/** 能不能这样换:相邻,且(涉及彩色球,或换完能成三连)。条纹球和普通球一样,必须连成三个才能消。不改动棋盘。 */
export function isValidSwap(b: Board, x: Pos, y: Pos): boolean {
  const inside = (p: Pos) => p.r >= 0 && p.c >= 0 && p.r < b.rows && p.c < b.cols;
  if (!inside(x) || !inside(y)) return false; // 越界的格子 idx 会串到相邻行,球就被换到棋盘外面去了
  if (!areAdjacent(x, y)) return false;
  const i = idx(b, x.r, x.c);
  const j = idx(b, y.r, y.c);
  if (!isPresent(b.cells[i]) || !isPresent(b.cells[j])) return false;
  if (b.ice[i] > 0 || b.ice[j] > 0) return false; // 冰封的球动不了
  if (b.specials[i] === Special.Rainbow || b.specials[j] === Special.Rainbow) return true;
  if (isCharged(b.specials[i]) && isCharged(b.specials[j])) return true; // 两个条纹/爆破球互换:组合大招
  if (b.cells[i] === b.cells[j]) return false;
  swapCells(b, x, y);
  const ok = findMatches(b).length > 0;
  swapCells(b, x, y);
  return ok;
}

/** 一步棋值多少:两个条纹球互换(十字)最好,彩色球次之,碰到特殊球再次之,其余按普通走法。 */
function hintScore(b: Board, p: Pos, q: Pos): number {
  const sp = b.specials[idx(b, p.r, p.c)];
  const sq = b.specials[idx(b, q.r, q.c)];
  if (isCharged(sp) && isCharged(sq)) return 100;
  if (sp === Special.Rainbow || sq === Special.Rainbow) return 80;
  if (sp !== 0 || sq !== 0) return 40;
  return 1;
}

/** 提示:找一步可走的棋,优先推荐大招(条纹球十字、彩色球),其次是碰到特殊球的走法。 */
export function findHint(b: Board): [Pos, Pos] | null {
  let best: [Pos, Pos] | null = null;
  let bestScore = 0;
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const p = { r, c };
      for (const q of [{ r, c: c + 1 }, { r: r + 1, c }]) {
        if (q.r < b.rows && q.c < b.cols && isValidSwap(b, p, q)) {
          const sc = hintScore(b, p, q);
          if (sc > bestScore) {
            bestScore = sc;
            best = [p, q];
          }
        }
      }
    }
  }
  return best;
}

export const hasMoves = (b: Board) => findHint(b) !== null;

/** 重新洗牌(特殊球跟着宝石一起动,洞不动),直到没有现成三连且至少有一步可走。 */
export function shuffleUntilPlayable(b: Board, rng: Rng): void {
  const slots: number[] = [];
  b.cells.forEach((v, i) => {
    if (v !== HOLE) slots.push(i);
  });
  const swapSlots = (i: number, j: number) => {
    [b.cells[i], b.cells[j]] = [b.cells[j], b.cells[i]];
    [b.specials[i], b.specials[j]] = [b.specials[j], b.specials[i]];
    [b.ice[i], b.ice[j]] = [b.ice[j], b.ice[i]];
    [b.star[i], b.star[j]] = [b.star[j], b.star[i]];
    [b.fuse[i], b.fuse[j]] = [b.fuse[j], b.fuse[i]];
    [b.rock[i], b.rock[j]] = [b.rock[j], b.rock[i]];
  };
  for (let tries = 0; tries < 200; tries++) {
    for (let k = slots.length - 1; k > 0; k--) swapSlots(slots[k], slots[randInt(rng, k + 1)]);
    // 随机排完几乎必有三连:把连线里的球和别处的球互换,一点点修掉(球的总数和种类不变)
    for (let fix = 0; fix < 120; fix++) {
      const ms = findMatches(b);
      if (!ms.length) break;
      const cell = ms[0].cells[randInt(rng, ms[0].cells.length)];
      swapSlots(idx(b, cell.r, cell.c), slots[randInt(rng, slots.length)]);
    }
    if (findMatches(b).length === 0 && hasMoves(b)) return;
  }
  // 洗牌实在不行就整盘重造
  const fresh = createBoard(rng, b.rows, b.cols, b.types, b.cells.map((v) => v !== HOLE));
  b.cells = fresh.cells;
  b.specials = fresh.specials;
  b.ice = fresh.ice;
  b.star = fresh.star;
  b.fuse = fresh.fuse;
  b.rock = fresh.rock;
}

/** 下落并补充。特殊球跟着下落;每列只在自己的可玩区间内下落,新球从棋盘上方掉进来。 */
export function collapse(b: Board, rng: Rng): { moves: FallMove[]; spawns: SpawnItem[] } {
  const moves: FallMove[] = [];
  const spawns: SpawnItem[] = [];
  for (let c = 0; c < b.cols; c++) {
    const span = columnSpan(b, c);
    if (!span) continue;
    let write = span.bottom;
    for (let r = span.bottom; r >= span.top; r--) {
      const v = b.cells[idx(b, r, c)];
      if (v === EMPTY) continue;
      if (r !== write) {
        b.cells[idx(b, write, c)] = v;
        b.specials[idx(b, write, c)] = b.specials[idx(b, r, c)];
        b.ice[idx(b, write, c)] = b.ice[idx(b, r, c)];
        b.star[idx(b, write, c)] = b.star[idx(b, r, c)];
        b.fuse[idx(b, write, c)] = b.fuse[idx(b, r, c)];
        b.rock[idx(b, write, c)] = b.rock[idx(b, r, c)];
        b.cells[idx(b, r, c)] = EMPTY;
        b.specials[idx(b, r, c)] = 0;
        b.ice[idx(b, r, c)] = 0;
        b.star[idx(b, r, c)] = 0;
        b.fuse[idx(b, r, c)] = 0;
        b.rock[idx(b, r, c)] = 0;
        moves.push({ from: { r, c }, to: { r: write, c } });
      }
      write--;
    }
    const n = write - span.top + 1; // 区间顶部空格数
    for (let r = write; r >= span.top; r--) {
      const t = randInt(rng, b.types);
      b.cells[idx(b, r, c)] = t;
      b.specials[idx(b, r, c)] = 0;
      b.ice[idx(b, r, c)] = 0;
      b.star[idx(b, r, c)] = 0;
      b.fuse[idx(b, r, c)] = 0;
      b.rock[idx(b, r, c)] = 0;
      // 从整个棋盘上沿之外掉下来
      spawns.push({ pos: { r, c }, type: t, drop: n + span.top });
    }
  }
  return { moves, spawns };
}

interface Activation {
  origin: Pos;
  special: number;
  /** 彩色球清除的颜色;-1 表示全盘 */
  type: number;
  /** 同一个格子上允许再发动一次(条纹球互换的十字:横竖各一次) */
  force?: boolean;
  /** 爆破球的范围半径(默认 1 = 3×3;两个爆破球互换为 2 = 5×5) */
  radius?: number;
}

const isStripe = (s: number) => s === Special.StripeRow || s === Special.StripeCol;
/** 被清到时会自己发动的特殊球(条纹球、爆破球) */
const isCharged = (s: number) => isStripe(s) || s === Special.Burst;

/**
 * 一组连线要不要产出特殊球:
 * - 直线连 5 个以上:彩色球;
 * - L 形、T 形(两条线交叉):爆破球,清周围 3×3;
 * - 其他情况只要一组超过 3 个球(4 连等):条纹球。
 * 优先落在玩家刚交换的那格;没有交换格时,爆破球落在两条线的交叉处。
 */
function decideCreate(b: Board, g: MatchGroup, prefer: Pos[]): { pos: Pos; type: number; special: number } | null {
  let longest: Run | null = null;
  for (const run of g.runs) if (!longest || run.cells.length > longest.cells.length) longest = run;
  if (!longest) return null;
  const same = (p: Pos, q: Pos) => p.r === q.r && p.c === q.c;
  const free = (p: Pos) => b.ice[idx(b, p.r, p.c)] === 0; // 特殊球不能落在冰封的格子上
  const freeLongest = longest.cells.filter(free);
  const middle = freeLongest[Math.floor(freeLongest.length / 2)];

  if (longest.cells.length >= 5) {
    const pos = freeLongest.find((p) => prefer.some((q) => same(p, q))) ?? middle;
    return pos ? { pos, type: RAINBOW_TYPE, special: Special.Rainbow } : null;
  }
  if (g.cells.length < 4) return null;

  const freeCells = g.cells.filter(free);
  const crossing = freeCells.find((p) => g.runs.filter((run) => run.cells.some((q) => same(p, q))).length >= 2);
  // L 形、T 形(两条线交叉):爆破球,落在交叉处(或玩家刚换的那格)
  if (crossing) {
    const at = freeCells.find((p) => prefer.some((q) => same(p, q))) ?? crossing;
    return { pos: at, type: g.type, special: Special.Burst };
  }
  const pos = freeCells.find((p) => prefer.some((q) => same(p, q))) ?? middle;
  if (!pos) return null;
  // 横着的线清一整行,竖着的清一整列;L/T 形两条线一样长时清整行
  const dir = longest.cells.length >= 4 ? longest.dir : 'h';
  return { pos, type: g.type, special: dir === 'h' ? Special.StripeRow : Special.StripeCol };
}

/** 玩家这一换直接触发的特殊球:只有彩色球能靠交换发动,条纹球必须连成三个(换完之后的位置上)。 */
function forcedActivations(b: Board, x: Pos, y: Pos, events: GameEvent[]): Activation[] {
  const sx = b.specials[idx(b, x.r, x.c)];
  const sy = b.specials[idx(b, y.r, y.c)];
  if (sx === Special.Rainbow && sy === Special.Rainbow) return [{ origin: x, special: Special.Rainbow, type: -1 }];
  if (isCharged(sx) && isCharged(sy) && (sx === Special.Burst || sy === Special.Burst)) {
    b.specials[idx(b, x.r, x.c)] = 0;
    b.specials[idx(b, y.r, y.c)] = 0;
    // 爆破 + 爆破:5×5 大爆炸
    if (sx === Special.Burst && sy === Special.Burst) return [{ origin: y, special: Special.Burst, type: -1, radius: 2 }];
    // 爆破 + 条纹:横竖各三道(以落点为中心的 3 行 + 3 列)
    const out: Activation[] = [];
    for (let d = -1; d <= 1; d++) {
      if (y.r + d >= 0 && y.r + d < b.rows) out.push({ origin: { r: y.r + d, c: y.c }, special: Special.StripeRow, type: -1, force: true });
      if (y.c + d >= 0 && y.c + d < b.cols) out.push({ origin: { r: y.r, c: y.c + d }, special: Special.StripeCol, type: -1, force: true });
    }
    return out;
  }
  if (isStripe(sx) && isStripe(sy)) {
    // 两个条纹球互换:在交换后的落点同时放出横、竖两道,两个球自己都用掉
    b.specials[idx(b, x.r, x.c)] = 0;
    b.specials[idx(b, y.r, y.c)] = 0;
    return [
      { origin: y, special: Special.StripeRow, type: -1 },
      { origin: y, special: Special.StripeCol, type: -1, force: true },
    ];
  }
  // 彩色球 + 条纹球/爆破球:全盘同色的球先都变成条纹球(或爆破球),再一个一个发动
  if ((sx === Special.Rainbow && isCharged(sy)) || (sy === Special.Rainbow && isCharged(sx))) {
    const rb = sx === Special.Rainbow ? x : y;
    const st = sx === Special.Rainbow ? y : x;
    const type = getCell(b, st);
    const changed: { pos: Pos; special: number }[] = [];
    const stripes: Pos[] = [st];
    let n = 0;
    for (let i = 0; i < b.cells.length; i++) {
      if (b.cells[i] !== type || b.specials[i] !== Special.None || i === idx(b, st.r, st.c)) continue;
      const kind = b.specials[idx(b, st.r, st.c)];
      const sp = kind === Special.Burst ? Special.Burst : n++ % 2 === 0 ? Special.StripeRow : Special.StripeCol;
      b.specials[i] = sp;
      const pos = { r: Math.floor(i / b.cols), c: i % b.cols };
      changed.push({ pos, special: sp });
      stripes.push(pos);
    }
    events.push({ kind: 'convert', origin: rb, cells: changed });
    return [
      { origin: rb, special: Special.None, type: -1 },
      ...stripes.map((pos) => ({ origin: pos, special: b.specials[idx(b, pos.r, pos.c)], type: -1, force: true })),
    ];
  }
  if (sx === Special.Rainbow) return [{ origin: x, special: sx, type: getCell(b, y) }];
  if (sy === Special.Rainbow) return [{ origin: y, special: sy, type: getCell(b, x) }];
  return [];
}

/**
 * 玩家交换两格。会修改棋盘,返回完整事件流:
 * swap → (match → blast → fall → spawn)×连锁 → 可选 shuffle。
 * 非法交换只返回 invalid-swap,棋盘不变。
 */
export function playMove(b: Board, x: Pos, y: Pos, rng: Rng): GameEvent[] {
  if (!isValidSwap(b, x, y)) return [{ kind: 'invalid-swap', a: x, b: y }];
  const events: GameEvent[] = [{ kind: 'swap', a: x, b: y }];
  swapCells(b, x, y);
  resolve(b, rng, events, { x, y });
  return events;
}

/**
 * 结算棋盘:反复消除、下落、补充,直到没有连线;最后保证还有可走的步,没有就洗牌。
 * swap 是玩家刚做的交换(影响特殊球落点和彩色球发动);怪物搞乱棋盘后的结算传 null。
 */
export function resolve(b: Board, rng: Rng, events: GameEvent[], swap: { x: Pos; y: Pos } | null, forced: Activation[] = []): void {
  let combo = 0;
  let first = swap !== null;
  let pending = forced;
  for (;;) {
    const groups = findMatches(b);
    const queue: Activation[] = swap && first ? forcedActivations(b, swap.x, swap.y, events) : [...pending];
    pending = [];
    const prefer = swap && first ? [swap.x, swap.y] : [];
    first = false;
    if (groups.length === 0 && queue.length === 0) break;
    combo++;

    const evStart = events.length;
    const cleared = new Set<number>();
    const keep = new Set<number>(); // 本轮要变成特殊球的格子,不能被清掉
    // 冰:本轮每个冰封球被"打到"的次数。三消算一次,每个特殊球(包括被连锁二次触发的)扫过也各算一次
    const iceHits = new Map<number, number>();
    // 记一次命中;返回这一击之后冰壳是不是碎了(没有冰当然算碎)
    const hitIce = (i: number): boolean => {
      if (b.ice[i] <= 0) return true;
      const n = (iceHits.get(i) ?? 0) + 1;
      iceHits.set(i, n);
      return n >= b.ice[i];
    };
    const creates: { idx: number; type: number; special: number }[] = [];

    for (const g of groups) {
      const cr = decideCreate(b, g, prefer);
      let cells = g.cells;
      if (cr) {
        const ci = idx(b, cr.pos.r, cr.pos.c);
        keep.add(ci);
        creates.push({ idx: ci, type: cr.type, special: cr.special });
        if (isCharged(b.specials[ci]) && b.ice[ci] <= 1) queue.push({ origin: cr.pos, special: b.specials[ci], type: -1 });
        cells = g.cells.filter((p) => idx(b, p.r, p.c) !== ci);
      }
      for (const p of cells) {
        const i = idx(b, p.r, p.c);
        cleared.add(i);
        const broke = hitIce(i);
        if (isCharged(b.specials[i]) && broke) queue.push({ origin: p, special: b.specials[i], type: -1 });
      }
      events.push({ kind: 'match', cells, type: g.type, combo, points: cells.length * 10 * combo, create: cr ?? undefined });
    }

    // 特殊球发动,可连锁:被清到的条纹球也会发动
    const activated = new Set<number>();
    while (queue.length) {
      const a = queue.shift()!;
      const oi = idx(b, a.origin.r, a.origin.c);
      if (activated.has(oi) && !a.force) continue;
      activated.add(oi);
      const targets: number[] = [oi];
      if (a.special === Special.Rainbow) {
        for (let i = 0; i < b.cells.length; i++) if (isPresent(b.cells[i]) && (a.type < 0 || b.cells[i] === a.type)) targets.push(i);
      } else if (a.special === Special.None) {
        // 锤子:只砸这一格
      } else if (a.special === Special.Burst) {
        const rad = a.radius ?? 1;
        for (let r = Math.max(0, a.origin.r - rad); r <= Math.min(b.rows - 1, a.origin.r + rad); r++) {
          for (let c = Math.max(0, a.origin.c - rad); c <= Math.min(b.cols - 1, a.origin.c + rad); c++) targets.push(idx(b, r, c));
        }
      } else if (a.special === Special.StripeRow) {
        for (let c = 0; c < b.cols; c++) targets.push(idx(b, a.origin.r, c));
      } else {
        for (let r = 0; r < b.rows; r++) targets.push(idx(b, r, a.origin.c));
      }
      const swept = [...new Set(targets)].filter((i) => isPresent(b.cells[i]) && !keep.has(i));
      const fresh: number[] = [];
      for (const i of swept) {
        const first = !cleared.has(i);
        if (first) {
          fresh.push(i);
          cleared.add(i);
        } else if (i === oi || b.ice[i] <= 0 || (iceHits.get(i) ?? 0) >= b.ice[i]) {
          continue; // 本轮已经清过了,而且不是还没碎的冰封球:没什么可再算的
        }
        // 这一道扫荡打到了它:冰封的球掉一层冰,冰壳真碎了才算清掉
        const broke = hitIce(i);
        // 冰封的特殊球只有冰壳真正碎掉才发动;只是掉一层冰的话球还在,不发动
        if (isCharged(b.specials[i]) && !activated.has(i) && broke) {
          queue.push({ origin: { r: Math.floor(i / b.cols), c: i % b.cols }, special: b.specials[i], type: -1 });
        } else if (b.specials[i] === Special.Rainbow && !activated.has(i) && broke && b.cells[oi] >= 0) {
          // 彩色球被条纹球/爆破球扫到:发动,清掉全盘和"扫到它的那颗球"同色的球
          queue.push({ origin: { r: Math.floor(i / b.cols), c: i % b.cols }, special: Special.Rainbow, type: b.cells[oi] });
        }
      }
      events.push({
        kind: 'blast',
        origin: a.origin,
        special: a.special,
        type: a.type,
        cells: fresh.map((i) => ({ r: Math.floor(i / b.cols), c: i % b.cols })),
        types: fresh.map((i) => b.cells[i]),
        points: fresh.length * 10 * combo,
        combo,
      });
    }

    // 冰:被消到的冰封球掉一层;只有最后一层冰被打掉的那一次,球才真正消掉
    const hit = new Map<number, number>(); // 格子 → 剩余冰层
    const thaw = new Set<number>();
    for (const i of cleared) {
      if (b.ice[i] <= 0) continue;
      const n = iceHits.get(i) ?? 1;
      if (n >= b.ice[i]) {
        b.ice[i] = 0;
        thaw.add(i);
      } else {
        b.ice[i] -= n;
        hit.set(i, b.ice[i]);
      }
    }
    for (const i of hit.keys()) cleared.delete(i);
    for (let k = evStart; k < events.length; k++) {
      const e = events[k];
      if (e.kind !== 'match' && e.kind !== 'blast') continue;
      const stays = e.cells.map((p) => hit.has(idx(b, p.r, p.c)));
      const frozen = e.cells.flatMap((p, j) => (stays[j] ? [{ pos: p, left: hit.get(idx(b, p.r, p.c))! }] : []));
      const thawed = e.cells.filter((p) => thaw.has(idx(b, p.r, p.c)));
      e.cells = e.cells.filter((_, j) => !stays[j]);
      if (e.kind === 'blast') e.types = e.types.filter((_, j) => !stays[j]);
      if (frozen.length) e.frozen = frozen;
      if (thawed.length) e.thawed = thawed;
      e.points = e.cells.length * 10 * combo + frozen.length * 5 * combo;
    }

    // 奖励宝石、炸弹:被消掉就收取/拆除
    // 三消生成特殊球的那一格不会被清掉(它要变成特殊球),但它本来也是被消到的一员:
    // 上面的炸弹、宝石、石头同样要生效,否则会留下"看不见却还在倒计时"的幽灵炸弹
    const hitCells = [...cleared, ...creates.map((cr) => cr.idx)];
    const gotStar = hitCells.filter((i) => b.star[i] === 1);
    const gotFairy = hitCells.filter((i) => b.star[i] === 2);
    const gotBomb = hitCells.filter((i) => b.fuse[i] > 0);
    const posOf = (i: number) => ({ r: Math.floor(i / b.cols), c: i % b.cols });
    if (gotStar.length) events.push({ kind: 'star-collect', cells: gotStar.map(posOf) });
    for (const i of gotFairy) events.push({ kind: 'boss', act: 'free', pos: posOf(i) });
    const gotRock = hitCells.filter((i) => b.rock[i] > 0);
    if (gotRock.length) events.push({ kind: 'rock-break', cells: gotRock.map(posOf) });
    if (gotBomb.length) events.push({ kind: 'bomb-defuse', cells: gotBomb.map(posOf) });
    for (const i of cleared) {
      b.star[i] = 0;
      b.fuse[i] = 0;
      b.rock[i] = 0;
      b.cells[i] = EMPTY;
      b.specials[i] = 0;
      b.ice[i] = 0;
    }
    for (const cr of creates) {
      b.cells[cr.idx] = cr.type;
      b.specials[cr.idx] = cr.special;
      b.star[cr.idx] = 0;
      b.fuse[cr.idx] = 0;
      b.rock[cr.idx] = 0;
    }
    const { moves, spawns } = collapse(b, rng);
    if (moves.length) events.push({ kind: 'fall', moves });
    if (spawns.length) events.push({ kind: 'spawn', items: spawns });
  }
  if (!hasMoves(b)) {
    shuffleUntilPlayable(b, rng);
    events.push({ kind: 'shuffle', cells: [...b.cells], specials: [...b.specials] });
  }
}

/**
 * 通关收尾:棋盘上所有条纹球、彩色球一个接一个自动发动,直到一个都不剩。
 * 彩色球消掉棋盘上数量最多的那种颜色。返回这一路的事件流。
 */
export function finale(b: Board, rng: Rng): GameEvent[] {
  const events: GameEvent[] = [];
  for (let guard = 0; guard < 200; guard++) {
    const i = b.specials.findIndex((s, k) => s !== 0 && isPresent(b.cells[k]));
    if (i < 0) break;
    const origin = { r: Math.floor(i / b.cols), c: i % b.cols };
    let type = -1;
    if (b.specials[i] === Special.Rainbow) {
      const count = new Map<number, number>();
      b.cells.forEach((v, k) => v >= 0 && k !== i && count.set(v, (count.get(v) ?? 0) + 1));
      type = [...count.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? -1;
    }
    resolve(b, rng, events, null, [{ origin, special: b.specials[i], type }]);
  }
  return events;
}

/** 锤子:砸掉一格(普通球、特殊球、冰封球按"被消到一次"算;石块直接敲碎)。不耗步数。 */
export function hammerCell(b: Board, rng: Rng, pos: Pos): GameEvent[] {
  const events: GameEvent[] = [];
  const i = idx(b, pos.r, pos.c);
  if (!isPresent(b.cells[i])) return events;
  // 砸到条纹球/爆破球,它照样发动(和被消到一样);冰封的特殊球只掉一层冰,不发动
  const sp = isCharged(b.specials[i]) && b.ice[i] <= 1 ? b.specials[i] : Special.None;
  resolve(b, rng, events, null, [{ origin: pos, special: sp, type: -1 }]);
  return events;
}

/** 洗牌道具:把棋盘重新打乱(特殊球跟着走),保证有路可走。不耗步数。 */
export function shuffleBoard(b: Board, rng: Rng): GameEvent[] {
  shuffleUntilPlayable(b, rng);
  return [{ kind: 'shuffle', cells: [...b.cells], specials: [...b.specials] }];
}
