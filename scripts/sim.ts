import { createBoard, createRng, playMove, isValidSwap, shapeMask, shapeSize, SHAPE_NAMES, type Pos, type ShapeName } from '../src/core/index';

// 随机选一步合法的走法,统计每步平均得分和消除数
function sim(shape: ShapeName, types: number, games = 40, moves = 30) {
  let score = 0, cleared = 0, makes = 0, n = 0;
  for (let g = 0; g < games; g++) {
    const rng = createRng(1000 + g);
    const { rows, cols } = shapeSize(shape);
    const b = createBoard(rng, rows, cols, types, shapeMask(shape));
    for (let m = 0; m < moves; m++) {
      const all: [Pos, Pos][] = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (const q of [{ r, c: c + 1 }, { r: r + 1, c }]) {
        if (q.r < rows && q.c < cols && isValidSwap(b, { r, c }, q)) all.push([{ r, c }, q]);
      }
      const [x, y] = all[Math.floor(rng() * all.length)];
      const ev = playMove(b, x, y, rng);
      for (const e of ev) {
        if (e.kind === 'match') { score += e.points; cleared += e.cells.length; if (e.create) makes++; }
        if (e.kind === 'blast') { score += e.points; cleared += e.cells.length; }
      }
      n++;
    }
  }
  return { score: score / n, cleared: cleared / n, makes: makes / n };
}
for (const s of SHAPE_NAMES) for (const t of [4, 5, 6]) {
  const r = sim(s, t);
  console.log(s.padEnd(9), t, '每步得分', r.score.toFixed(0).padStart(4), ' 每步消除', r.cleared.toFixed(1).padStart(5), ' 每步合成', r.makes.toFixed(2));
}
