import { describe, expect, it } from 'vitest';
import { collapse, createBoard, hammerCell, findMatches, hasMoves, isValidSwap, resolve, playMove, shuffleUntilPlayable, findHint } from './board';
import { createRng } from './rng';
import { EMPTY, RAINBOW_TYPE, Special, type Board, type GameEvent } from './types';

const make = (rows: string[]): Board => ({
  rows: rows.length,
  cols: rows[0].length,
  types: 6,
  cells: rows.join('').split('').map((ch) => (ch === '.' ? EMPTY : Number(ch))),
  specials: new Array(rows.length * rows[0].length).fill(0),
  ice: new Array(rows.length * rows[0].length).fill(0),
  star: new Array(rows.length * rows[0].length).fill(0),
  fuse: new Array(rows.length * rows[0].length).fill(0),
  rock: new Array(rows.length * rows[0].length).fill(0),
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
  it('L 形(5 个球)产出爆破球,落在交换的那格', () => {
    const b = make(['0010', '2304', '5103', '4235']);
    const ev = playMove(b, { r: 0, c: 2 }, { r: 0, c: 3 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.create?.special).toBe(Special.Burst);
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

describe('冰封球', () => {
  const base = () => make(['34512', '10200', '45321']);
  it('被三连消到一次只掉一层冰,球留在原地', () => {
    const b = base();
    b.ice[1 * 5 + 4] = 2;
    const ev = playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.cells).toHaveLength(2);
    expect(m.frozen).toEqual([{ pos: { r: 1, c: 4 }, left: 1 }]);
    expect(m.thawed).toBeUndefined();
    expect(m.points).toBe(2 * 10 + 5);
  });
  it('最后一层冰被打掉时,球一起消掉', () => {
    const b = base();
    b.ice[1 * 5 + 4] = 1;
    const m = matches(playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(1)))[0];
    expect(m.cells).toHaveLength(3);
    expect(m.thawed).toEqual([{ r: 1, c: 4 }]);
    expect(m.frozen).toBeUndefined();
  });
  it('冰封的球不能被交换,哪怕对方是彩色球', () => {
    const b = base();
    b.ice[1 * 5 + 2] = 2;
    expect(isValidSwap(b, { r: 1, c: 1 }, { r: 1, c: 2 })).toBe(false);
    b.cells[1 * 5 + 1] = RAINBOW_TYPE;
    b.specials[1 * 5 + 1] = Special.Rainbow;
    expect(isValidSwap(b, { r: 1, c: 1 }, { r: 1, c: 2 })).toBe(false);
    expect(playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(1))[0].kind).toBe('invalid-swap');
  });
  it('三颗全冰封的同色球连成线也算三消:每颗掉一层冰,最后一层冰的那颗才消掉', () => {
    const b = make(['000', '123', '451']);
    b.ice[0] = 3;
    b.ice[1] = 2;
    b.ice[2] = 1;
    expect(findMatches(b)).toHaveLength(1);
    const ev: GameEvent[] = [];
    resolve(b, createRng(1), ev, null);
    const m = ev.find((x) => x.kind === 'match');
    expect(m && m.kind === 'match' ? m.frozen?.length : 0).toBe(2);
    expect(m && m.kind === 'match' ? m.thawed?.length : 0).toBe(1);
  });
  it('边缘的球不能往棋盘外换', () => {
    const b = make(['012', '120', '201']);
    expect(isValidSwap(b, { r: 1, c: 0 }, { r: 1, c: -1 })).toBe(false);
    expect(isValidSwap(b, { r: 0, c: 2 }, { r: 0, c: 3 })).toBe(false);
    expect(isValidSwap(b, { r: 0, c: 0 }, { r: -1, c: 0 })).toBe(false);
    expect(isValidSwap(b, { r: 2, c: 1 }, { r: 3, c: 1 })).toBe(false);
    expect(playMove(b, { r: 1, c: 0 }, { r: 1, c: -1 }, createRng(1))[0].kind).toBe('invalid-swap');
  });
  it('冰跟着球一起下落', () => {
    const b = make(['0', '.', '2']);
    b.cells[2] = 2;
    b.ice[0] = 2;
    collapse(b, createRng(1));
    expect(b.ice).toEqual([0, 2, 0]);
  });
  it('彩色球清某色时,冰封的同色球只掉一层冰', () => {
    const b = make(['0123', '1230', '2301', '3012']);
    b.cells[5] = RAINBOW_TYPE;
    b.specials[5] = Special.Rainbow;
    const color = b.cells[6]; // 与彩色球交换的格子
    const frozenIdx = b.cells.findIndex((v, i) => v === color && i !== 6);
    b.ice[frozenIdx] = 2;
    const total = b.cells.filter((v) => v === color).length;
    const bl = blasts(playMove(b, { r: 1, c: 1 }, { r: 1, c: 2 }, createRng(4)))[0];
    expect(bl.frozen).toHaveLength(1);
    expect(bl.frozen![0].left).toBe(1);
    expect(bl.cells).toHaveLength(total - 1 + 1); // 同色球少一个(冰封的),加上彩色球自己
  });
  it('冰封关随机对弈:冰层只减不增,棋盘始终合法', () => {
    for (let s = 1; s <= 30; s++) {
      const rng = createRng(s);
      const b = createBoard(rng, 8, 8, 5);
      for (let k = 0; k < 10; k++) b.ice[Math.floor(rng() * 64)] = 2;
      for (let i = 0; i < 25; i++) {
        const before = b.ice.reduce((x, y) => x + y, 0);
        const h = findHint(b);
        if (!h) break;
        playMove(b, h[0], h[1], rng);
        expect(b.ice.reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(before);
        expect(b.cells.includes(EMPTY)).toBe(false);
        b.cells.forEach((v, j) => {
          if (b.ice[j] > 0) expect(v).toBeGreaterThanOrEqual(0); // 冰里一定有普通球
        });
      }
    }
  });
});

describe('two stripe balls swapped', () => {
  it('is a valid swap and clears one full row plus one full column', () => {
    const b = createBoard(createRng(3), 8, 8, 6);
    // 摆两个相邻的条纹球(换位后落在 (3,3)),周围随意
    b.specials[3 * 8 + 3] = Special.StripeRow;
    b.specials[3 * 8 + 4] = Special.StripeCol;
    expect(isValidSwap(b, { r: 3, c: 3 }, { r: 3, c: 4 })).toBe(true);
    const ev = playMove(b, { r: 3, c: 3 }, { r: 3, c: 4 }, createRng(9));
    const blasts = ev.filter((e) => e.kind === 'blast');
    expect(blasts.map((e) => (e.kind === 'blast' ? e.special : 0)).sort()).toEqual([Special.StripeRow, Special.StripeCol].sort());
    const firstFall = ev.findIndex((e) => e.kind === 'fall');
    const cleared = new Set(
      ev.slice(0, firstFall).flatMap((e) => (e.kind === 'blast' || e.kind === 'match' ? e.cells.map((p) => `${p.r},${p.c}`) : [])),
    );
    // 交换后的落点是 (3,4):整行 3 + 整列 4
    for (let c = 0; c < 8; c++) expect(cleared.has(`3,${c}`)).toBe(true);
    for (let r = 0; r < 8; r++) expect(cleared.has(`${r},4`)).toBe(true);
  });
});

describe('rainbow + stripe swapped', () => {
  it('turns every ball of the stripe colour into a stripe, then fires them one by one', () => {
    const b = createBoard(createRng(3), 8, 8, 6);
    b.cells[3 * 8 + 3] = RAINBOW_TYPE;
    b.specials[3 * 8 + 3] = Special.Rainbow;
    const type = b.cells[3 * 8 + 4];
    b.specials[3 * 8 + 4] = Special.StripeRow;
    const same = b.cells.filter((v, i) => v === type && i !== 3 * 8 + 4).length;
    const ev = playMove(b, { r: 3, c: 3 }, { r: 3, c: 4 }, createRng(9));
    const conv = ev.find((e) => e.kind === 'convert');
    expect(conv && conv.kind === 'convert' && conv.cells.length).toBeGreaterThan(0);
    if (conv && conv.kind === 'convert') expect(conv.cells.length).toBeLessThanOrEqual(same);
    const stripes = ev.filter((e) => e.kind === 'blast' && (e.special === Special.StripeRow || e.special === Special.StripeCol));
    expect(stripes.length).toBeGreaterThanOrEqual(1 + (conv && conv.kind === 'convert' ? conv.cells.length : 0));
    expect(ev.findIndex((e) => e.kind === 'convert')).toBeLessThan(ev.findIndex((e) => e.kind === 'blast'));
  });
});

describe('findHint prefers big moves', () => {
  it('recommends swapping two stripe balls over an ordinary move', () => {
    const b = createBoard(createRng(3), 8, 8, 6);
    b.specials[5 * 8 + 5] = Special.StripeRow;
    b.specials[5 * 8 + 6] = Special.StripeCol;
    const h = findHint(b)!;
    expect(h.map((p) => `${p.r},${p.c}`).sort()).toEqual(['5,5', '5,6']);
  });
  it('recommends the rainbow ball when there is one', () => {
    const b = createBoard(createRng(4), 8, 8, 6);
    b.cells[2 * 8 + 2] = RAINBOW_TYPE;
    b.specials[2 * 8 + 2] = Special.Rainbow;
    const h = findHint(b)!;
    expect(h.some((p) => p.r === 2 && p.c === 2)).toBe(true);
  });
});

describe('爆破球', () => {
  const plain = () => {
    // 没有任何现成三连的 8×8 盘面,各格颜色按 (r*3+c*2) % 6 错开
    const b = createBoard(createRng(5), 8, 8, 6);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) b.cells[r * 8 + c] = (r * 3 + c * 2) % 6;
    expect(findMatches(b)).toHaveLength(0);
    return b;
  };
  const cleared = (ev: GameEvent[]) => new Set(blasts(ev).flatMap((e) => e.cells.map((p) => `${p.r},${p.c}`)));

  it('T 形产出爆破球,落在两条线的交叉处', () => {
    const b = plain();
    // 横三连 (3,2)(3,3)(3,4) + 竖线 (4,3)(5,3),交叉点 (3,3);再让 (4,3) 的同色球经交换进入
    for (const [r, c] of [[3, 2], [3, 3], [3, 4], [5, 3], [4, 2]]) b.cells[r * 8 + c] = 4;
    b.cells[4 * 8 + 3] = 5;
    // (4,2) 和 (4,3) 交换 → (4,3) 变成 0,形成 T 形
    const ev = playMove(b, { r: 4, c: 2 }, { r: 4, c: 3 }, createRng(1));
    const m = matches(ev)[0];
    expect(m.create?.special).toBe(Special.Burst);
  });

  it('爆破球被连线消到时,清掉周围 3×3', () => {
    const b = plain();
    for (const [r, c] of [[4, 3], [4, 4], [3, 5]]) b.cells[r * 8 + c] = 4;
    b.cells[4 * 8 + 5] = 5;
    b.specials[4 * 8 + 4] = Special.Burst;
    // (3,5) 下移到 (4,5):横三连 (4,3)(4,4)(4,5),中间是爆破球
    const ev = playMove(b, { r: 3, c: 5 }, { r: 4, c: 5 }, createRng(1));
    const burst = blasts(ev).find((e) => e.special === Special.Burst)!;
    expect(burst).toBeTruthy();
    expect(burst.origin).toEqual({ r: 4, c: 4 });
    expect(burst.cells.length).toBeGreaterThanOrEqual(5);
    expect(burst.cells.every((p) => Math.abs(p.r - 4) <= 1 && Math.abs(p.c - 4) <= 1)).toBe(true);
  });

  it('两个爆破球互换:清 5×5', () => {
    const b = plain();
    b.specials[4 * 8 + 4] = Special.Burst;
    b.specials[4 * 8 + 5] = Special.Burst;
    expect(isValidSwap(b, { r: 4, c: 4 }, { r: 4, c: 5 })).toBe(true);
    const ev = playMove(b, { r: 4, c: 4 }, { r: 4, c: 5 }, createRng(2));
    const first = blasts(ev)[0];
    expect(first.special).toBe(Special.Burst);
    expect(first.cells).toHaveLength(25);
    expect(first.cells.every((p) => Math.abs(p.r - 4) <= 2 && Math.abs(p.c - 5) <= 2)).toBe(true);
  });

  it('爆破球 + 条纹球互换:3 行加 3 列', () => {
    const b = plain();
    b.specials[4 * 8 + 4] = Special.Burst;
    b.specials[4 * 8 + 5] = Special.StripeRow;
    expect(isValidSwap(b, { r: 4, c: 4 }, { r: 4, c: 5 })).toBe(true);
    const ev = playMove(b, { r: 4, c: 4 }, { r: 4, c: 5 }, createRng(2));
    const set = cleared(ev);
    for (const r of [3, 4, 5]) for (let c = 0; c < 8; c++) expect(set.has(`${r},${c}`)).toBe(true);
    for (const c of [4, 5, 6]) for (let r = 0; r < 8; r++) expect(set.has(`${r},${c}`)).toBe(true);
  });

  it('彩色球 + 爆破球互换:同色球先全变成爆破球,再逐个引爆', () => {
    const b = plain();
    b.cells[3 * 8 + 3] = RAINBOW_TYPE;
    b.specials[3 * 8 + 3] = Special.Rainbow;
    const type = b.cells[3 * 8 + 4];
    b.specials[3 * 8 + 4] = Special.Burst;
    const ev = playMove(b, { r: 3, c: 3 }, { r: 3, c: 4 }, createRng(9));
    const conv = ev.find((e) => e.kind === 'convert');
    expect(conv && conv.kind === 'convert' && conv.cells.length).toBeGreaterThan(0);
    if (conv && conv.kind === 'convert') expect(conv.cells.every((c) => c.special === Special.Burst)).toBe(true);
    const bursts = blasts(ev).filter((e) => e.special === Special.Burst);
    expect(bursts.length).toBeGreaterThan(1);
    void type;
  });
});

describe('特殊球连锁', () => {
  it('锤子砸条纹球,整行照样被清', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 2] = Special.StripeRow;
    const ev = hammerCell(b, createRng(1), { r: 2, c: 2 });
    const blast = ev.find((e) => e.kind === 'blast');
    expect(blast && blast.kind === 'blast' && blast.special).toBe(Special.StripeRow);
  });
  it('条纹球的线上还有别的条纹球,会接着发动', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 0] = Special.StripeRow;
    b.specials[2 * 5 + 4] = Special.StripeCol;
    const ev = hammerCell(b, createRng(1), { r: 2, c: 0 });
    const origins = ev.flatMap((e) => (e.kind === 'blast' ? [`${e.origin.r},${e.origin.c}`] : []));
    expect(origins).toContain('2,0');
    expect(origins).toContain('2,4');
  });
  it('冰封的条纹球被打到只掉冰,不发动;最后一层碎了才发动', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 0] = Special.StripeRow;
    b.specials[2 * 5 + 4] = Special.StripeCol;
    b.ice[2 * 5 + 4] = 2;
    const ev = hammerCell(b, createRng(1), { r: 2, c: 0 });
    const origins = ev.flatMap((e) => (e.kind === 'blast' ? [`${e.origin.r},${e.origin.c}`] : []));
    expect(origins).not.toContain('2,4');
    expect(b.specials[2 * 5 + 4]).toBe(Special.StripeCol);
    expect(b.ice[2 * 5 + 4]).toBe(1);
  });
  it('同一轮里被两个特殊球先后扫到的冰封球,每被扫一次掉一层冰(二次触发的也算)', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 0] = Special.StripeRow; // 被锤子砸中,第一次发动
    b.specials[2 * 5 + 1] = Special.StripeRow; // 被第一道线扫到,二次触发,同样扫整行
    b.ice[2 * 5 + 3] = 3; // 在这一行上的冰封球
    hammerCell(b, createRng(1), { r: 2, c: 0 });
    expect(b.ice[2 * 5 + 3]).toBe(1); // 两道线各掉一层:3 → 1
  });
  it('冰封球被一轮里的多次扫荡打光冰壳,就算碎了:冰封的条纹球也跟着发动', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 0] = Special.StripeRow;
    b.specials[2 * 5 + 1] = Special.StripeRow;
    b.specials[2 * 5 + 3] = Special.StripeCol;
    b.ice[2 * 5 + 3] = 2; // 两道线刚好打碎
    const ev = hammerCell(b, createRng(1), { r: 2, c: 0 });
    const origins = ev.flatMap((e) => (e.kind === 'blast' ? [`${e.origin.r},${e.origin.c}`] : []));
    expect(origins).toContain('2,3');
  });
  it('只被扫到一次的冰封球仍然只掉一层', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 0] = Special.StripeRow;
    b.ice[2 * 5 + 3] = 3;
    hammerCell(b, createRng(1), { r: 2, c: 0 });
    expect(b.ice[2 * 5 + 3]).toBe(2);
  });
  it('彩色球被条纹球扫到会发动,清掉全盘和这颗条纹球同色的球', () => {
    const b = make(['01201', '10120', '21012', '02102', '10201']);
    b.specials[2 * 5 + 0] = Special.StripeRow; // 颜色 2
    b.specials[2 * 5 + 3] = Special.Rainbow;
    b.cells[2 * 5 + 3] = RAINBOW_TYPE;
    const same = b.cells.filter((v, i) => v === 2 && i !== 2 * 5 + 0).length;
    const ev = hammerCell(b, createRng(1), { r: 2, c: 0 });
    const rb = ev.find((e) => e.kind === 'blast' && e.special === Special.Rainbow);
    expect(rb).toBeTruthy();
    if (rb && rb.kind === 'blast') expect(rb.type).toBe(2);
    // 所有颜色 2 的球都被清掉(之后会掉落补新球,所以看 blast 事件的格子总数)
    const cleared = new Set<string>();
    for (const e of ev) {
      if (e.kind === 'fall' || e.kind === 'spawn') break;
      if (e.kind === 'blast') e.cells.forEach((p) => cleared.add(`${p.r},${p.c}`));
    }
    expect(cleared.size).toBeGreaterThanOrEqual(same);
  });
  it('换到普通球:清掉那颗球的颜色,即使这颗球同时和另外两颗连成三个', () => {
    // 彩色球在 (2,2),和下面 (3,2) 的球 1 互换后,球 1 落到 (2,2),与 (2,0)(2,1) 连成 1-1-1
    const b = make(['02020', '20202', '11001', '02120', '20202']);
    b.cells[2 * 5 + 2] = RAINBOW_TYPE;
    b.specials[2 * 5 + 2] = Special.Rainbow;
    const ones: number[] = [];
    b.cells.forEach((v, i) => v === 1 && ones.push(i));
    const ev = playMove(b, { r: 2, c: 2 }, { r: 3, c: 2 }, createRng(1));
    const cleared = new Set<number>();
    for (const e of ev) {
      if (e.kind === 'fall') break;
      if (e.kind === 'blast' || e.kind === 'match') e.cells.forEach((p) => cleared.add(p.r * 5 + p.c));
    }
    expect(ev.some((e) => e.kind === 'blast' && e.special === Special.Rainbow)).toBe(true);
    for (const i of ones) expect(cleared.has(i)).toBe(true);
  });
});

