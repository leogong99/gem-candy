import { createBoard, createRng, findHint, playMove, RAINBOW_TYPE, Special, type Board, type Pos } from './core';
import { unlockAudio, sfx } from './audio/sfx';
import { BoardView } from './render/boardView';
import { FpsPanel } from './debug/fpsPanel';

const host = document.getElementById('app')!;
const scoreEl = document.getElementById('score')!;
const comboEl = document.getElementById('combo')!;
const view = new BoardView(host);
const rng = createRng(Math.floor(Math.random() * 1e9));
const board: Board = createBoard(rng, 8, 8, 6);
// ?special:开局放上条纹球和彩色球,方便检查特殊球的效果
if (new URLSearchParams(location.search).has('special')) {
  const put = (r: number, c: number, sp: number) => {
    board.specials[r * board.cols + c] = sp;
    if (sp === Special.Rainbow) board.cells[r * board.cols + c] = RAINBOW_TYPE;
  };
  put(6, 1, Special.StripeRow);
  put(2, 6, Special.StripeCol);
  put(4, 3, Special.Rainbow);
}
view.build(board);

let score = 0;
let busy = false;
let selected: Pos | null = null;

const same = (a: Pos, b: Pos) => a.r === b.r && a.c === b.c;
const adjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

function showCombo(n: number) {
  if (n < 2) return;
  comboEl.textContent = `连锁 ×${n}`;
  comboEl.classList.remove('pop');
  void comboEl.offsetWidth;
  comboEl.classList.add('pop');
}

async function attempt(a: Pos, b: Pos) {
  busy = true;
  view.select(null);
  selected = null;
  const events = playMove(board, a, b, rng);
  await view.play(events, board, (e) => {
    if (e.kind === 'blast') {
      score += e.points;
      scoreEl.textContent = String(score);
      showCombo(e.combo);
    }
    if (e.kind === 'match') {
      score += e.points;
      scoreEl.textContent = String(score);
      showCombo(e.combo);
    }
  });
  busy = false;
}

// ---- 输入:点选后点相邻格,或直接拖动 ----
const canvas = view.renderer.domElement;
let start: { cell: Pos; x: number; y: number } | null = null;

canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  if (busy) return;
  const cell = view.pickCell(ev.clientX, ev.clientY);
  if (!cell) return;
  start = { cell, x: ev.clientX, y: ev.clientY };
  if (selected && adjacent(selected, cell)) {
    start = null;
    void attempt(selected, cell);
  }
});

canvas.addEventListener('pointermove', (ev) => {
  if (!start || busy) return;
  const dx = ev.clientX - start.x;
  const dy = ev.clientY - start.y;
  if (Math.hypot(dx, dy) < 22) return;
  const t: Pos =
    Math.abs(dx) > Math.abs(dy)
      ? { r: start.cell.r, c: start.cell.c + Math.sign(dx) }
      : { r: start.cell.r + Math.sign(dy), c: start.cell.c };
  const from = start.cell;
  start = null;
  if (t.r < 0 || t.c < 0 || t.r >= board.rows || t.c >= board.cols) return;
  void attempt(from, t);
});

canvas.addEventListener('pointerup', () => {
  if (!start || busy) {
    start = null;
    return;
  }
  const cell = start.cell;
  start = null;
  if (selected && same(selected, cell)) {
    view.select(null);
    selected = null;
    return;
  }
  view.select(cell);
  selected = cell;
  sfx.select();
});

// ---- 渲染循环 ----
const params = new URLSearchParams(location.search);
const panel = params.has('fps') || params.has('bench') ? new FpsPanel() : null;
let last = 0;
view.renderer.setAnimationLoop((time) => {
  const raw = last ? time - last : 16;
  const dt = Math.min(50, raw);
  last = time;
  view.update(dt, time);
  view.render();
  panel?.tick(raw, time, view.renderer);
});

// ?autoplay:自动走提示步,用来演示和截图检查
// ?bench:同样自动走,测性能用,走得更快
if (params.has('autoplay') || params.has('bench')) {
  const loop = async () => {
    if (!busy) {
      // 有彩色球就先拿它换,演示用(条纹球必须连成三个,走普通提示步)
      const si = board.specials.findIndex((x) => x === Special.Rainbow);
      const sp: Pos | null = si >= 0 ? { r: Math.floor(si / board.cols), c: si % board.cols } : null;
      const h = sp ? ([sp, { r: sp.r, c: sp.c + (sp.c + 1 < board.cols ? 1 : -1) }] as [Pos, Pos]) : findHint(board);
      if (h) await attempt(h[0], h[1]);
    }
    setTimeout(loop, params.has('bench') ? 100 : 400);
  };
  setTimeout(loop, 600);
}
