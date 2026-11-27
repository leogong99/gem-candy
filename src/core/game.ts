import { createBoard, hasMoves, playMove } from './board';
import { createRng, randInt, type Rng } from './rng';
import { type ShapeName, shapeMask, shapeSize } from './shapes';
import type { Board, GameEvent, Pos } from './types';

/** 通关目标。 */
export type Goal =
  | { kind: 'score'; target: number } // 得分达到
  | { kind: 'clear'; type: number; target: number } // 消除某种颜色的球
  | { kind: 'make'; target: number } // 合成特殊球(条纹球、彩色球)
  | { kind: 'ice'; target: number }; // 打碎冰封球

export interface LevelConfig {
  id: number;
  seed: number;
  shape: ShapeName;
  types: number;
  /** 限步或限时 */
  limit: { kind: 'moves' | 'time'; value: number };
  goals: Goal[];
  /** 开局随机冰封若干球:count 个,每个 layers 层(最低比 layers 少一层) */
  ice?: { count: number; layers: number };
}

/** 得分和目标进度。游戏内和界面各用一份:界面那份跟着动画一个事件一个事件累加。 */
export class Tally {
  score = 0;
  progress: number[];
  constructor(readonly goals: Goal[]) {
    this.progress = goals.map(() => 0);
  }
  apply(e: GameEvent) {
    if (e.kind === 'match') {
      this.score += e.points;
      this.goals.forEach((g, i) => {
        if (g.kind === 'clear' && g.type === e.type) this.progress[i] += e.cells.length;
        if (g.kind === 'make' && e.create) this.progress[i] += 1;
        if (g.kind === 'ice') this.progress[i] += e.thawed?.length ?? 0;
      });
    } else if (e.kind === 'blast') {
      this.score += e.points;
      this.goals.forEach((g, i) => {
        if (g.kind === 'clear') this.progress[i] += e.types.filter((t) => t === g.type).length;
        if (g.kind === 'ice') this.progress[i] += e.thawed?.length ?? 0;
      });
    }
  }
  value(i: number): number {
    const g = this.goals[i];
    return g.kind === 'score' ? this.score : this.progress[i];
  }
  done(i: number): boolean {
    return this.value(i) >= this.goals[i].target;
  }
  complete(): boolean {
    return this.goals.every((_, i) => this.done(i));
  }
  copyFrom(o: Tally) {
    this.score = o.score;
    this.progress = [...o.progress];
  }
}

export class Game {
  readonly rng: Rng;
  readonly board: Board;
  readonly tally: Tally;
  /** 实际使用的目标(冰目标的数量以开局真正冰封的球数为准) */
  readonly goals: Goal[];
  movesLeft: number;
  timeLeft: number;
  status: 'playing' | 'won' | 'lost' = 'playing';

  constructor(readonly config: LevelConfig) {
    this.rng = createRng(config.seed);
    const { rows, cols } = shapeSize(config.shape);
    this.board = createBoard(this.rng, rows, cols, config.types, shapeMask(config.shape));
    if (config.ice) this.freeze(config.ice.count, config.ice.layers);
    this.goals = config.goals.map((g) => (g.kind === 'ice' ? { ...g, target: this.frozenCount() } : g));
    this.tally = new Tally(this.goals);
    this.movesLeft = config.limit.kind === 'moves' ? config.limit.value : Infinity;
    this.timeLeft = config.limit.kind === 'time' ? config.limit.value : Infinity;
  }

  /** 随机冰封若干球;冰封后至少还要有一步可走,否则少冻一个再试。 */
  private freeze(count: number, layers: number) {
    const b = this.board;
    const slots = b.cells.map((v, i) => (v >= 0 ? i : -1)).filter((i) => i >= 0);
    for (let n = Math.min(count, slots.length); n > 0; n--) {
      const pick: number[] = [];
      const pool = [...slots];
      for (let k = 0; k < n; k++) pick.push(pool.splice(randInt(this.rng, pool.length), 1)[0]);
      pick.forEach((i) => (b.ice[i] = Math.max(1, layers - randInt(this.rng, 2))));
      if (hasMoves(b)) return;
      pick.forEach((i) => (b.ice[i] = 0));
    }
  }

  /** 棋盘上现在有多少个冰封球(用来设"打碎全部冰"的目标)。 */
  frozenCount() {
    return this.board.ice.filter((x) => x > 0).length;
  }

  /** 玩家交换两格。返回事件流;非法交换不耗步数。 */
  play(a: Pos, b: Pos): GameEvent[] {
    if (this.status !== 'playing') return [];
    const events = playMove(this.board, a, b, this.rng);
    if (events[0].kind === 'invalid-swap') return events;
    if (this.config.limit.kind === 'moves') this.movesLeft--;
    events.forEach((e) => this.tally.apply(e));
    this.checkEnd(events);
    return events;
  }

  /** 限时关卡的计时,由界面在"没有动画在播"时调用。 */
  tick(dtSec: number): GameEvent[] {
    if (this.status !== 'playing' || this.config.limit.kind !== 'time') return [];
    this.timeLeft = Math.max(0, this.timeLeft - dtSec);
    const events: GameEvent[] = [];
    this.checkEnd(events);
    return events;
  }

  private checkEnd(events: GameEvent[]) {
    if (this.status !== 'playing') return;
    const limit = this.config.limit;
    const left = limit.kind === 'moves' ? this.movesLeft : this.timeLeft;
    if (this.tally.complete()) this.status = 'won';
    else if (left <= 0) this.status = 'lost';
    if (this.status === 'playing') return;
    const ratio = this.status === 'won' ? left / limit.value : 0;
    const stars = this.status === 'won' ? 1 + (ratio >= 0.2 ? 1 : 0) + (ratio >= 0.4 ? 1 : 0) : 0;
    events.push({ kind: 'level-end', result: this.status, stars });
  }
}
