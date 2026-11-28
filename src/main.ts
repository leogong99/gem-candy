import { findHint, Game, getLevel, RAINBOW_TYPE, SHAPE_LABEL, Special, Tally, type GameEvent, type Goal, type Pos } from './core';
import { sfx, unlockAudio } from './audio/sfx';
import { FpsPanel } from './debug/fpsPanel';
import { GEM_COLORS } from './render/gems';
import { BoardView } from './render/boardView';
import { debugUnlock, loadStars, loadUnlocked, recordWin } from './progress';

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const auto = params.has('autoplay') || params.has('bench');

if (params.has('unlock')) debugUnlock(Math.max(1, Number(params.get('unlock')) || 1));

const view = new BoardView($('app'));
let game!: Game;
let shown!: Tally; // 界面显示用的得分/进度,跟着动画一个事件一个事件累加
let busy = false;
let started = false;
let selected: Pos | null = null;
let levelNo = params.has('level') ? Math.max(1, Number(params.get('level')) || 1) : loadUnlocked();

const same = (a: Pos, b: Pos) => a.r === b.r && a.c === b.c;
const adjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
const fmtTime = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

// ---- HUD ----
function goalHtml(g: Goal, v: number, done: boolean) {
  const pct = Math.min(100, (v / g.target) * 100);
  let label = '';
  if (g.kind === 'score') label = `得分 ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'clear') label = `<span class="dot" style="background:#${GEM_COLORS[g.type].toString(16).padStart(6, '0')}"></span>消除 ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'make') label = `合成特殊球 ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'ice') label = `❄ 打碎冰球 ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'bomb') label = `💣 拆除炸弹 ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'rock') label = `🪨 敲碎石块 ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'monster') label = `👾 击败怪物 ${Math.min(v, g.target)}/${g.target}`;
  return `<div class="glass chip${done ? ' done' : ''}">${label}${done ? ' ✓' : ''}<div class="bar" style="width:${pct}%"></div></div>`;
}

function renderHud() {
  $('lvl').textContent = String(game.config.id);
  $('score').textContent = String(shown.score);
  $('goals').innerHTML = game.goals.map((g, i) => goalHtml(g, shown.value(i), shown.done(i))).join('');
  const timed = game.config.limit.kind === 'time';
  $('limitK').textContent = timed ? '时间' : '步数';
  $('limit').textContent = timed ? fmtTime(game.timeLeft) : String(game.movesLeft);
  const low = timed ? game.timeLeft <= 10 : game.movesLeft <= 3;
  $('limitBox').classList.toggle('warn', low && game.status === 'playing');
}

function toast(text: string) {
  const el = $('combo');
  el.textContent = text;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}
const showCombo = (n: number) => n >= 2 && toast(`连锁 ×${n}`);

// ---- 卡片 ----
function goalLine(g: Goal) {
  if (g.kind === 'score') return `得分达到 ${g.target}`;
  if (g.kind === 'clear') return `消除 ${g.target} 个<span class="dot" style="display:inline-block;width:12px;height:12px;border-radius:50%;margin:0 4px;background:#${GEM_COLORS[g.type].toString(16).padStart(6, '0')}"></span>宝石`;
  if (g.kind === 'ice') return `❄ 打碎 ${g.target} 个冰封的球(要消好几次)`;
  if (g.kind === 'bomb') return `💣 拆除 ${g.target} 颗炸弹:在倒计时走完前把它消掉`;
  if (g.kind === 'rock') return `🪨 敲碎 ${g.target} 块石头:在石头旁边消球`;
  if (g.kind === 'monster') return '👾 击败怪物:在它脚下的红色范围里消球,把血打光';
  return `合成 ${g.target} 个特殊球`;
}

function showCard(html: string) {
  $('card').innerHTML = html;
  $('overlay').classList.remove('hidden');
}
const hideCard = () => $('overlay').classList.add('hidden');

