import { describe, expect, it } from 'vitest';
import { collapse, createBoard, findMatches, hasMoves, isValidSwap, playMove, shuffleUntilPlayable, findHint } from './board';
import { createRng } from './rng';
import { EMPTY, RAINBOW_TYPE, Special, type Board, type GameEvent } from './types';

const make = (rows: string[]): Board => ({
  rows: rows.length,
  cols: rows[0].length,
  types: 6,
  cells: rows.join('').split('').map((ch) => (ch === '.' ? EMPTY : Number(ch))),
  specials: new Array(rows.length * rows[0].length).fill(0),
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

const blasts = (ev: GameEvent[]) => ev.filter((e): e is Extract<GameEvent, { kind: 'blast' }> => e.kind === 'blast');
const matches = (ev: GameEvent[]) => ev.filter((e): e is Extract<GameEvent, { kind: 'match' }> => e.kind === 'match');

function expectSettled(b: Board) {
  expect(findMatches(b)).toHaveLength(0);
  expect(b.cells.includes(EMPTY)).toBe(false);
  b.cells.forEach((v, i) => {
    if (b.specials[i] === Special.Rainbow) expect(v).toBe(RAINBOW_TYPE);
    else expect(v).toBeGreaterThanOrEqual(0);
  });
}

describe('特殊球产出', () => {
  it('横着 4 连产出清整行的条纹球,落在玩家交换的那格', () => {
    const b = make(['0010', '2301', '5123']);
    const ev = playMove(b, { r: 0, c: 2 }, { r: 1, c: 2 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.create).toEqual({ pos: { r: 0, c: 2 }, type: 0, special: Special.StripeRow });
    expect(m.cells).toHaveLength(3); // 4 个里留下 1 个变成特殊球
  });
  it('竖着 4 连产出清整列的条纹球', () => {
    const b = make(['01', '10', '03', '04', '52']);
    const ev = playMove(b, { r: 1, c: 0 }, { r: 1, c: 1 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.create?.special).toBe(Special.StripeCol);
    expect(m.create?.pos).toEqual({ r: 1, c: 0 });
  });
  it('L 形(5 个球)产出条纹球,落在交换的那格', () => {
    const b = make(['0010', '2304', '5103', '4235']);
    const ev = playMove(b, { r: 0, c: 2 }, { r: 0, c: 3 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.create?.special).toBe(Special.StripeRow);
    expect(m.create?.pos).toEqual({ r: 0, c: 2 });
    expect(m.cells).toHaveLength(4);
  });
  it('3 个球的普通三连不产出特殊球', () => {
    const b = make(['001', '230', '451']);
    const ev = playMove(b, { r: 0, c: 2 }, { r: 1, c: 2 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.cells).toHaveLength(3);
    expect(m.create).toBeUndefined();
  });
  it('5 连产出彩色球,彩色球没有颜色且不会参与普通三连', () => {
    const b = make(['00100', '23040', '12345']);
    const ev = playMove(b, { r: 0, c: 2 }, { r: 1, c: 2 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.create).toEqual({ pos: { r: 0, c: 2 }, type: RAINBOW_TYPE, special: Special.Rainbow });
    expect(m.cells).toHaveLength(4);
  });
});

describe('特殊球发动', () => {
  it('条纹球不能靠交换直接发动:换完没有三连就弹回', () => {
    const b = make(['012', '345', '012']);
    b.specials[0] = Special.StripeRow;
    expect(isValidSwap(b, { r: 0, c: 0 }, { r: 0, c: 1 })).toBe(false);
    const ev = playMove(b, { r: 0, c: 0 }, { r: 0, c: 1 }, createRng(1));
    expect(ev[0].kind).toBe('invalid-swap');
  });
  it('条纹球连成三个被消掉时,发动并清整行', () => {
    const b = make(['34512', '10200', '45321']);
    b.specials[1 * 5 + 1] = Special.StripeRow;
    const ev = playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(2));
    const m = matches(ev)[0];
    expect(m.cells).toHaveLength(3);
    const bl = blasts(ev)[0];
    expect(bl.special).toBe(Special.StripeRow);
    expect(bl.origin).toEqual({ r: 1, c: 2 });
    expect(bl.cells).toHaveLength(2); // 整行 5 个,其中 3 个已在三连里
    expect(bl.cells.every((p) => p.r === 1)).toBe(true);
    expectSettled(b);
  });
  it('竖条纹连成三个被消掉时,清整列', () => {
    const b = make(['314', '503', '452', '304', '503']);
    b.specials[1 * 3 + 1] = Special.StripeCol;
    const ev = playMove(b, { r: 1, c: 1 }, { r: 2, c: 1 }, createRng(2));
    const bl = blasts(ev)[0];
    expect(bl.special).toBe(Special.StripeCol);
    expect(bl.cells).toHaveLength(2);
    expect(bl.cells.every((p) => p.c === 1)).toBe(true);
    expectSettled(b);
  });
  it('条纹球波及另一个条纹球时,会连锁发动', () => {
    const b = make(['34512', '10200', '45321']);
    b.specials[1 * 5 + 1] = Special.StripeRow;
    b.specials[1 * 5 + 0] = Special.StripeCol; // 在第 1 行里,被波及后清第 0 列
    const ev = playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(3));
    const bs = blasts(ev);
    expect(bs[0].special).toBe(Special.StripeRow);
    expect(bs[1].special).toBe(Special.StripeCol);
    expect(bs[1].origin).toEqual({ r: 1, c: 0 });
    expect(bs[1].cells.every((p) => p.c === 0 && p.r !== 1)).toBe(true);
    expectSettled(b);
  });
  it('彩色球与某色交换,清掉全盘该色和自己', () => {
    const b = make(['0123', '1230', '2301', '3012']);
    b.cells[1 * 4 + 1] = RAINBOW_TYPE;
    b.specials[1 * 4 + 1] = Special.Rainbow;
    const color = b.cells[1 * 4 + 2];
    const expectCount = b.cells.filter((v) => v === color).length;
    const ev = playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(4));
    const bl = blasts(ev)[0];
    expect(bl.special).toBe(Special.Rainbow);
    expect(bl.type).toBe(color);
    expect(bl.cells).toHaveLength(expectCount + 1);
    expectSettled(b);
  });
  it('两个彩色球交换,清掉全盘', () => {
    const b = make(['0123', '1230', '2301', '3012']);
    for (const i of [5, 6]) {
      b.cells[i] = RAINBOW_TYPE;
      b.specials[i] = Special.Rainbow;
    }
    const ev = playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(5));
    const bl = blasts(ev)[0];
    expect(bl.type).toBe(-1);
    expect(bl.cells).toHaveLength(16);
    expectSettled(b);
  });
  it('彩色球可以和任意相邻格交换(哪怕颜色相同不能成三连)', () => {
    const b = make(['0123', '1230', '2301']);
    b.cells[0] = RAINBOW_TYPE;
    b.specials[0] = Special.Rainbow;
    expect(isValidSwap(b, { r: 0, c: 0 }, { r: 0, c: 1 })).toBe(true);
  });
});

describe('特殊球随机对弈', () => {
  it('多局对弈后棋盘始终合法,并且确实出现过特殊球', () => {
    let seen = 0;
    for (let s = 1; s <= 80; s++) {
      const rng = createRng(s);
      const b = createBoard(rng, 8, 8, 4); // 颜色少一点更容易 4/5 连
      for (let i = 0; i < 40; i++) {
        const h = findHint(b)!;
        playMove(b, h[0], h[1], rng);
        expectSettled(b);
        seen += b.specials.filter((x) => x !== 0).length;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
