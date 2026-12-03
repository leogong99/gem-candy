import { describe, expect, it } from 'vitest';
import { Game, Tally, type LevelConfig } from './game';
import { findHint } from './board';
import { createBoard, scramble, monsterArea, inArea, shapeMask, shapeSize, SHAPE_NAMES, getLevel, SHAPES, type Board, type GameEvent } from './index';
import { createRng } from './rng';

const cfg = (over: Partial<LevelConfig> = {}): LevelConfig => ({
  id: 1,
  seed: 5,
  shape: 'square',
  types: 5,
  limit: { kind: 'moves', value: 5 },
  goals: [{ kind: 'score', target: 1 }],
  ...over,
});

describe('异形棋盘', () => {
  it('每种形状都能建出合法棋盘,洞不会被填上', () => {
    for (const name of SHAPE_NAMES) {
      const { rows, cols } = shapeSize(name);
      const mask = shapeMask(name);
      const b = createBoard(createRng(1), rows, cols, 5, mask);
      b.cells.forEach((v, i) => expect(v === -3).toBe(!mask[i]));
      expect(findHint(b)).not.toBeNull();
    }
  });
  it('每一列的可玩格都是连续的', () => {
    for (const name of SHAPE_NAMES) {
      const rows = SHAPES[name];
      for (let c = 0; c < rows[0].length; c++) {
        const col = rows.map((r) => r[c]).join('');
        expect(/^\.*#+\.*$/.test(col)).toBe(true);
      }
    }
  });
  it('在每种形状上随机对弈:始终没有空格、没有三连,洞保持不变', () => {
    for (const name of SHAPE_NAMES) {
      const g = new Game(cfg({ shape: name, limit: { kind: 'moves', value: 999 }, goals: [{ kind: 'score', target: 1e9 }] }));
      const holes = g.board.cells.map((v) => v === -3);
      for (let i = 0; i < 25; i++) {
        const h = findHint(g.board)!;
        g.play(h[0], h[1]);
        g.board.cells.forEach((v, k) => {
          expect(v === -3).toBe(holes[k]);
          expect(v).not.toBe(-1);
        });
      }
    }
  });
});

describe('Game', () => {
  it('达成目标就胜利,并给出星级', () => {
    const g = new Game(cfg());
    const h = findHint(g.board)!;
    const ev = g.play(h[0], h[1]);
    expect(g.status).toBe('won');
    expect(ev[ev.length - 1]).toMatchObject({ kind: 'level-end', result: 'won' });
    expect(g.movesLeft).toBe(4);
  });
  it('步数用完还没达成目标就失败', () => {
    const g = new Game(cfg({ limit: { kind: 'moves', value: 2 }, goals: [{ kind: 'score', target: 1e9 }] }));
    for (let i = 0; i < 2; i++) {
      const h = findHint(g.board)!;
      g.play(h[0], h[1]);
    }
    expect(g.status).toBe('lost');
    expect(g.play({ r: 0, c: 0 }, { r: 0, c: 1 })).toEqual([]);
  });
  it('非法交换不耗步数', () => {
    const g = new Game(cfg());
    const before = g.movesLeft;
    const ev = g.play({ r: 0, c: 0 }, { r: 7, c: 7 });
    expect(ev[0].kind).toBe('invalid-swap');
    expect(g.movesLeft).toBe(before);
  });
  it('限时关:时间到就失败', () => {
    const g = new Game(cfg({ limit: { kind: 'time', value: 10 }, goals: [{ kind: 'score', target: 1e9 }] }));
    expect(g.tick(4)).toEqual([]);
    expect(g.timeLeft).toBe(6);
    const ev = g.tick(7);
    expect(ev).toEqual([{ kind: 'level-end', result: 'lost', stars: 0 }]);
    expect(g.status).toBe('lost');
  });
  it('限时关:时间不影响步数', () => {
    const g = new Game(cfg({ limit: { kind: 'time', value: 60 }, goals: [{ kind: 'score', target: 1e9 }] }));
    const h = findHint(g.board)!;
    g.play(h[0], h[1]);
    expect(g.movesLeft).toBe(Infinity);
    expect(g.status).toBe('playing');
  });
  it('同一关同一种子,开局棋盘一致', () => {
    const a = new Game(getLevel(7));
    const b = new Game(getLevel(7));
    expect(a.board.cells).toEqual(b.board.cells);
  });
});

describe('Tally', () => {
  it('消除某色目标只统计该颜色', () => {
    const t = new Tally([{ kind: 'clear', type: 2, target: 5 }]);
    t.apply({ kind: 'match', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }], type: 2, points: 30, combo: 1 });
    t.apply({ kind: 'match', cells: [{ r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }], type: 3, points: 30, combo: 1 });
    t.apply({ kind: 'blast', origin: { r: 0, c: 0 }, special: 1, type: -1, cells: [], types: [2, 2, 4], points: 30, combo: 1 });
    expect(t.progress[0]).toBe(5);
    expect(t.done(0)).toBe(true);
    expect(t.score).toBe(90);
  });
});

