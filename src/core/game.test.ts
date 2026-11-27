import { describe, expect, it } from 'vitest';
import { Game, Tally, type LevelConfig } from './game';
import { findHint } from './board';
import { createBoard, shapeMask, shapeSize, SHAPE_NAMES, getLevel, SHAPES, type Board } from './index';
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