describe('冰 × 特殊球 进阶用例', () => {
  const G = () => make(['01201', '10120', '21012', '02102', '10201']);
  const at = (r: number, c: number) => r * 5 + c;
  type Hit = { left: number } | { thawed: true } | null;
  /** 这一手之后,某个格子(第一次被清到时)的冰状态:剩几层 / 碎了 / 没被打到 */
  const iceOf = (ev: GameEvent[], r: number, c: number): Hit => {
    for (const e of ev) {
      if (e.kind !== 'match' && e.kind !== 'blast') continue;
      if (e.combo > 1) continue; // 只看第 1 轮;后面补进来的球再连消是另一回事
      const f = e.frozen?.find((x) => x.pos.r === r && x.pos.c === c);
      if (f) return { left: f.left };
      if (e.thawed?.some((p) => p.r === r && p.c === c)) return { thawed: true };
    }
    return null;
  };

  it('两个条纹球互换:横线和竖线都扫到的冰封球掉两层;只被一道线扫到的掉一层', () => {
    const b = G();
    b.specials[at(2, 1)] = Special.StripeRow;
    b.specials[at(2, 2)] = Special.StripeCol;
    b.ice[at(2, 4)] = 3; // 只在横线上
    b.ice[at(0, 2)] = 3; // 只在竖线上
    const ev = playMove(b, { r: 2, c: 1 }, { r: 2, c: 2 }, createRng(1));
    expect(iceOf(ev, 2, 4)).toEqual({ left: 2 });
    expect(iceOf(ev, 0, 2)).toEqual({ left: 2 });
  });

  it('爆破球 + 条纹球互换(3 行 + 3 列):行列交叉处的冰封球被两道线扫到,掉两层', () => {
    const b = G();
    b.specials[at(2, 1)] = Special.Burst;
    b.specials[at(2, 2)] = Special.StripeRow;
    b.ice[at(1, 1)] = 3; // 第 1 行和第 1 列的交叉处
    b.ice[at(0, 1)] = 3; // 只在第 1 列上
    b.ice[at(4, 4)] = 3; // 不在任何一道线上
    const ev = playMove(b, { r: 2, c: 1 }, { r: 2, c: 2 }, createRng(1));
    expect(iceOf(ev, 1, 1)).toEqual({ left: 1 });
    expect(iceOf(ev, 0, 1)).toEqual({ left: 2 });
    expect(iceOf(ev, 4, 4)).toBeNull();
  });

  it('冰壳层数不够扛两道线:交叉处的冰封球直接碎掉,算解冻', () => {
    const b = G();
    b.specials[at(2, 1)] = Special.Burst;
    b.specials[at(2, 2)] = Special.StripeRow;
    b.ice[at(1, 1)] = 2;
    const ev = playMove(b, { r: 2, c: 1 }, { r: 2, c: 2 }, createRng(1));
    expect(iceOf(ev, 1, 1)).toEqual({ thawed: true });
  });

  it('彩色球 + 条纹球互换:变出来的每个条纹球(二次触发)扫过冰封球,都各掉一层', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const b = G();
      b.specials[at(2, 0)] = Special.StripeRow; // 颜色 2 的条纹球
      b.specials[at(2, 1)] = Special.Rainbow;
      b.cells[at(2, 1)] = RAINBOW_TYPE;
      // 在一个不是颜色 2 的位置放一个冰封球
      const fr = [0, 1, 2, 3, 4].map((c) => [4, c]).find(([r, c]) => b.cells[at(r, c)] !== 2 && b.cells[at(r, c)] >= 0)!;
      b.ice[at(fr[0], fr[1])] = 4;
      const ev = playMove(b, { r: 2, c: 0 }, { r: 2, c: 1 }, createRng(seed));
      const conv = ev.find((e) => e.kind === 'convert');
      expect(conv).toBeTruthy();
      if (!conv || conv.kind !== 'convert') continue;
      // 所有会发动的条纹球:原来那颗 + 每个变出来的
      const beams = [{ r: 2, c: 0, sp: Special.StripeRow }, ...conv.cells.map((x) => ({ r: x.pos.r, c: x.pos.c, sp: x.special }))];
      const crossing = beams.filter((x) => (x.sp === Special.StripeRow ? x.r === fr[0] : x.c === fr[1])).length;
      const got = iceOf(ev, fr[0], fr[1]);
      if (crossing === 0) expect(got).toBeNull();
      else if (crossing >= 4) expect(got).toEqual({ thawed: true });
      else expect(got).toEqual({ left: 4 - crossing });
    }
  });

  it('彩色球 + 彩色球:全盘都被清到一次,冰封球各掉一层', () => {
    const b = G();
    b.specials[at(2, 1)] = Special.Rainbow;
    b.cells[at(2, 1)] = RAINBOW_TYPE;
    b.specials[at(2, 2)] = Special.Rainbow;
    b.cells[at(2, 2)] = RAINBOW_TYPE;
    b.ice[at(0, 0)] = 3;
    b.ice[at(4, 4)] = 1;
    const ev = playMove(b, { r: 2, c: 1 }, { r: 2, c: 2 }, createRng(1));
    expect(iceOf(ev, 0, 0)).toEqual({ left: 2 });
    expect(iceOf(ev, 4, 4)).toEqual({ thawed: true });
  });

  it('连锁碎冰:冰封的条纹球被前面的线扫到碎了,会接着发动,它的线再去打别的冰', () => {
    const b = G();
    b.specials[at(2, 0)] = Special.StripeRow;
    b.specials[at(2, 3)] = Special.StripeCol;
    b.ice[at(2, 3)] = 1; // 最后一层:被第一道线扫到就碎、就发动
    b.ice[at(0, 3)] = 3; // 在它的竖线上
    const ev = hammerCell(b, createRng(1), { r: 2, c: 0 });
    const origins = ev.flatMap((e) => (e.kind === 'blast' ? [`${e.origin.r},${e.origin.c}`] : []));
    expect(origins).toContain('2,3');
    expect(iceOf(ev, 0, 3)).toEqual({ left: 2 });
  });

  it('三消 + 特殊球的线同时打到同一个冰封球:三消算一次,线算一次', () => {
    const b = make(['00012', '12301', '23120', '31203', '20312']);
    b.specials[at(1, 0)] = Special.StripeRow; // 稍后被砸,扫第 1 行
    b.ice[at(0, 1)] = 3; // 在第 0 行的三连(0,0,0)里;不在第 1 行
    b.ice[at(1, 3)] = 3; // 在第 1 行上
    const ev = hammerCell(b, createRng(1), { r: 1, c: 0 });
    expect(iceOf(ev, 1, 3)).toEqual({ left: 2 });
  });

  it('锤子砸一个冰封球只算一击,不会因为"自己是起点"多算', () => {
    const b = G();
    b.specials[at(2, 2)] = Special.StripeRow;
    b.ice[at(2, 2)] = 3;
    const ev = hammerCell(b, createRng(1), { r: 2, c: 2 });
    expect(b.ice[at(2, 2)]).toBe(2);
    expect(ev.some((e) => e.kind === 'blast' && e.special === Special.StripeRow)).toBe(false);
  });

  it('模糊测试:随机冰 + 随机特殊球 + 随机合法走棋,冰层永远不会变多、不会为负,冰不会长在空格上', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const rng = createRng(seed);
      const b = createBoard(rng, 7, 7, 5);
      for (let k = 0; k < 10; k++) b.ice[Math.floor(rng() * 49)] = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < 6; k++) {
        const i = Math.floor(rng() * 49);
        if (b.cells[i] >= 0) b.specials[i] = [Special.StripeRow, Special.StripeCol, Special.Burst, Special.Rainbow][Math.floor(rng() * 4)];
        if (b.specials[i] === Special.Rainbow) b.cells[i] = RAINBOW_TYPE;
      }
      for (let step = 0; step < 6; step++) {
        const moves: [number, number, number, number][] = [];
        for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
          if (c < 6 && isValidSwap(b, { r, c }, { r, c: c + 1 })) moves.push([r, c, r, c + 1]);
          if (r < 6 && isValidSwap(b, { r, c }, { r: r + 1, c })) moves.push([r, c, r + 1, c]);
        }
        if (!moves.length) break;
        const [r1, c1, r2, c2] = moves[Math.floor(rng() * moves.length)];
        const before = b.ice.reduce((a, x) => a + x, 0);
        playMove(b, { r: r1, c: c1 }, { r: r2, c: c2 }, rng);
        const after = b.ice.reduce((a, x) => a + x, 0);
        expect(after).toBeLessThanOrEqual(before);
        for (let i = 0; i < b.ice.length; i++) {
          expect(b.ice[i]).toBeGreaterThanOrEqual(0);
          if (b.ice[i] > 0) expect([EMPTY, -3]).not.toContain(b.cells[i]); // 冰不会长在空格/洞上(彩色球的类型是负数,但它是真球)
        }
      }
    }
  });
});
