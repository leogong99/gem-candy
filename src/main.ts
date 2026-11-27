import { createBoard, createRng } from './core/index';
import { BoardView } from './render/boardView';

const host = document.getElementById('app')!;
const view = new BoardView(host);
const rng = createRng(Math.floor(Math.random() * 1e9));
const board = createBoard(rng, 8, 8, 6);
view.build(board);

view.renderer.setAnimationLoop((time) => {
  // 宝石轻微浮动,先确认画面是活的
  for (let r = 0; r < board.rows; r++) {
    for (let c = 0; c < board.cols; c++) {
      const m = view.meshAt(r, c);
      if (m) m.position.z = Math.sin(time / 600 + r * 0.7 + c * 0.9) * 0.04;
    }
  }
  view.render();
});
