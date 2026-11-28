import { Game, getLevel, isValidSwap, type Pos } from '../src/core/index';
// 随机机器人打怪物关:平均几步击败(机器人不会瞄准,人会更快)
for (const n of [7, 13, 19, 25, 31, 43]) {
  const lv = getLevel(n);
  let total = 0, won = 0;
  const games = 25;
  for (let g = 0; g < games; g++) {
    const game = new Game({ ...getLevel(n), seed: n * 100 + g, limit: { kind: 'moves', value: 80 } });
    // 只看怪物目标:忽略分数目标
    (game as unknown as { goals: unknown[] }).goals;
    let m = 0;
    while (game.monster && game.monster.hp > 0 && m < 80) {
      const rows = game.board.rows, cols = game.board.cols;
      const all: [Pos, Pos][] = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (const q of [{ r, c: c + 1 }, { r: r + 1, c }]) {
        if (q.r < rows && q.c < cols && isValidSwap(game.board, { r, c }, q)) all.push([{ r, c }, q]);
      }
      const [x, y] = all[Math.floor(game.rng() * all.length)];
      game.play(x, y);
      m++;
      if (game.status !== 'playing') break;
    }
    total += m;
    if (game.monster!.hp === 0) won++;
  }
  console.log(`第${n}关`, `血${lv.monster!.hp} 每${lv.monster!.every}步发作`, `步数上限${lv.limit.value}`, `随机机器人击败平均 ${(total / games).toFixed(1)} 步, 成功 ${(won / games * 100).toFixed(0)}%`);
}
