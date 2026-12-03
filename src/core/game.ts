import { createBoard, finale, hammerCell, hasMoves, playMove, resolve, shuffleBoard } from './board';
import { bossHpFor, type BossSpec, type BossState } from './boss';
import { inArea, type Monster, pickMonsterSpot, scramble } from './monster';
import { createRng, randInt, type Rng } from './rng';
import { type ShapeName, shapeMask, shapeSize } from './shapes';
import { RAINBOW_TYPE, Special, type Board, type GameEvent, type Pos } from './types';

/** 通关目标。 */
export type Goal =
  | { kind: 'score'; target: number } // 得分达到
  | { kind: 'clear'; type: number; target: number } // 消除某种颜色的球
  | { kind: 'make'; target: number } // 合成特殊球(条纹球、彩色球)
  | { kind: 'ice'; target: number } // 打碎冰封球
  | { kind: 'monster'; target: number } // 击败怪物
  | { kind: 'rock'; target: number } // 敲碎石块
  | { kind: 'bomb'; target: number } // 拆除炸弹
  | { kind: 'boss'; target: number }; // 击败 / 喂饱 / 救出:打赢 Boss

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
  /** 开局随机放若干奖励宝石 */
  stars?: number;
  /** 开局随机放若干炸弹,每个 fuse 步后爆炸 */
  bombs?: { count: number; fuse: number };
  /** 开局最多送几颗特殊球,实际数量每局随机 1~上限(条纹球为主,偶尔爆破球/彩色球),给卡关的玩家一点帮助 */
  startSpecials?: number;
  /** 开局随机放若干石块 */
  rocks?: number;
  /** 怪物:血量 hp,每 every 步发作一次 */
  monster?: { hp: number; every: number; boss?: boolean };
  /** 章末 Boss(站在棋盘外面的场景里) */
  boss?: BossSpec;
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
    } else if (e.kind === 'convert') {
      // 彩色球 + 条纹/爆破球:每个变出来的特殊球都算"制造"
      this.goals.forEach((g, i) => {
        if (g.kind === 'make') this.progress[i] += e.cells.length;
      });
    } else if (e.kind === 'bomb-defuse') {
      this.score += e.cells.length * 50;
      this.goals.forEach((g, i) => {
        if (g.kind === 'bomb') this.progress[i] += e.cells.length;
      });
    } else if (e.kind === 'rock-break') {
      this.score += e.cells.length * 20;
      this.goals.forEach((g, i) => {
        if (g.kind === 'rock') this.progress[i] += e.cells.length;
      });
    } else if (e.kind === 'monster-defeat') {
      this.goals.forEach((g, i) => {
        if (g.kind === 'monster') this.progress[i] += 1;
      });
    } else if (e.kind === 'boss') {
      if (e.act === 'defeat') {
        this.score += 500;
        this.goals.forEach((g, i) => {
          if (g.kind === 'boss') this.progress[i] += 1;
        });
      }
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

export const CHAIN_BONUS_AT = 4;

export class Game {
  readonly rng: Rng;
  readonly board: Board;
  readonly tally: Tally;
  /** 实际使用的目标(冰目标的数量以开局真正冰封的球数为准) */
  readonly goals: Goal[];
  movesLeft: number;
  timeLeft: number;
  status: 'playing' | 'won' | 'lost' = 'playing';
  /** 怪物;没有怪物的关为 null,被击败后 hp 为 0 */
  monster: Monster | null = null;
  /** 章末 Boss;不是 Boss 关为 null */
  boss: BossState | null = null;
  private exploded = false;

  constructor(readonly config: LevelConfig) {
    this.rng = createRng(config.seed);
    const { rows, cols } = shapeSize(config.shape);
    this.board = createBoard(this.rng, rows, cols, config.types, shapeMask(config.shape));
    if (config.ice) this.freeze(config.ice.count, config.ice.layers);
    if (config.rocks) this.placeRocks(config.rocks);
    if (config.stars) this.tagRandom('star', config.stars, 1);
    if (config.bombs) this.tagRandom('fuse', config.bombs.count, config.bombs.fuse);
    if (config.startSpecials) this.placeStartSpecials(1 + randInt(this.rng, config.startSpecials));
    if (config.monster) {
      const { hp, every, boss } = config.monster;
      this.monster = { pos: pickMonsterSpot(this.board, this.rng), hp, maxHp: hp, every, countdown: every, radius: boss ? 2 : 1, boss };
    }
    if (config.boss) this.initBoss(config.boss);
    this.goals = config.goals.map((g) => (g.kind === 'ice' ? { ...g, target: this.frozenCount() } : g.kind === 'rock' ? { ...g, target: this.rockCount() } : g.kind === 'bomb' ? { ...g, target: this.bombCount() } : g));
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

  /** 随机放石块(放在普通球的位置上),保证开局仍有一步可走。 */
  private placeRocks(count: number) {
    this.tagRandom('rock', count, 1);
  }

  /** 开局送特殊球:放在没冰、没标记的普通球上。大部分是条纹球;第 3 颗起可能是爆破球,最后一颗有机会是彩色球。 */
  private placeStartSpecials(count: number) {
    const b = this.board;
    const pool = b.cells.map((v, i) => (v >= 0 && b.ice[i] === 0 && b.specials[i] === 0 && b.star[i] === 0 && b.fuse[i] === 0 && b.rock[i] === 0 ? i : -1)).filter((i) => i >= 0);
    for (let k = 0; k < count && pool.length; k++) {
      const i = pool.splice(randInt(this.rng, pool.length), 1)[0];
      const roll = this.rng();
      let sp: number = randInt(this.rng, 2) ? Special.StripeRow : Special.StripeCol;
      if (k === count - 1 && count >= 3 && roll < 0.35) sp = Special.Rainbow;
      else if (k >= 2 && roll < 0.5) sp = Special.Burst;
      b.specials[i] = sp;
      if (sp === Special.Rainbow) b.cells[i] = RAINBOW_TYPE;
    }
  }

  /** 在普通球(没冰、没特殊、没被标记)上随机放 count 个标记。 */
  private tagRandom(layer: 'star' | 'fuse' | 'rock', count: number, value: number) {
    const b = this.board;
    const pool = b.cells.map((v, i) => (v >= 0 && b.ice[i] === 0 && b.specials[i] === 0 && b.star[i] === 0 && b.fuse[i] === 0 && b.rock[i] === 0 ? i : -1)).filter((i) => i >= 0);
    for (let k = 0; k < count && pool.length; k++) b[layer][pool.splice(randInt(this.rng, pool.length), 1)[0]] = value;
  }

  private initBoss(spec: BossSpec) {
    const b = this.board;
    const hp = spec.hp ?? bossHpFor(spec.chapter);
    const s: BossState = {
      kind: spec.kind,
      chapter: spec.chapter,
      hp: spec.kind === 'battle' ? hp : 0,
      maxHp: spec.kind === 'battle' ? hp : 0,
      every: spec.every,
      countdown: spec.every,
      rage: false,
      round: 0,
      rounds: spec.rounds ?? 3,
      color: randInt(this.rng, this.config.types),
      need: spec.need ?? 9 + spec.chapter,
      got: 0,
      cage: spec.cage ?? 2,
      cageMax: (spec.cage ?? 2) + 1,
      defeated: false,
    };
    if (spec.kind === 'rescue') {
      // 精灵关在棋盘中间偏上的一个球里,外面裹着几层冰
      const mid = b.cells.map((v, i) => ({ v, i })).filter(({ v, i }) => v >= 0 && b.ice[i] === 0 && Math.abs(Math.floor(i / b.cols) - b.rows / 2) <= b.rows / 4);
      const pick = mid[randInt(this.rng, mid.length)];
      b.star[pick.i] = 2;
      b.ice[pick.i] = s.cage;
    }
    this.boss = s;
  }

  /** 冻住 n 个普通球(Boss 的攻击),返回冻住的格子。 */
  private freezeRandom(n: number, layers: number): { pos: Pos; layers: number }[] {
    const b = this.board;
    const pool = b.cells.map((v, i) => (v >= 0 && b.ice[i] === 0 && b.specials[i] === 0 && b.star[i] === 0 && b.fuse[i] === 0 && b.rock[i] === 0 ? i : -1)).filter((i) => i >= 0);
    const out: { pos: Pos; layers: number }[] = [];
    for (let k = 0; k < n && pool.length; k++) {
      const i = pool.splice(randInt(this.rng, pool.length), 1)[0];
      b.ice[i] = layers;
      out.push({ pos: { r: Math.floor(i / b.cols), c: i % b.cols }, layers });
    }
    return out;
  }

  /** 玩家每走一步之后 Boss 的回合:倒计时,到点出招。 */
  private bossTurn(bs: BossState): GameEvent[] {
    bs.countdown--;
    if (bs.countdown > 0) return [{ kind: 'boss', act: 'tick', left: bs.countdown }];
    bs.countdown = bs.every;
    const b = this.board;
    if (bs.kind === 'battle') {
      const cells = this.freezeRandom(bs.rage ? 5 : 3, bs.rage ? 2 : 1);
      return [{ kind: 'boss', act: 'attack', cells, reason: 'timer' }];
    }
    if (bs.kind === 'feed') {
      // 没在限期内喂够,大王发脾气,冻住几个球
      return [{ kind: 'boss', act: 'attack', cells: this.freezeRandom(2, 1), reason: 'angry' }];
    }
    const fi = b.star.findIndex((s) => s === 2);
    if (fi >= 0 && b.ice[fi] < bs.cageMax) {
      b.ice[fi]++;
      bs.cage = b.ice[fi];
      return [{ kind: 'boss', act: 'attack', cells: [{ pos: { r: Math.floor(fi / b.cols), c: fi % b.cols }, layers: b.ice[fi] }], reason: 'reinforce' }];
    }
    return [{ kind: 'boss', act: 'attack', cells: this.freezeRandom(2, 1), reason: 'timer' }];
  }

  /** 这一轮消除对 Boss 的影响:打伤(battle)或喂食(feed)。 */
  private bossReact(e: Extract<GameEvent, { kind: 'match' | 'blast' }>): GameEvent[] {
    const bs = this.boss;
    if (!bs || bs.defeated) return [];
    const out: GameEvent[] = [];
    if (bs.kind === 'battle') {
      const damage = Math.ceil(e.cells.length * (1 + 0.25 * (e.combo - 1)));
      if (damage <= 0) return out;
      bs.hp = Math.max(0, bs.hp - damage);
      out.push({ kind: 'boss', act: 'hit', damage, left: bs.hp, max: bs.maxHp });
      if (bs.hp <= 0) {
        bs.defeated = true;
        out.push({ kind: 'boss', act: 'defeat' });
      } else if (!bs.rage && bs.hp <= bs.maxHp / 2) {
        bs.rage = true;
        bs.every = Math.max(2, bs.every - 1);
        bs.countdown = Math.min(bs.countdown, bs.every);
        out.push({ kind: 'boss', act: 'rage' });
      }
    } else if (bs.kind === 'feed') {
      const count = e.kind === 'match' ? (e.type === bs.color ? e.cells.length : 0) : e.types.filter((t) => t === bs.color).length;
      if (count <= 0) return out;
      bs.got += count;
      const color = bs.color;
      const roundDone = bs.got >= bs.need;
      let nextColor: number | undefined;
      const round = bs.round;
      if (roundDone) {
        bs.round++;
        if (bs.round >= bs.rounds) {
          bs.defeated = true;
        } else {
          nextColor = (color + 1 + randInt(this.rng, this.config.types - 1)) % this.config.types;
          bs.color = nextColor;
          bs.got = 0;
          bs.countdown = bs.every;
        }
      }
      out.push({ kind: 'boss', act: 'feed', count, got: roundDone ? bs.need : bs.got, need: bs.need, color, round, rounds: bs.rounds, roundDone, nextColor });
      if (bs.defeated) out.push({ kind: 'boss', act: 'defeat' });
    }
    return out;
  }

  bombCount() {
    return this.board.fuse.filter((x) => x > 0).length;
  }

  /** 棋盘上现在有多少个石块。 */
  rockCount() {
    return this.board.rock.filter((x) => x > 0).length;
  }

  /** 棋盘上现在有多少个冰封球(用来设"打碎全部冰"的目标)。 */
  frozenCount() {
    return this.board.ice.filter((x) => x > 0).length;
  }

  /** 道具:锤子,砸掉一格。不耗步数,怪物和炸弹也不走。 */
  useHammer(p: Pos): GameEvent[] {
    if (this.status !== 'playing') return [];
    const events = this.settle(hammerCell(this.board, this.rng, p));
    if (!events.length) return events;
    this.checkEnd(events);
    return events;
  }

  /** 道具:洗牌。不耗步数。 */
  useShuffle(): GameEvent[] {
    if (this.status !== 'playing') return [];
    return shuffleBoard(this.board, this.rng);
  }

  /** 玩家交换两格。返回事件流;非法交换不耗步数。 */
  play(a: Pos, b: Pos): GameEvent[] {
    if (this.status !== 'playing') return [];
    const first = playMove(this.board, a, b, this.rng);
    if (first[0].kind === 'invalid-swap') return first;
    if (this.config.limit.kind === 'moves') this.movesLeft--;
    const events = this.settle(first);

    // 怪物:每走一步倒计时减一,到零就发作(这一步已经通关就不发作了)
    const m = this.monster;
    if (m && m.hp > 0 && !this.tally.complete()) {
      m.countdown--;
      if (m.countdown > 0) {
        events.push({ kind: 'monster-tick', left: m.countdown });
      } else {
        const from = m.pos;
        const to = pickMonsterSpot(this.board, this.rng, from);
        const changed = scramble(this.board, this.rng, from, m.radius);
        m.pos = to;
        m.countdown = m.every;
        const seg: GameEvent[] = [{ kind: 'monster-act', from, to, changed }];
        resolve(this.board, this.rng, seg, null);
        events.push(...this.settle(seg));
      }
    }
    // Boss:每走一步它也行动
    if (this.boss && !this.boss.defeated && !this.tally.complete()) events.push(...this.bossTurn(this.boss));
    // 炸弹:每走一步倒计时减 1,减到 0 就爆炸
    const ticks: { pos: Pos; left: number }[] = [];
    this.board.fuse.forEach((f, i) => {
      if (f <= 0) return;
      this.board.fuse[i] = f - 1;
      ticks.push({ pos: { r: Math.floor(i / this.board.cols), c: i % this.board.cols }, left: f - 1 });
    });
    if (ticks.length && !this.tally.complete()) {
      const boom = ticks.find((t) => t.left === 0);
      if (boom) {
        this.exploded = true;
        events.push({ kind: 'bomb-explode', pos: boom.pos });
      } else events.push({ kind: 'bomb-tick', bombs: ticks });
    }
    // 连锁奖励:一步里连锁到第 4 层以上,奖励 +1 步(步数关)或 +4 秒(限时关)
    const chain = Math.max(0, ...events.map((e) => (e.kind === 'match' || e.kind === 'blast' ? e.combo : 0)));
    if (chain >= CHAIN_BONUS_AT && this.status === 'playing') {
      const bonus = this.config.limit.kind === 'moves' ? { moves: 1 } : { seconds: 4 };
      if (bonus.moves) this.movesLeft += bonus.moves;
      if (bonus.seconds) this.timeLeft += bonus.seconds;
      events.push({ kind: 'bonus', reason: 'chain', ...bonus });
    }
    this.checkEnd(events);
    return events;
  }

  /**
   * 处理一段事件:插入"怪物被打到/击败"事件(玩家每走一步,只要范围内有球被消,就打一下,连锁也只算一下),
   * 击败的奖励立刻生效,最后把所有事件计入得分和目标。
   */
  private settle(seg: GameEvent[]): GameEvent[] {
    const m = this.monster;
    const out: GameEvent[] = [];
    let hitThisStep = false;
    let damaged = false; // 每段事件最多伤一次血
    for (const e of seg) {
      if ((e.kind === 'fall' || e.kind === 'spawn') && hitThisStep && !damaged && m && m.hp > 0) {
        hitThisStep = false;
        damaged = true;
        m.hp--;
        out.push({ kind: 'monster-hit', pos: m.pos, left: m.hp });
        if (m.hp === 0) {
          const bonus = this.config.limit.kind === 'moves' ? { moves: m.boss ? 5 : 3 } : { seconds: m.boss ? 12 : 8 };
          if (bonus.moves) this.movesLeft += bonus.moves;
          if (bonus.seconds) this.timeLeft += bonus.seconds;
          out.push({ kind: 'monster-defeat', pos: m.pos, bonus });
        }
      }
      out.push(e);
      if (e.kind === 'star-collect') {
        const n = e.cells.length;
        const bonus = this.config.limit.kind === 'moves' ? { moves: n } : { seconds: 3 * n };
        if (bonus.moves) this.movesLeft += bonus.moves;
        if (bonus.seconds) this.timeLeft += bonus.seconds;
        out.push({ kind: 'bonus', reason: 'star', ...bonus });
      }
      if ((e.kind === 'match' || e.kind === 'blast') && this.boss) out.push(...this.bossReact(e));
      if (e.kind === 'boss' && e.act === 'free' && this.boss && !this.boss.defeated) {
        this.boss.defeated = true;
        out.push({ kind: 'boss', act: 'defeat' });
      }
      if ((e.kind === 'match' || e.kind === 'blast') && m && m.hp > 0 && e.cells.some((p) => inArea(m.pos, p, m.radius))) hitThisStep = true;
    }
    out.forEach((e) => this.tally.apply(e));
    return out;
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
    if (this.tally.complete()) {
      this.status = 'won';
      // 通关后,剩下的条纹球、彩色球一个个自动发动,直到没有为止
      events.push(...this.settle(finale(this.board, this.rng)));
    } else if (left <= 0 || this.exploded) this.status = 'lost';
    if (this.status === 'playing') return;
    const ratio = this.status === 'won' ? left / limit.value : 0;
    const stars = this.status === 'won' ? 1 + (ratio >= 0.2 ? 1 : 0) + (ratio >= 0.4 ? 1 : 0) : 0;
    events.push({ kind: 'level-end', result: this.status, stars });
  }
}