function showIntro() {
  const c = game.config;
  const limit = c.limit.kind === 'moves' ? `${c.limit.value} 步内` : `${c.limit.value} 秒内(限时)`;
  showCard(`<h2>第 ${c.id} 关</h2><div class="sub">${SHAPE_LABEL[c.shape]}棋盘 · ${c.types} 种宝石</div>
    <ul><li>${limit}完成:</li>${game.goals.map((g) => `<li>${goalLine(g)}</li>`).join('')}</ul>
    <div class="btns"><button id="go">开始</button></div>`);
  $('go').onclick = () => {
    unlockAudio();
    hideCard();
    started = true;
  };
}

function showResult(won: boolean, stars: number) {
  const next = won ? levelNo + 1 : levelNo;
  if (won) recordWin(levelNo, stars);
  showCard(`<h2>${won ? '过关啦!' : won === false && game.config.limit.kind === 'time' ? '时间到了' : '步数用完了'}</h2>
    ${won ? `<div class="stars">${'★'.repeat(stars)}<span style="opacity:.25">${'★'.repeat(3 - stars)}</span></div>` : '<div class="sub">再来一次吧</div>'}
    <div class="sub">得分 ${game.tally.score}</div>
    <div class="btns">${won ? '' : '<button class="alt" id="skip">跳过本关</button>'}<button id="next">${won ? '下一关' : '重试'}</button></div>
    <div class="btns" style="margin-top:10px"><button class="alt" id="toHome">关卡地图</button></div>`);
  $('toHome').onclick = () => {
    hideCard();
    showHome();
    showPicker();
  };
  $('next').onclick = () => {
    levelNo = next;
    startLevel(levelNo);
  };
  const skip = document.getElementById('skip');
  if (skip) skip.onclick = () => startLevel(++levelNo);
}

// ---- 关卡流程 ----
function startLevel(n: number) {
  levelNo = n;
  $('home').classList.add('hidden');
  $('pick').classList.add('hidden');
  document.body.classList.remove('home');
  $('hud').style.display = '';
  $('combo').style.display = '';
  $('homeBtn').classList.remove('hidden');
  game = new Game(getLevel(n));
  shown = new Tally(game.goals);
  if (params.has('special')) debugSpecials();
  view.build(game.board);
  view.setMonster(game.monster);
  selected = null;
  busy = false;
  started = false;
  renderHud();
  if (auto) {
    started = true;
    hideCard();
  } else showIntro();
}

// ---- 主页 ----
function showHome() {
  started = false;
  busy = false;
  selected = null;
  view.clear();
  hideCard();
  $('hud').style.display = 'none';
  $('combo').style.display = 'none';
  $('homeBtn').classList.add('hidden');
  $('pick').classList.add('hidden');
  const unlocked = loadUnlocked();
  const total = Object.values(loadStars()).reduce((a, b) => a + b, 0);
  $('homeContinue').textContent = unlocked === 1 ? '开始游戏' : `继续 · 第 ${unlocked} 关`;
  $('homeStat').textContent = unlocked === 1 ? '' : `已通关 ${unlocked - 1} 关 · ★ ${total}`;
  $('home').classList.remove('hidden');
}

const ZONES = [210, 330, 280, 30, 160, 260]; // 每 5 关换一种颜色
const DECOS = ['🍭', '🍩', '🍬', '☁️', '⭐', '🧁', '🍓', '🎈'];

