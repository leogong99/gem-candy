import { describe, expect, it } from 'vitest';
import { createRng } from './rng';
import { createBoard, isValidSwap, playMove } from './board';
import { RAINBOW_TYPE, Special, type GameEvent } from './types';

describe('炸弹/宝石/石头 在所有清除路径上都生效(含新特殊球生成格)', () => {
  it('I1 + I2', () => {
    const viol: string[] = [];
    let moves = 0, createdOnBomb = 0;
    for (let seed = 1; seed <= 400 && viol.length < 6; seed++) {
      const rng = createRng(seed);
      const b = createBoard(rng, 7, 7, 5);
      const N = 49;
      for (let k = 0; k < 8; k++) b.fuse[Math.floor(rng() * N)] = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < 5; k++) b.star[Math.floor(rng() * N)] = 1;
      for (let k = 0; k < 5; k++) b.rock[Math.floor(rng() * N)] = 1;
      for (let k = 0; k < 8; k++) b.ice[Math.floor(rng() * N)] = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < 6; k++) {
        const i = Math.floor(rng() * N);
        if (b.ice[i] > 0) continue;
        b.specials[i] = [Special.StripeRow, Special.StripeCol, Special.Burst, Special.Rainbow][Math.floor(rng() * 4)];
        if (b.specials[i] === Special.Rainbow) b.cells[i] = RAINBOW_TYPE;
      }
      for (let step = 0; step < 6 && viol.length < 6; step++) {
        const mv: [number, number, number, number][] = [];
        for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
          if (c < 6 && isValidSwap(b, { r, c }, { r, c: c + 1 })) mv.push([r, c, r, c + 1]);
          if (r < 6 && isValidSwap(b, { r, c }, { r: r + 1, c })) mv.push([r, c, r + 1, c]);
        }
        if (!mv.length) break;
        const [r1, c1, r2, c2] = mv[Math.floor(rng() * mv.length)];
        // 交换后、结算前的快照(playMove 内部先交换)
        const snap = { fuse: [...b.fuse], star: [...b.star], rock: [...b.rock], ice: [...b.ice] };
        const sw = (a: number[]) => { const t = [...a]; const i = r1 * 7 + c1, j = r2 * 7 + c2; [t[i], t[j]] = [t[j], t[i]]; return t; };
        const pre = { fuse: sw(snap.fuse), star: sw(snap.star), rock: sw(snap.rock), ice: sw(snap.ice) };
        const ev: GameEvent[] = playMove(b, { r: r1, c: c1 }, { r: r2, c: c2 }, rng);
        moves++;
        // 只检查第 1 轮(位置还没因为下落而变)
        const defused = new Set<string>(), starred = new Set<string>(), rocked = new Set<string>();
        // 分轮:遇到第一个 fall 之前的都是第 1 轮
        const first: GameEvent[] = [];
        for (const e of ev) { if (e.kind === 'fall') break; first.push(e); }
        for (const e of first) {
          if (e.kind === 'bomb-defuse') e.cells.forEach((p) => defused.add(`${p.r},${p.c}`));
          if (e.kind === 'star-collect') e.cells.forEach((p) => starred.add(`${p.r},${p.c}`));
          if (e.kind === 'rock-break') e.cells.forEach((p) => rocked.add(`${p.r},${p.c}`));
        }
        const cleared = new Set<string>();
        for (const e of first) {
          if ((e.kind === 'match' || e.kind === 'blast')) e.cells.forEach((p) => cleared.add(`${p.r},${p.c}`));
          if (e.kind === 'match' && e.create) {
            const k = `${e.create.pos.r},${e.create.pos.c}`;
            const i = e.create.pos.r * 7 + e.create.pos.c;
            if (pre.fuse[i] > 0) { createdOnBomb++; if (!defused.has(k)) viol.push(`I2 seed${seed} step${step}: 新特殊球生成在炸弹球上(${k}),炸弹没拆`); }
            if (pre.star[i] > 0 && !starred.has(k)) viol.push(`I2 seed${seed} step${step}: 新特殊球生成在宝石球上(${k}),宝石没收`);
            if (pre.rock[i] > 0 && !rocked.has(k)) viol.push(`I2 seed${seed} step${step}: 新特殊球生成在石头球上(${k}),石头没碎`);
          }
        }
        for (const k of cleared) {
          const [r, c] = k.split(',').map(Number); const i = r * 7 + c;
          if (pre.fuse[i] > 0 && !defused.has(k)) viol.push(`I1 seed${seed} step${step}: 清除了炸弹球 ${k} 但没拆`);
          if (pre.star[i] > 0 && !starred.has(k)) viol.push(`I1 seed${seed} step${step}: 清除了宝石球 ${k} 但没收`);
          if (pre.rock[i] > 0 && !rocked.has(k)) viol.push(`I1 seed${seed} step${step}: 清除了石头球 ${k} 但没碎`);
        }
      }
    }
    expect(createdOnBomb).toBeGreaterThan(0);
    expect(viol).toEqual([]);
  });
});