describe('制造特殊球目标', () => {
  it('三消生成的特殊球算一个;彩色球+条纹球互换变出来的每个条纹球也都算', () => {
    const t = new Tally([{ kind: 'make', target: 8 }]);
    t.apply({ kind: 'match', cells: [{ r: 0, c: 0 }], type: 1, points: 0, combo: 1, create: { pos: { r: 0, c: 0 }, special: 1 } } as never);
    expect(t.progress[0]).toBe(1);
    const cells = [0, 1, 2, 3, 4].map((c) => ({ pos: { r: 1, c }, special: 1 }));
    t.apply({ kind: 'convert', origin: { r: 0, c: 0 }, cells });
    expect(t.progress[0]).toBe(6);
    expect(t.done(0)).toBe(false);
    t.apply({ kind: 'convert', origin: { r: 0, c: 0 }, cells: cells.slice(0, 2) });
    expect(t.done(0)).toBe(true);
  });
});

describe('关卡生成', () => {
  it('前 120 关都能生成,开局合法,目标合理,种子不重复', () => {
    const seeds = new Set<number>();
    for (let n = 1; n <= 120; n++) {
      const lv = getLevel(n);
      expect(seeds.has(lv.seed)).toBe(false);
      seeds.add(lv.seed);
      expect(lv.goals.length).toBeGreaterThan(0);
      for (const g of lv.goals) expect(g.target).toBeGreaterThan(0);
      expect(lv.limit.value).toBeGreaterThan(0);
      const game = new Game(lv);
      expect(findHint(game.board as Board)).not.toBeNull();
    }
  });
  it('难度递增:同类型目标随关卡数上升,颜色数不减,形状会变', () => {
    expect(getLevel(1).types).toBeLessThanOrEqual(getLevel(60).types);
    const score = (n: number) => getLevel(n).goals.find((g) => g.kind === 'score')!.target;
    // 同一形状、同一颜色数下(相隔 8 关,形状轮回),目标越来越高
    expect(score(49)).toBeGreaterThan(score(25));
    expect(score(73)).toBeGreaterThan(score(49));
    expect(score(97)).toBeGreaterThan(score(73));
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((n) => getLevel(n).shape)).size).toBe(8);
  });
  it('有打冰目标的关一定有冰,实际冰封数量就是目标', () => {
    let seen = 0;
    for (let n = 1; n <= 60; n++) {
      const lv = getLevel(n);
      const game = new Game(lv);
      const goal = game.goals.findIndex((g) => g.kind === 'ice');
      if (goal >= 0) {
        seen++;
        expect(lv.ice).toBeDefined();
        expect(game.goals[goal].target).toBe(game.board.ice.filter((x) => x > 0).length);
        expect(game.goals[goal].target).toBeGreaterThan(0);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });
  it('每 4 关有一关限时', () => {
    expect(getLevel(4).limit.kind).toBe('time');
    expect(getLevel(5).limit.kind).toBe('moves');
    expect(getLevel(8).limit.kind).toBe('time');
  });
});