/** 像 Candy Crush 一样的关卡地图:一条弯弯曲曲的路,第 1 关在最下面,往上走。 */
function showPicker() {
  const unlocked = loadUnlocked();
  const stars = loadStars();
  const count = unlocked + 7; // 多画几关灰色的,看得到前面还有路
  const map = $('map');
  const inner = $('mapInner');
  $('home').classList.add('hidden');
  $('pick').classList.remove('hidden');
  const W = map.clientWidth || window.innerWidth;
  const gap = 100;
  const H = count * gap + 160;
  const amp = Math.min(W * 0.28, 110);
  const px = (i: number) => W / 2 + Math.sin(i * 0.9) * amp;
  const py = (i: number) => H - 90 - i * gap;
  const road = (from: number, to: number) => {
    let d = `M ${px(from)} ${py(from)}`;
    for (let i = from + 1; i <= to; i++) {
      const my = (py(i - 1) + py(i)) / 2;
      d += ` C ${px(i - 1)} ${my}, ${px(i)} ${my}, ${px(i)} ${py(i)}`;
    }
    return d;
  };
  const decos = Array.from({ length: Math.ceil(count / 2) }, (_, k) => {
    const i = k * 2 + 1;
    const left = k % 2 === 0;
    const x = left ? Math.max(8, px(i) - amp - 62) : Math.min(W - 48, px(i) + amp + 28);
    return `<div class="deco" style="left:${x}px;top:${py(i) - 20}px;animation-delay:${(k % 5) * -0.7}s">${DECOS[(k * 3) % DECOS.length]}</div>`;
  }).join('');
  const nodes = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const hue = ZONES[Math.floor(i / 5) % ZONES.length];
    const locked = n > unlocked;
    const cur = n === unlocked;
    const s = stars[n] ?? 0;
    const bg = cur ? `linear-gradient(135deg,#ff9f1c,#ff4d8d)` : `linear-gradient(135deg,hsl(${hue} 85% 68%),hsl(${hue + 25} 80% 58%))`;
    return `<div class="node${locked ? ' locked' : ''}${cur ? ' cur' : ''}" data-n="${n}" style="left:${px(i)}px;top:${py(i)}px;background:${bg}">${n}${s ? `<span class="st">${'★'.repeat(s)}</span>` : ''}</div>`;
  }).join('');
  inner.style.height = `${H}px`;
  inner.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <path d="${road(0, count - 1)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="26" stroke-linecap="round"/>
      <path d="${road(0, unlocked - 1)}" fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round"/>
      <path d="${road(0, unlocked - 1)}" fill="none" stroke="#ffc94d" stroke-width="8" stroke-linecap="round" stroke-dasharray="2 16"/>
    </svg>${decos}${nodes}<div class="hero" style="left:${px(unlocked - 1)}px;top:${py(unlocked - 1)}px">💎</div>`;
  inner.querySelectorAll<HTMLElement>('.node').forEach((el) => {
    el.onclick = () => {
      unlockAudio();
      if (el.classList.contains('locked')) {
        el.classList.remove('shake');
        void el.offsetWidth;
        el.classList.add('shake');
        sfx.invalid();
        return;
      }
      startLevel(Number(el.dataset.n));
    };
  });
  map.scrollTop = Math.max(0, py(unlocked - 1) - map.clientHeight * 0.6);
}

$('homeContinue').onclick = () => {
  unlockAudio();
  startLevel(loadUnlocked());
};
$('homePick').onclick = showPicker;
$('pickBack').onclick = showHome;
$('homeBtn').onclick = showHome;

function debugSpecials() {
  const b = game.board;
  const put = (r: number, c: number, sp: number) => {
    const i = r * b.cols + c;
    if (b.cells[i] === -3) return;
    b.specials[i] = sp;
    if (sp === Special.Rainbow) b.cells[i] = RAINBOW_TYPE;
  };
  put(b.rows - 2, 1, Special.StripeRow);
  put(2, b.cols - 2, Special.StripeCol);
  put(Math.floor(b.rows / 2), Math.floor(b.cols / 2), Special.Rainbow);
}

function onEvent(e: GameEvent) {
  shown.apply(e);
  if (e.kind === 'match' || e.kind === 'blast') showCombo(e.combo);
  if (e.kind === 'bonus') toast(`${e.reason === 'star' ? '奖励宝石' : '连锁奖励'}!${e.moves ? ` +${e.moves} 步` : ` +${e.seconds} 秒`}`);
  if (e.kind === 'monster-act') toast('怪物发飙了!');
  if (e.kind === 'monster-defeat') toast(`击败怪物!${e.bonus.moves ? ` +${e.bonus.moves} 步` : ` +${e.bonus.seconds} 秒`}`);
  if (e.kind === 'level-end') {
    void (async () => {
      if (e.result === 'won') await view.celebrate();
      else await view.tweens.wait(500);
      if (auto) {
        setTimeout(() => startLevel(e.result === 'won' ? levelNo + 1 : levelNo + 1), 600);
      } else showResult(e.result === 'won', e.stars);
    })();
  }
  renderHud();
}

async function run(events: GameEvent[]) {
  busy = true;
  await view.play(events, game.board, onEvent);
  busy = false;
  shown.copyFrom(game.tally);
  renderHud();
}

async function attempt(a: Pos, b: Pos) {
  view.select(null);
  selected = null;
  await run(game.play(a, b));
}

// ---- 输入:点选后点相邻格,或直接拖动 ----
const canvas = view.renderer.domElement;
let start: { cell: Pos; x: number; y: number } | null = null;
const isFrozen = (p: Pos) => game.board.ice[p.r * game.board.cols + p.c] > 0;
const canPlay = () => started && !busy && game.status === 'playing';

canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  if (!canPlay()) return;
  const cell = view.pickCell(ev.clientX, ev.clientY);
  if (!cell) return;
  if (isFrozen(cell)) {
    // 冻住的球动不了
    void view.wiggle(cell);
    sfx.invalid();
    start = null;
    return;
  }
  start = { cell, x: ev.clientX, y: ev.clientY };
  if (selected && adjacent(selected, cell)) {
    start = null;
    void attempt(selected, cell);
  }
});

canvas.addEventListener('pointermove', (ev) => {
  if (!start || !canPlay()) return;
  const dx = ev.clientX - start.x;
  const dy = ev.clientY - start.y;
  if (Math.hypot(dx, dy) < 22) return;
  const t: Pos =
    Math.abs(dx) > Math.abs(dy)
      ? { r: start.cell.r, c: start.cell.c + Math.sign(dx) }
      : { r: start.cell.r + Math.sign(dy), c: start.cell.c };
  const from = start.cell;
  start = null;
  void attempt(from, t);
});

canvas.addEventListener('pointerup', () => {
  if (!start || !canPlay()) {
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
const panel = params.has('fps') || params.has('bench') ? new FpsPanel() : null;
let last = 0;
let lastSecond = -1;
view.renderer.setAnimationLoop((time) => {
  const raw = last ? time - last : 16;
  const dt = Math.min(50, raw);
  last = time;
  view.update(dt, time);
  view.render();
  panel?.tick(raw, time, view.renderer);
  // 限时关:没有动画在播、已经开始时才走表
  if (started && !busy && game.status === 'playing' && game.config.limit.kind === 'time') {
    const ev = game.tick(dt / 1000);
    const sec = Math.ceil(game.timeLeft);
    if (sec !== lastSecond) {
      lastSecond = sec;
      renderHud();
      if (sec <= 10 && sec > 0) sfx.tick();
    }
    if (ev.length) void run(ev);
  }
});

// ?autoplay / ?bench:自动走棋,用来演示和测性能
if (auto) {
  const loop = async () => {
    if (started && !busy && game.status === 'playing') {
      const si = game.board.specials.findIndex((x) => x === Special.Rainbow);
      const sp: Pos | null = si >= 0 ? { r: Math.floor(si / game.board.cols), c: si % game.board.cols } : null;
      const h = sp ? ([sp, { r: sp.r, c: sp.c + (sp.c + 1 < game.board.cols ? 1 : -1) }] as [Pos, Pos]) : findHint(game.board);
      if (h) await attempt(h[0], h[1]);
    }
    setTimeout(loop, params.has('bench') ? 100 : 400);
  };
  setTimeout(loop, 600);
}

if (params.has('level') || auto) startLevel(levelNo);
else {
  showHome();
  if (params.has('pick')) showPicker();
}
