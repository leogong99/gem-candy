import { Game, findHint, isValidSwap, getLevel, SHAPE_NAMES, type Pos, type ShapeName } from '../src/core/index';
// 随机机器人打冰:平均几步打碎全部冰
function run(shape: ShapeName, types: number, count: number, layers: number, games = 30) {
  let total = 0, solved = 0;
  for (let g = 0; g < games; g++) {
    const game = new Game({ id: 1, seed: 500 + g, shape, types, limit: { kind: 'moves', value: 80 }, goals: [{ kind: 'ice', target: 0 }], ice: { count, layers } });
    let m = 0;
    while (game.status === 'playing' && m < 80) {
      const rows = game.board.rows, cols = game.board.cols;
      const all: [Pos, Pos][] = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (const q of [{ r, c: c + 1 }, { r: r + 1, c }]) {
        if (q.r < rows && q.c < cols && isValidSwap(game.board, { r, c }, q)) all.push([{ r, c }, q]);
      }
      const [x, y] = all[Math.floor(game.rng() * all.length)];
      game.play(x, y);
      m++;
    }
    total += m;
    if (game.status === 'won') solved++;
  }
  return { avg: total / games, solved: solved / games };
}
for (const [shape, types] of [['small', 5], ['square', 5], ['heart', 5], ['diamond', 6], ['cross', 6]] as [ShapeName, number][]) {
  for (const [count, layers] of [[4, 2], [8, 2], [8, 3], [12, 3]]) {
    const r = run(shape, types, count, layers);
    console.log(shape.padEnd(8), types, `冰${count}个×${layers}层`, '随机机器人平均', r.avg.toFixed(1), '步,通关率', (r.solved * 100).toFixed(0) + '%');
  }
}