describe('怪物', () => {
  const mcfg = (hp: number, every: number, over: Partial<LevelConfig> = {}) =>
    cfg({ limit: { kind: 'moves', value: 50 }, goals: [{ kind: 'monster', target: 1 }], monster: { hp, every }, ...over });

  it('每走 every 步发作一次:倒计时、搞乱周围、跳到别处', () => {
    const g = new Game(mcfg(9, 3));
    const kinds: string[] = [];
    let acted = false;
    for (let i = 0; i < 3; i++) {
      const h = findHint(g.board)!;
      const from = { ...g.monster!.pos };
      const ev = g.play(h[0], h[1]);
      kinds.push(...ev.map((e) => e.kind));
      const act = ev.find((e) => e.kind === 'monster-act');
      if (act && act.kind === 'monster-act') {
        acted = true;
        expect(act.from).toEqual(from);
        expect(act.to).not.toEqual(from);
        expect(g.monster!.countdown).toBe(3);
        for (const c of act.changed) expect(inArea(act.from, c.pos)).toBe(true);
      }
    }
    expect(kinds.filter((k) => k === 'monster-tick')).toHaveLength(2);
    expect(acted).toBe(true);
    expect(g.board.cells.includes(-1)).toBe(false);
    expect(findHint(g.board)).not.toBeNull();
  });

  it('倒计时用 monster-tick 事件通知,数字依次递减', () => {
    const g = new Game(mcfg(9, 4));
    const lefts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const h = findHint(g.board)!;
      for (const e of g.play(h[0], h[1])) if (e.kind === 'monster-tick') lefts.push(e.left);
    }
    expect(lefts).toEqual([3, 2, 1]);
  });

  it('在怪物范围里消球会打伤它,伤害事件在这一轮的下落之前', () => {
    const g = new Game(mcfg(5, 9));
    const h = findHint(g.board)!;
    g.monster!.pos = { ...h[0] }; // 范围盖住交换的两格,一定有球在范围里被消
    const ev = g.play(h[0], h[1]);
    const hit = ev.findIndex((e) => e.kind === 'monster-hit');
    expect(hit).toBeGreaterThan(0);
    expect(ev[hit]).toMatchObject({ left: 4 });
    expect(ev.slice(0, hit).some((e) => e.kind === 'match')).toBe(true);
    expect(ev[hit + 1].kind === 'fall' || ev[hit + 1].kind === 'spawn').toBe(true);
    expect(g.monster!.hp).toBeLessThan(5);
  });

  it('范围外消球打不到怪物', () => {
    const g = new Game(mcfg(5, 9));
    const h = findHint(g.board)!;
    g.monster!.pos = { r: h[0].r < 4 ? 7 : 0, c: h[0].c < 4 ? 7 : 0 };
    const far = g.monster!.pos;
    expect(Math.abs(far.r - h[0].r) > 3 || Math.abs(far.c - h[0].c) > 3).toBe(true);
    const ev = g.play(h[0], h[1]);
    // 第一轮连线离得远,不会打到;(后续连锁可能碰巧打到,这里只查第一次消除前的事件)
    const firstMatch = ev.findIndex((e) => e.kind === 'match');
    expect(ev.slice(0, firstMatch).some((e) => e.kind === 'monster-hit')).toBe(false);
  });

  it('血掉光就被击败:通关、奖励 3 步', () => {
    const g = new Game(mcfg(1, 9, { limit: { kind: 'moves', value: 5 } }));
    const h = findHint(g.board)!;
    g.monster!.pos = { ...h[0] };
    const ev = g.play(h[0], h[1]);
    expect(ev.some((e) => e.kind === 'monster-defeat')).toBe(true);
    expect(g.monster!.hp).toBe(0);
    expect(g.movesLeft).toBe(5 - 1 + 3);
    expect(g.status).toBe('won');
    expect(g.tally.progress[0]).toBe(1);
  });

  it('限时关击败怪物奖励 8 秒', () => {
    const g = new Game(mcfg(1, 9, { limit: { kind: 'time', value: 30 } }));
    const h = findHint(g.board)!;
    g.monster!.pos = { ...h[0] };
    g.play(h[0], h[1]);
    expect(g.timeLeft).toBe(38);
  });

  it('怪物被击败后不再发作,也不再倒计时', () => {
    const g = new Game(mcfg(1, 1, { goals: [{ kind: 'score', target: 1e9 }], limit: { kind: 'moves', value: 50 } }));
    const h = findHint(g.board)!;
    g.monster!.pos = { ...h[0] };
    g.monster!.countdown = 9;
    g.play(h[0], h[1]);
    expect(g.monster!.hp).toBe(0);
    for (let i = 0; i < 4; i++) {
      const k = findHint(g.board)!;
      const ev = g.play(k[0], k[1]);
      expect(ev.some((e) => e.kind === 'monster-act' || e.kind === 'monster-tick')).toBe(false);
    }
  });

  it('scramble 只改范围内的普通球,每个都换了颜色,特殊球和冰封球不动', () => {
    const g = new Game(cfg());
    const b = g.board;
    const center = { r: 4, c: 4 };
    b.specials[3 * 8 + 3] = 1;
    b.ice[5 * 8 + 5] = 2;
    const before = [...b.cells];
    const changed = scramble(b, g.rng, center);
    const area = monsterArea(b, center).map((p) => p.r * 8 + p.c);
    expect(area).toHaveLength(9);
    expect(changed).toHaveLength(7); // 9 格去掉条纹球和冰封球
    for (const c of changed) {
      const i = c.pos.r * 8 + c.pos.c;
      expect(b.cells[i]).toBe(c.type);
      expect(c.type).not.toBe(before[i]);
    }
    b.cells.forEach((v, i) => {
      if (!area.includes(i)) expect(v).toBe(before[i]);
    });
    expect(b.cells[3 * 8 + 3]).toBe(before[3 * 8 + 3]);
    expect(b.cells[5 * 8 + 5]).toBe(before[5 * 8 + 5]);
  });

  it('角落和异形棋盘边缘:范围只包含可玩格', () => {
    const g = new Game(cfg({ shape: 'diamond' }));
    expect(monsterArea(g.board, { r: 0, c: 4 }).length).toBe(4); // 钻石尖端:自己+下面三格
  });

  it('带怪物的关随机对弈,棋盘始终合法', () => {
    for (let s = 1; s <= 25; s++) {
      const g = new Game(mcfg(4, 2, { seed: s, shape: s % 2 ? 'heart' : 'square', goals: [{ kind: 'score', target: 1e9 }], limit: { kind: 'moves', value: 999 } }));
      for (let i = 0; i < 30; i++) {
        const h = findHint(g.board);
        if (!h) break;
        g.play(h[0], h[1]);
        g.board.cells.forEach((v) => expect(v).not.toBe(-1));
      }
    }
  });

  it('关卡里有怪物关,怪物目标和配置对得上', () => {
    const lv = getLevel(7);
    expect(lv.monster).toBeDefined();
    expect(lv.goals.some((g) => g.kind === 'monster')).toBe(true);
    let n = 0;
    for (let i = 1; i <= 60; i++) if (getLevel(i).monster) n++;
    expect(n).toBeGreaterThan(5);
  });
});

