import { describe, expect, it } from 'vitest';
import { collapse, createBoard, findMatches, hasMoves, isValidSwap, playMove, shuffleUntilPlayable, findHint } from './board';
import { createRng } from './rng';
import { EMPTY, type Board } from './types';

const make = (rows: string[]): Board => ({
  rows: rows.length,
  cols: rows[0].length,
  types: 6,
  cells: rows.join('').split('').map((ch) => (ch === '.' ? EMPTY : Number(ch))),
});

describe('rng', () => {
  it('同一种子序列一致', () => {
    const a = createRng(42), b = createRng(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });
});

describe('createBoard', () => {
  it('多种子下开局无三连且有可走步', () => {
    for (let s = 1; s <= 200; s++) {
      const b = createBoard(createRng(s), 8, 8, 6);
      expect(findMatches(b)).toHaveLength(0);
      expect(hasMoves(b)).toBe(true);
      expect(b.cells.every((v) => v >= 0 && v < 6)).toBe(true);
    }
  });
  it('同一种子棋盘一致', () => {
    expect(createBoard(createRng(7), 8, 8, 6).cells).toEqual(createBoard(createRng(7), 8, 8, 6).cells);
  });
});

describe('findMatches', () => {
  it('横三连', () => {
    const g = findMatches(make(['000', '123', '451']));
    expect(g).toHaveLength(1);
    expect(g[0].cells).toHaveLength(3);
  });
  it('L 形合并成一组', () => {
    const g = findMatches(make(['000', '1 0'.replace(' ', '2'), '320'.replace('0', '0')]));
    expect(g).toHaveLength(1);
    expect(g[0].cells).toHaveLength(5);
  });
  it('两连不算', () => {
    expect(findMatches(make(['001', '234', '512']))).toHaveLength(0);
  });
});

describe('isValidSwap', () => {
  const b = make(['012', '345', '012']);
  it('交换后成三连才合法', () => {
    expect(isValidSwap(b, { r: 0, c: 0 }, { r: 1, c: 0 })).toBe(false);
    expect(isValidSwap(b, { r: 0, c: 0 }, { r: 0, c: 1 })).toBe(false);
  });
  it('可行的一步', () => {
    const c = make(['100', '011', '345']);
    expect(isValidSwap(c, { r: 0, c: 0 }, { r: 1, c: 0 })).toBe(true);
    expect(isValidSwap(c, { r: 0, c: 0 }, { r: 1, c: 1 })).toBe(false); // 不相邻
  });
});

describe('collapse', () => {
  it('下落后没有空格', () => {
    const b = make(['0.1', '2.3', '4..']);
    const { moves, spawns } = collapse(b, createRng(1));
    expect(b.cells.includes(EMPTY)).toBe(false);
    expect(moves.length).toBeGreaterThan(0);
    expect(spawns.length).toBe(4);
  });
});

describe('playMove', () => {
  it('非法交换不改变棋盘', () => {
    const b = createBoard(createRng(3), 8, 8, 6);
    const before = [...b.cells];
    const ev = playMove(b, { r: 0, c: 0 }, { r: 7, c: 7 }, createRng(1));
    expect(ev).toEqual([{ kind: 'invalid-swap', a: { r: 0, c: 0 }, b: { r: 7, c: 7 } }]);
    expect(b.cells).toEqual(before);
  });
  it('多局随机对弈:结算后无三连、无空格、有可走步,且同种子结果一致', () => {
    for (let s = 1; s <= 50; s++) {
      const run = () => {
        const rng = createRng(s);
        const b = createBoard(rng, 8, 8, 6);
        const log: unknown[] = [];
        for (let i = 0; i < 30; i++) {
          const h = findHint(b)!;
          log.push(playMove(b, h[0], h[1], rng));
          expect(findMatches(b)).toHaveLength(0);
          expect(b.cells.includes(EMPTY)).toBe(false);
          expect(hasMoves(b)).toBe(true);
        }
        return JSON.stringify(log);
      };
      expect(run()).toBe(run());
    }
  });
  it('事件顺序:swap 在前,match 后跟 fall/spawn,连锁 combo 递增', () => {
    const rng = createRng(11);
    const b = createBoard(rng, 8, 8, 6);
    const h = findHint(b)!;
    const ev = playMove(b, h[0], h[1], rng);
    expect(ev[0].kind).toBe('swap');
    expect(ev[1].kind).toBe('match');
    const combos = ev.filter((e) => e.kind === 'match').map((e) => (e as { combo: number }).combo);
    expect(combos[0]).toBe(1);
    expect([...combos].sort((a, b) => a - b)).toEqual(combos);
  });
});

describe('shuffle', () => {
  it('洗牌后可玩', () => {
    const b = make(['01010101', '10101010', '01010101', '10101010', '01010101', '10101010', '01010101', '10101010']);
    shuffleUntilPlayable(b, createRng(5));
    expect(findMatches(b)).toHaveLength(0);
    expect(hasMoves(b)).toBe(true);
  });
});