describe('chain bonus', () => {
  it('long chains award extra moves', () => {
    let seen = 0;
    for (let seed = 1; seed < 400 && !seen; seed++) {
      const g = new Game({ ...getLevel(1), seed, goals: [{ kind: 'score', target: 1e9 }], limit: { kind: 'moves', value: 50 } });
      const mv = findHint(g.board);
      if (!mv) continue;
      const before = g.movesLeft;
      const ev = g.play(mv[0], mv[1]);
      const bonus = ev.find((e) => e.kind === 'bonus');
      if (bonus) {
        seen++;
        expect(g.movesLeft).toBe(before - 1 + 1);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('rocks', () => {
  it('level 12 has a rock goal and rocks on the board', () => {
    const cfg = getLevel(12);
    expect(cfg.goals.some((g) => g.kind === 'rock')).toBe(true);
    const g = new Game(cfg);
    expect(g.rockCount()).toBeGreaterThan(0);
    expect(g.goals.find((x) => x.kind === 'rock')!.target).toBe(g.rockCount());
  });
  it('rock gems have a normal colour and break when matched like any gem', () => {
    let broke = 0;
    for (let seed = 1; seed < 200 && !broke; seed++) {
      const g = new Game({ ...getLevel(12), seed, goals: [{ kind: 'score', target: 1e9 }], limit: { kind: 'moves', value: 99 } });
      const rock = g.board.rock.findIndex((v) => v > 0);
      expect(g.board.cells[rock]).toBeGreaterThanOrEqual(0);
      for (let k = 0; k < 30 && g.status === 'playing'; k++) {
        const mv = findHint(g.board);
        if (!mv) break;
        const before = g.rockCount();
        const ev = g.play(mv[0], mv[1]);
        if (ev.some((e) => e.kind === 'rock-break')) {
          expect(g.rockCount()).toBeLessThan(before);
          expect(g.tally.progress.length).toBe(g.goals.length);
          broke++;
          break;
        }
      }
    }
    expect(broke).toBeGreaterThan(0);
  });
});

describe('stars and bombs', () => {
  it('level 16 has two bombs and a bomb goal; level 5 has stars', () => {
    const g = new Game(getLevel(16));
    expect(g.bombCount()).toBe(2);
    expect(g.goals[0]).toMatchObject({ kind: 'bomb', target: 2 });
    expect(new Game(getLevel(5)).board.star.filter((x) => x > 0).length).toBeGreaterThan(0);
  });
  it('collecting a star gives a move; a bomb that runs out loses the level', () => {
    let sawStar = false;
    for (let seed = 1; seed < 300 && !sawStar; seed++) {
      const g = new Game({ ...getLevel(5), seed, stars: 12, goals: [{ kind: 'score', target: 1e9 }], limit: { kind: 'moves', value: 50 } });
      const mv = findHint(g.board);
      if (!mv) continue;
      const before = g.movesLeft;
      const ev = g.play(mv[0], mv[1]);
      if (ev.some((e) => e.kind === 'star-collect')) {
        sawStar = true;
        expect(ev.some((e) => e.kind === 'bonus' && e.reason === 'star')).toBe(true);
        expect(g.movesLeft).toBeGreaterThanOrEqual(before);
      }
    }
    expect(sawStar).toBe(true);
    const g = new Game({ ...getLevel(5), stars: 0, goals: [{ kind: 'score', target: 1e9 }], limit: { kind: 'moves', value: 50 }, bombs: { count: 1, fuse: 1 } });
    // 把炸弹移到一个不会被消到的位置不容易,直接走一步:除非拆掉,否则必然爆炸
    const mv = findHint(g.board)!;
    const ev = g.play(mv[0], mv[1]);
    const defused = ev.some((e) => e.kind === 'bomb-defuse');
    expect(defused || g.status === 'lost').toBe(true);
  });
});

describe('replaying a level', () => {
  it('different seeds give different boards but the same goals and shape', () => {
    const a = new Game({ ...getLevel(9), seed: 111 });
    const b = new Game({ ...getLevel(9), seed: 222 });
    expect(a.board.cells).not.toEqual(b.board.cells);
    expect(a.config.shape).toBe(b.config.shape);
    expect(a.goals.map((g) => g.kind)).toEqual(b.goals.map((g) => g.kind));
    const c = new Game({ ...getLevel(9), seed: 111 });
    expect(c.board.cells).toEqual(a.board.cells); // 同一个种子仍可复现
  });
});

describe('victory finale', () => {
  it('wins, then auto-fires every remaining stripe/rainbow ball before level-end', () => {
    const g = new Game({ ...getLevel(1), seed: 7, goals: [{ kind: 'score', target: 1 }], limit: { kind: 'moves', value: 50 } });
    // 撒几个特殊球
    [3, 17, 30].forEach((i, k) => (g.board.specials[i] = k === 2 ? 3 : 1 + (k % 2)));
    const mv = findHint(g.board)!;
    const ev = g.play(mv[0], mv[1]);
    expect(g.status).toBe('won');
    expect(ev[ev.length - 1].kind).toBe('level-end');
    expect(g.board.specials.some((s, i) => s !== 0 && g.board.cells[i] >= 0)).toBe(false);
  });
});

describe('chapter bosses', () => {
  it('every 10th level is a boss; the three kinds rotate by chapter', () => {
    const kinds = [10, 20, 30, 40, 50, 60, 70].map((n) => getLevel(n).boss?.kind);
    expect(kinds).toEqual(['feed', 'battle', 'rescue', 'battle', 'feed', 'rescue', 'feed']);
    for (const n of [10, 20, 30]) expect(getLevel(n).goals).toEqual([{ kind: 'boss', target: 1 }]);
    expect(getLevel(9).boss).toBeUndefined();
    expect(getLevel(11).boss).toBeUndefined();
  });

  it('battle: clearing gems hurts the boss; it freezes gems every few moves', () => {
    const g = new Game({ ...getLevel(20), seed: 4 });
    expect(g.boss?.kind).toBe('battle');
    const max = g.boss!.maxHp;
    const all: GameEvent[] = [];
    for (let k = 0; k < 4 && g.status === 'playing'; k++) all.push(...g.play(...findHint(g.board)!));
    const hits = all.filter((e) => e.kind === 'boss' && e.act === 'hit');
    expect(hits.length).toBeGreaterThan(0);
    expect(g.boss!.hp).toBeLessThan(max);
    expect(all.some((e) => e.kind === 'boss' && e.act === 'attack')).toBe(true);
    expect(g.board.ice.some((x) => x > 0)).toBe(true);
  });

  it('battle: a finishing blow defeats the boss and wins the level', () => {
    const g = new Game({ ...getLevel(20), seed: 4 });
    g.boss!.hp = 1;
    const ev = g.play(...findHint(g.board)!);
    expect(ev.some((e) => e.kind === 'boss' && e.act === 'defeat')).toBe(true);
    expect(g.status).toBe('won');
  });

  it('feed: clearing the craved colour feeds the boss; fed enough rounds wins', () => {
    const g = new Game({ ...getLevel(10), seed: 6 });
    const bs = g.boss!;
    expect(bs.kind).toBe('feed');
    bs.rounds = 2;
    bs.need = 1;
    const eat = () => {
      const i = g.board.cells.findIndex((v, k) => v === bs.color && g.board.ice[k] === 0);
      return g.useHammer({ r: Math.floor(i / g.board.cols), c: i % g.board.cols });
    };
    const first = eat();
    const fed = first.find((e) => e.kind === 'boss' && e.act === 'feed');
    expect(fed && fed.kind === 'boss' && fed.act === 'feed' && fed.roundDone).toBe(true);
    expect(g.status).toBe('playing');
    eat();
    expect(g.status).toBe('won');
  });

  it('feed: other colours do not count', () => {
    const g = new Game({ ...getLevel(10), seed: 6 });
    const other = g.board.cells.findIndex((v) => v >= 0 && v !== g.boss!.color);
    const ev = g.useHammer({ r: Math.floor(other / g.board.cols), c: other % g.board.cols });
    expect(ev.some((e) => e.kind === 'boss' && e.act === 'feed')).toBe(false);
    expect(g.boss!.got).toBe(0);
  });

  it('rescue: the fairy sits in a frozen cage; breaking the ice frees her and wins', () => {
    const g = new Game({ ...getLevel(30), seed: 8 });
    expect(g.boss?.kind).toBe('rescue');
    const fi = g.board.star.findIndex((v) => v === 2);
    expect(fi).toBeGreaterThanOrEqual(0);
    expect(g.board.ice[fi]).toBe(2);
    const pos = { r: Math.floor(fi / g.board.cols), c: fi % g.board.cols };
    const all: GameEvent[] = [];
    for (let k = 0; k < 2; k++) all.push(...g.useHammer(pos));
    expect(all.some((e) => e.kind === 'boss' && e.act === 'free')).toBe(true);
    expect(g.status).toBe('won');
  });

  it('rescue: the boss reinforces the cage over time', () => {
    const g = new Game({ ...getLevel(30), seed: 8 });
    const fi = g.board.star.findIndex((v) => v === 2);
    const start = g.board.ice[fi];
    let reinforced = false;
    for (let k = 0; k < 12 && g.status === 'playing' && !reinforced; k++) {
      const ev = g.play(...findHint(g.board)!);
      if (ev.some((e) => e.kind === 'boss' && e.act === 'attack' && e.reason === 'reinforce')) reinforced = true;
    }
    expect(reinforced).toBe(true);
    const now = g.board.star.findIndex((v) => v === 2);
    if (now >= 0) expect(g.board.ice[now]).toBeGreaterThanOrEqual(Math.min(start, g.boss!.cageMax) - 1);
  });
});

describe('power-ups', () => {
  it('hammer smashes one cell without costing a move, and the board refills', () => {
    const g = new Game({ ...getLevel(1), seed: 11 });
    const moves = g.movesLeft;
    const before = g.board.cells.filter((v) => v >= 0).length;
    const ev = g.useHammer({ r: 3, c: 3 });
    expect(ev.some((e) => e.kind === 'blast')).toBe(true);
    expect(g.movesLeft).toBe(moves);
    expect(g.board.cells.filter((v) => v >= 0).length).toBe(before);
  });
  it('hammer breaks a rock', () => {
    const g = new Game({ ...getLevel(12), seed: 2 });
    const i = g.board.rock.findIndex((v) => v > 0);
    expect(i).toBeGreaterThanOrEqual(0);
    const before = g.rockCount();
    const ev = g.useHammer({ r: Math.floor(i / g.board.cols), c: i % g.board.cols });
    expect(ev.some((e) => e.kind === 'rock-break')).toBe(true);
    expect(g.rockCount()).toBeLessThan(before);
  });
  it('shuffle keeps the same gems and leaves a playable board', () => {
    const g = new Game({ ...getLevel(2), seed: 5 });
    const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
    const before = sorted(g.board.cells);
    const ev = g.useShuffle();
    expect(ev[0].kind).toBe('shuffle');
    expect(sorted(g.board.cells)).toEqual(before);
    expect(findHint(g.board)).not.toBeNull();
  });
});

describe('开局送特殊球', () => {
  it('前 20 关不送,之后上限逐渐变高(最多 4)', () => {
    expect(getLevel(20).startSpecials).toBe(0);
    expect(getLevel(21).startSpecials).toBe(2);
    expect(getLevel(40).startSpecials).toBe(3);
    expect(getLevel(500).startSpecials).toBe(4);
  });
  it('实际数量每局随机(1~上限),同一种子结果一致,而且还有步可走', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const cfg = { ...getLevel(70), seed };
      const g = new Game(cfg);
      const n = g.board.specials.filter((s) => s > 0).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
      seen.add(n);
      expect(new Game(cfg).board.specials).toEqual(g.board.specials);
      expect(findHint(g.board)).not.toBeNull();
    }
    expect(seen.size).toBeGreaterThan(1);
  });
  it('前 20 关棋盘上没有送的特殊球', () => {
    for (const n of [5, 12, 20]) expect(new Game({ ...getLevel(n), seed: 3 }).board.specials.some((s) => s > 0)).toBe(false);
  });
});
