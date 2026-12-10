import { findHint, Game, getLevel, RAINBOW_TYPE, Special, Tally, type GameEvent, type Goal, type Pos } from './core';
import { setSoundEnabled, sfx, unlockAudio } from './audio/sfx';
import { setHaptics } from './feedback';
import { FpsPanel } from './debug/fpsPanel';
import { GEM_COLORS } from './render/gems';
import { BoardView } from './render/boardView';
import { lang, setLang, t, type Key } from './i18n';
import { BossStage, bossFace, bossName } from './bossUi';
import { addItem, debugUnlock, ITEM_KINDS, loadBest, loadChests, loadItems, loadSettings, loadStars, loadUnlocked, markChest, recordScore, recordWin, saveSettings, useItem, type ItemKind } from './progress';

const $ = (id: string) => document.getElementById(id)!;

/**
 * 安全区兜底:iOS 真机上个别情况 env(safe-area-inset-top) 会是 0,标题就被状态栏/灵动岛盖住。
 * 只在"原生 iOS、网页铺满整个屏幕(没被原生层挤下去)、系统报 0"时,按全面屏 iPhone 的常见值补上。
 */
function applySafeAreaFallback() {
  const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  if (cap?.getPlatform?.() !== 'ios') return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const top = parseFloat(cs.paddingTop) || 0;
  const bottom = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
  const fullScreen = Math.abs(window.innerHeight - screen.height) < 4;
  const tall = Math.max(screen.width, screen.height) >= 812; // 刘海/灵动岛机型
  const root = document.documentElement.style;
  if (fullScreen && tall && top < 20) root.setProperty('--sat', '59px');
  if (fullScreen && tall && bottom < 20) root.setProperty('--sab', '34px');
}
applySafeAreaFallback();
// 调试开关(?unlock ?level ?seed ?special ?demo ?autoplay ?bench ?fps ?test)只在开发环境生效;
// 正式打包时 import.meta.env.DEV 被替换成 false,这些分支连同代码整段被摘掉,发布包里不带任何隐藏入口。
const params = new URLSearchParams(import.meta.env.DEV ? location.search : '');
const auto = import.meta.env.DEV && (params.has('autoplay') || params.has('bench'));

if (import.meta.env.DEV && params.has('unlock')) debugUnlock(Math.max(1, Number(params.get('unlock')) || 1));

const view = new BoardView($('app'));
let game!: Game;
let shown!: Tally; // 界面显示用的得分/进度,跟着动画一个事件一个事件累加
let busy = false;
let started = false;
let paused = false;
{
  const st = loadSettings();
  setSoundEnabled(st.sound);
  setHaptics(st.haptics);
}
const stage = new BossStage(document.getElementById('boss')!);
let selected: Pos | null = null;
if (import.meta.env.DEV && params.has('test')) {
  // 自动化测试钩子:只在开发环境的 ?test=1 时暴露
  (window as unknown as Record<string, unknown>).__gc = {
    view,
    get game() { return game; },
    get busy() { return busy; },
    get started() { return started; },
    get selected() { return selected; },
  };
}
let levelNo = import.meta.env.DEV && params.has('level') ? Math.max(1, Number(params.get('level')) || 1) : loadUnlocked();

const same = (a: Pos, b: Pos) => a.r === b.r && a.c === b.c;
const adjacent = (a: Pos, b: Pos) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
const fmtTime = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

// ---- HUD ----
function goalInfo(g: Goal, v: number, done: boolean) {
  const pct = Math.min(100, (v / g.target) * 100);
  let label = '';
  if (g.kind === 'score') label = `${t('goal.score')} ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'clear') label = `<span class="dot" style="background:#${GEM_COLORS[g.type].toString(16).padStart(6, '0')}"></span>${t('goal.clear')} ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'make') label = `${t('goal.make')} ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'ice') label = `❄ ${t('goal.ice')} ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'bomb') label = `💣 ${t('goal.bomb')} ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'rock') label = `🪨 ${t('goal.rock')} ${Math.min(v, g.target)}/${g.target}`;
  if (g.kind === 'boss') label = `${game.boss ? bossFace(game.boss.chapter) : '👑'} ${t(`line.boss.${game.boss?.kind ?? 'battle'}` as Key, { name: game.boss ? bossName(game.boss.chapter) : '' })}`;
  if (g.kind === 'monster') label = `👾 ${t('goal.monster')} ${Math.min(v, g.target)}/${g.target}`;
  return { label: label + (done ? ' ✓' : ''), pct, done };
}

function renderHud() {
  $('lvl').textContent = String(game.config.id);
  $('score').textContent = String(shown.score);
  // 目标 chip 原位更新(而不是整段重建),进度条的宽度过渡动画才能播出来
  const box = $('goals');
  const info = game.goals.map((g, i) => goalInfo(g, shown.value(i), shown.done(i)));
  if (box.children.length !== info.length) {
    box.innerHTML = info.map((x) => `<div class="glass chip${x.done ? ' done' : ''}"><span class="lbl">${x.label}</span><div class="bar" style="width:${x.pct}%"></div></div>`).join('');
  } else {
    info.forEach((x, i) => {
      const chip = box.children[i] as HTMLElement;
      chip.classList.toggle('done', x.done);
      const lbl = chip.querySelector('.lbl')!;
      if (lbl.innerHTML !== x.label) lbl.innerHTML = x.label;
      (chip.querySelector('.bar') as HTMLElement).style.width = `${x.pct}%`;
    });
  }
  const timed = game.config.limit.kind === 'time';
  $('limitK').textContent = timed ? t('hud.time') : t('hud.moves');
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
/** 多消反馈:按"一次消了多少个 / 连锁几层"分级,弹出大字 + 得分。 */
let praiseRank = 0;
let praiseAt = 0;
function showPraise(e: Extract<GameEvent, { kind: 'match' | 'blast' }>) {
  const size = e.cells.length + (e.frozen?.length ?? 0);
  let rank = 0;
  let big = '';
  if (e.combo >= 5) [rank, big] = [6, t('praise.6')];
  else if (e.combo === 4) [rank, big] = [5, t('praise.5')];
  else if (e.combo === 3) [rank, big] = [4, t('praise.4')];
  else if (e.kind === 'blast' && size >= 8) [rank, big] = [4, t('praise.blast')];
  else if (size >= 6) [rank, big] = [3, t('praise.3')];
  else if (size >= 5) [rank, big] = [2, t('praise.2')];
  else if (size >= 4 || e.combo === 2) [rank, big] = [1, size >= 4 ? t('praise.1') : t('combo', { n: 2 })];
  if (!rank) return;
  const now = performance.now();
  if (now - praiseAt < 700 && rank < praiseRank) return; // 同一时刻只留最高档
  praiseRank = rank;
  praiseAt = now;
  const el = $('combo');
  el.innerHTML = `<div class="big">${big}</div><div class="sub">${e.combo >= 2 ? `${t('combo', { n: e.combo })}  ` : ''}+${e.points}</div>`;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

// ---- 卡片 ----
function goalLine(g: Goal, c: ReturnType<typeof getLevel>) {
  if (g.kind === 'score') return t('line.score', { n: g.target });
  if (g.kind === 'clear') return t('line.clear', { n: g.target, dot: `<span class="dot" style="display:inline-block;width:12px;height:12px;border-radius:50%;margin:0 4px;background:#${GEM_COLORS[g.type].toString(16).padStart(6, '0')}"></span>` });
  if (g.kind === 'ice') return t('line.ice', { n: g.target });
  if (g.kind === 'bomb') return t('line.bomb', { n: g.target });
  if (g.kind === 'rock') return t('line.rock', { n: g.target });
  if (g.kind === 'boss') return t(`line.boss.${c.boss!.kind}` as Key, { name: bossName(c.boss!.chapter) });
  if (g.kind === 'monster') return t('line.monster');
  return t('line.make', { n: g.target });
}

let cardReturnFocus: HTMLElement | null = null;
function showCard(html: string) {
  const card = $('card');
  const wasHidden = $('overlay').classList.contains('hidden');
  if (wasHidden) cardReturnFocus = document.activeElement as HTMLElement | null;
  card.innerHTML = html;
  const h2 = card.querySelector('h2');
  if (h2) h2.id = 'cardTitle';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  if (h2) card.setAttribute('aria-labelledby', 'cardTitle');
  $('overlay').classList.remove('hidden');
  card.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); // 打开就把焦点放进弹窗
}
function hideCard() {
  menuOpen = false;
  $('overlay').classList.add('hidden');
  cardReturnFocus?.focus?.({ preventScroll: true });
  cardReturnFocus = null;
}
// 弹窗里 Tab 不会跑到后面的按钮上
window.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Tab' || $('overlay').classList.contains('hidden')) return;
  const f = [...$('card').querySelectorAll<HTMLElement>('button')];
  if (!f.length) return;
  const i = f.indexOf(document.activeElement as HTMLElement);
  ev.preventDefault();
  f[(i + (ev.shiftKey ? f.length - 1 : 1)) % f.length].focus();
});

function showIntro() {
  const c = game.config;
  const limit = t(c.limit.kind === 'moves' ? 'intro.moves' : 'intro.time', { n: c.limit.value });
  showCard(`<h2>${t('intro.level', { n: c.id })}</h2><div class="sub">${t('intro.board', { shape: t(`shape.${c.shape}` as Key), types: c.types })}</div>${c.boss ? `<div class="sub boss">${bossFace(c.boss.chapter)} ${t(`boss.story.${c.boss.kind}` as Key, { name: bossName(c.boss.chapter) })}</div>` : ''}
    <ul><li>${limit}</li>${game.goals.map((g) => `<li>${goalLine(g, c)}</li>`).join('')}</ul>
    <div class="btns"><button id="go">${t('start')}</button></div>`);
  $('go').onclick = () => {
    unlockAudio();
    hideCard();
    started = true;
    stage.greet();
  };
}

function showResult(won: boolean, stars: number) {
  paused = false;
  const next = won ? levelNo + 1 : levelNo;
  if (won) recordWin(levelNo, stars);
  const rec = recordScore(levelNo, game.tally.score);
  showCard(`<h2>${won ? t('win') : game.config.limit.kind === 'time' ? t('lose.time') : t('lose.moves')}</h2>
    ${won ? `<div class="stars">${'★'.repeat(stars)}<span style="opacity:.25">${'★'.repeat(3 - stars)}</span></div>` : `<div class="sub">${t('retryHint')}</div>`}
    <div class="sub">${t('score')} <b>${game.tally.score}</b></div>
    <div class="sub best">${rec.isNew ? t('record') : t('best', { n: rec.best })}</div>
    <div class="btns"><button id="next">${won ? t('next') : t('retry')}</button></div>
    <div class="btns" style="margin-top:10px"><button class="alt" id="toHome">${t('toMap')}</button></div>`);
  $('toHome').onclick = () => {
    hideCard();
    showHome();
  };
  $('next').onclick = () => {
    levelNo = next;
    startLevel(levelNo);
  };
}

// ---- 关卡流程 ----
/**
 * 棋盘避让:画布铺满全屏,HUD 和道具栏浮在上面,这里量它们实际占的位置,
 * 棋盘只在剩下的区域里居中缩放(不再写死 132px / 96px / 76px,也自动算上刘海和底部横条)。
 */
function layoutBoard() {
  const hud = $('hud');
  const bar = $('bar');
  const top = hud.style.display === 'none' ? 0 : hud.getBoundingClientRect().bottom + 6;
  view.setTopInset(Math.round(top));
  if (bar.classList.contains('hidden')) return view.setSideInsets(0, 0);
  const r = bar.getBoundingClientRect();
  const wide = window.innerWidth / window.innerHeight >= 0.9;
  if (wide) view.setSideInsets(Math.round(r.right + 8), 0);
  else view.setSideInsets(0, Math.round(window.innerHeight - r.top + 6));
}
window.addEventListener('resize', layoutBoard);
// 目标 chip 换行、Boss 舞台出现/消失,HUD 高度会变,棋盘跟着重新排
new ResizeObserver(layoutBoard).observe($('hud'));

function startLevel(n: number) {
  levelNo = n;
  paused = false;
  $('pick').classList.add('hidden');
  $('hud').style.display = '';
  $('combo').style.display = '';
  $('bar').classList.remove('hidden');
  hammerMode = false;
  renderItems();
  // 每次开局换一个新种子:同一关再玩、失败重试,棋盘都不一样。?seed=N 可以固定(调试复现用)。
  const seed = import.meta.env.DEV && params.has('seed') ? Number(params.get('seed')) : (Math.random() * 0x7fffffff) | 0;
  game = new Game({ ...getLevel(n), seed });
  shown = new Tally(game.goals);
  $('goals').innerHTML = ''; // 新关卡的 chip 重新生成,进度条不要从上一关的宽度倒着缩
  if (import.meta.env.DEV && params.has('special')) debugSpecials();
  if (import.meta.env.DEV && params.has('demo')) demoStripe();
  view.build(game.board);
  view.setMonster(game.monster);
  stage.show(game.boss);
  layoutBoard();
  selected = null;
  busy = false;
  started = false;
  renderHud();
  if (auto || (import.meta.env.DEV && params.has('demo'))) {
    started = true;
    hideCard();
  } else showIntro();
}

// ---- 关卡地图(就是开始页面) ----
function showHome() {
  started = false;
  paused = false;
  busy = false;
  selected = null;
  view.clear();
  hideCard();
  $('hud').style.display = 'none';
  $('combo').style.display = 'none';
  $('bar').classList.add('hidden');
  showPicker();
}

const ZONES = [210, 330, 280, 30, 160, 260]; // 每 5 关换一种颜色
/** 每 10 关一个世界:名字、底色、风景。 */
const WORLDS = [
  { name: 0, a: '#bff5b8', b: '#fff1a8', scenes: ['🌳', '🍄', '🌷', '🦋', '🏡', '🐰', '🌻'] },
  { name: 1, a: '#aef0dc', b: '#d3c4ff', scenes: ['🌲', '🍬', '🦊', '🍇', '🌿', '🐸', '🍓'] },
  { name: 2, a: '#cfeeff', b: '#ffffff', scenes: ['⛄', '🍦', '❄️', '🐧', '🏔️', '🧊', '🎿'] },
  { name: 3, a: '#ffd2ae', b: '#ffb3a0', scenes: ['🌋', '🍫', '🔥', '🍪', '🦖', '🍩', '🏜️'] },
  { name: 4, a: '#ffd0ee', b: '#c3d4ff', scenes: ['🌈', '☁️', '🦄', '🎈', '⭐', '🎠', '🪁'] },
  { name: 5, a: '#c4b9ff', b: '#8cabff', scenes: ['🌙', '⭐', '🪐', '🚀', '✨', '🛸', '🔭'] },
];
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** 关卡特色标记:显示在节点右上角。 */
function levelBadge(n: number): string {
  const c = getLevel(n);
  if (c.boss) return bossFace(c.boss.chapter);
  if (c.monster) return '👾';
  if (c.bombs) return '💣';
  if (c.goals.some((g) => g.kind === 'rock')) return '🪨';
  if (c.goals.some((g) => g.kind === 'ice')) return '❄️';
  if (c.limit.kind === 'time') return '⏱';
  return '';
}

const ITEM_ICON: Record<ItemKind, string> = { hammer: '🔨', shuffle: '🔀', hint: '💡' };

/** 宝箱奖励:按第几个宝箱轮换,主奖 2 个、副奖 1 个。 */
function chestReward(lv: number): Partial<Record<ItemKind, number>> {
  const k = Math.floor(lv / 5);
  return { [ITEM_KINDS[k % 3]]: 2, [ITEM_KINDS[(k + 1) % 3]]: 1 };
}

function openChest(lv: number) {
  if (loadChests().includes(lv)) return;
  const reward = chestReward(lv);
  markChest(lv);
  for (const [k, n] of Object.entries(reward) as [ItemKind, number][]) addItem(k, n);
  sfx.win();
  showCard(`<h2>🎁 ${t('chest.title')}</h2>
    <div class="reward">${(Object.entries(reward) as [ItemKind, number][]).map(([k, n]) => `<span>${ITEM_ICON[k]} ×${n}<small>${t(`item.${k}` as Key)}</small></span>`).join('')}</div>
    <div class="btns"><button id="chestOk">${t('chest.ok')}</button></div>`);
  $('chestOk').onclick = () => {
    hideCard();
    showPicker();
  };
}

/** 像 Candy Crush 一样的关卡地图:一条弯弯曲曲的路,第 1 关在最下面,往上走。 */
function showPicker() {
  const unlocked = loadUnlocked();
  const stars = loadStars();
  const best = loadBest();
  const count = unlocked + 7; // 多画几关灰色的,看得到前面还有路
  const map = $('map');
  const inner = $('mapInner');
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
  // 世界底色:每 10 关一块,上下渐隐
  const worldCount = Math.ceil(count / 10);
  const bands = Array.from({ length: worldCount }, (_, w) => {
    const wd = WORLDS[w % WORLDS.length];
    const top = py(Math.min(count - 1, w * 10 + 9)) - gap / 2;
    const bottom = py(w * 10) + gap / 2 + 40;
    return `<div style="position:absolute;left:0;width:100%;top:${top}px;height:${bottom - top}px;background:linear-gradient(180deg,transparent 0,${wd.a} 14%,${wd.b} 86%,transparent 100%);opacity:.6"></div>`;
  }).join('');
  // 世界横幅
  const banners = Array.from({ length: worldCount }, (_, w) => {
    const wd = WORLDS[w % WORLDS.length];
    // 横幅放在路的另一侧,不再压住关卡节点的星星/分数/皇冠
    const nearX = (px(w * 10) + px(Math.max(0, w * 10 - 1))) / 2;
    const hw = Math.min(100, W / 2 - 12);
    const cx = nearX >= W / 2 ? 12 + hw : W - 12 - hw;
    const cy = w === 0 ? py(0) + 62 : py(w * 10) + gap / 2;
    return `<div class="banner" style="left:${cx}px;top:${cy - 16}px">${t('chapter', { n: w + 1 })} · ${t(`world.${wd.name}` as Key)}</div>`;
  }).join('');
  // 背景里随机散落的大大小小糖果物件(软糖球、甜甜圈、星星、宝石、棒棒糖、方糖、包装糖),不再只堆在两边
  const shape = (kind: number, hue: number, id: string) => {
    const c1 = `hsl(${hue} 90% 78%)`;
    const c2 = `hsl(${(hue + 30) % 360} 80% 60%)`;
    const defs = `<defs><radialGradient id="${id}" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient></defs>`;
    const f = `url(#${id})`;
    switch (kind % 7) {
      case 0: return `${defs}<circle cx="50" cy="50" r="44" fill="${f}"/>`;
      case 1: return `${defs}<circle cx="50" cy="50" r="32" fill="none" stroke="${f}" stroke-width="26"/>`;
      case 2: return `${defs}<polygon points="50,6 62,38 96,40 69,61 79,94 50,75 21,94 31,61 4,40 38,38" fill="${f}" stroke-linejoin="round" stroke="${c1}" stroke-width="6"/>`;
      case 3: return `${defs}<polygon points="50,94 8,38 28,10 72,10 92,38" fill="${f}"/><polyline points="8,38 92,38 50,94 28,10 50,38 72,10" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3"/>`;
      case 4: return `${defs}<rect x="45" y="48" width="9" height="50" rx="4" fill="#fff" fill-opacity=".85"/><circle cx="50" cy="38" r="32" fill="${f}"/><path d="M50 38 m-18 0 a18 18 0 1 1 18 18" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="6"/>`;
      case 5: return `${defs}<rect x="14" y="14" width="72" height="72" rx="18" fill="${f}"/>`;
      default: return `${defs}<polygon points="2,24 28,50 2,76" fill="${c2}"/><polygon points="98,24 72,50 98,76" fill="${c2}"/><ellipse cx="50" cy="50" rx="34" ry="26" fill="${f}"/>`;
    }
  };
  const scenery = Array.from({ length: Math.floor(count * 2.4) }, (_, i) => {
    const r = (k: number) => hash(i * 11 + k * 5 + 3);
    const big = r(0) < 0.28;
    const size = big ? 90 + r(1) * 90 : 26 + r(1) * 40;
    const x = r(2) * (W + size * 0.4) - size * 0.3;
    const y = (i / (count * 2.4)) * H + (r(3) - 0.5) * gap * 2;
    const hue = ZONES[Math.floor(i / 12) % ZONES.length] + (r(4) - 0.5) * 70;
    const op = big ? 0.28 + r(5) * 0.12 : 0.5 + r(5) * 0.3;
    const blur = big ? 1.5 : 0;
    return `<svg class="deco3" viewBox="0 0 100 100" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px;opacity:${op};transform:rotate(${Math.floor(r(6) * 360)}deg);filter:blur(${blur}px);animation-delay:${-r(7) * 6}s">${shape(Math.floor(r(8) * 7), hue, `g${i}`)}</svg>`;
  }).join('');
  // 飘动的云
  const clouds = Array.from({ length: Math.ceil(count / 3) }, (_, k) => `<div class="cloud" style="top:${py(k * 3 + 1) - 70}px;left:${hash(k + 40) * W * 0.7}px;animation-duration:${18 + hash(k) * 14}s;animation-delay:${-hash(k + 9) * 20}s;font-size:${40 + hash(k + 3) * 30}px">☁️</div>`).join('');
  // 每 5 关路边放个宝箱,每 10 关的关卡有皇冠
  const claimedChests = loadChests();
  const chests = Array.from({ length: Math.floor(count / 5) }, (_, k) => {
    const i = k * 5 + 4;
    const side = Math.sin(i * 0.9) >= 0 ? 1 : -1;
    const x = Math.min(W - 54, Math.max(4, px(i) + side * 66 - 18));
    const lv = i + 1; // 通过这一关就能领
    const ready = lv < unlocked;
    const claimed = claimedChests.includes(lv);
    return `<div class="chest${ready && !claimed ? ' open' : ''}${claimed ? ' done' : ''}" data-lv="${lv}" style="left:${x}px;top:${py(i) - 20}px">${claimed ? '📭' : ready ? '🎁' : '🔒'}</div>`;
  }).join('');
  const nodes = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const hue = ZONES[Math.floor(i / 5) % ZONES.length];
    const locked = n > unlocked;
    const cur = n === unlocked;
    const s = stars[n] ?? 0;
    const boss = n % 10 === 0;
    const badge = levelBadge(n);
    const bg = cur ? `linear-gradient(135deg,#ff9f1c,#ff4d8d)` : boss ? 'linear-gradient(135deg,#ffd34d,#ff9f1c)' : `linear-gradient(135deg,hsl(${hue} 85% 68%),hsl(${hue + 25} 80% 58%))`;
    return `<div class="node${locked ? ' locked' : ''}${cur ? ' cur' : ''}${boss ? ' boss' : ''}" data-n="${n}" style="left:${px(i)}px;top:${py(i)}px;background:${bg}">${boss ? '<span class="crown">👑</span>' : ''}${n}${badge ? `<span class="badge">${badge}</span>` : ''}${s ? `<span class="st">${'★'.repeat(s)}</span>` : ''}${best[n] ? `<span class="sc">${best[n]}</span>` : ''}</div>`;
  }).join('');
  inner.style.height = `${H}px`;
  inner.innerHTML = `${bands}${scenery}${clouds}${banners}<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <path d="${road(0, count - 1)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="26" stroke-linecap="round"/>
      <path d="${road(0, unlocked - 1)}" fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round"/>
      <path d="${road(0, unlocked - 1)}" fill="none" stroke="#ffc94d" stroke-width="8" stroke-linecap="round" stroke-dasharray="2 16"/>
    </svg>${chests}${nodes}<div class="hero" style="left:${px(unlocked - 1)}px;top:${py(unlocked - 1)}px">💎</div>`;
  inner.querySelectorAll<HTMLElement>('.chest.open').forEach((el) => {
    el.onclick = () => openChest(Number(el.dataset.lv));
  });
  inner.querySelectorAll<HTMLElement>('.chest:not(.open):not(.done)').forEach((el) => {
    el.onclick = () => toast(t('chest.locked', { n: el.dataset.lv ?? '' }));
  });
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
  mapW = W;
}

/** 旋转屏幕/改变窗口宽度时,地图按新宽度重画,路保持居中。 */
let mapW = 0;
window.addEventListener('resize', () => {
  const pick = $('pick');
  if (pick.classList.contains('hidden')) return;
  const w = $('map').clientWidth;
  if (w && Math.abs(w - mapW) > 2) showPicker();
});

/** 标题做成一个字一个 span:彩虹渐变 + 逐字弹跳 + 闪烁的星星(样式在 index.html)。 */
function buildLogo() {
  const el = $('logoText');
  const title = t('title');
  const chars = Array.from(title);
  const n = chars.filter((c) => c !== ' ').length;
  const step = Math.min(42, Math.round(300 / Math.max(1, n)));
  let k = 0;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', title);
  el.innerHTML =
    chars.map((c, i) => (c === ' ' ? '<span class="lg gap" aria-hidden="true"></span>' : `<span class="lg" aria-hidden="true" style="--i:${i};--h:${(335 + k++ * step) % 360}">${c}</span>`)).join('') +
    '<i class="sp s1" aria-hidden="true">✦</i><i class="sp s2" aria-hidden="true">✦</i><i class="sp s3" aria-hidden="true">✦</i>';
}

/** 把静态界面文字(HUD 标题、按钮、网页标题)换成当前语言。 */
function applyStatic() {
  document.title = t('title');
  document.documentElement.lang = lang() === 'zh' ? 'zh-CN' : 'en';
  const set = (id: string, v: string) => ($(id).textContent = v);
  set('kLevel', t('hud.level'));
  set('kScore', t('hud.score'));
  buildLogo();
  $('pauseBtn').setAttribute('aria-label', t('pause.aria'));
  $('toolHammer').setAttribute('aria-label', t('item.hammer'));
  $('toolShuffle').setAttribute('aria-label', t('item.shuffle'));
  $('toolHint').setAttribute('aria-label', t('item.hint'));
  $('menuBtn').setAttribute('aria-label', t('menu.title'));
}
applyStatic();

// ---- 暂停面板:继续 / 重新开始 / 回地图(要确认) / 声音 / 震动 ----
/** 声音 / 震动两个开关(暂停面板和地图菜单共用)。 */
function settingsRows() {
  const st = loadSettings();
  const tog = (id: string, label: string, on: boolean) =>
    `<button class="toggle${on ? '' : ' off'}" id="${id}" role="switch" aria-checked="${on}">${label}<b>${t(on ? 'set.on' : 'set.off')}</b></button>`;
  return `<div class="rows">${tog('tgSound', t('set.sound'), st.sound)}${tog('tgHaptics', t('set.haptics'), st.haptics)}</div>`;
}
function bindSettings(rerender: () => void) {
  $('tgSound').onclick = () => {
    const s = loadSettings();
    s.sound = !s.sound;
    saveSettings(s);
    setSoundEnabled(s.sound);
    rerender();
  };
  $('tgHaptics').onclick = () => {
    const s = loadSettings();
    s.haptics = !s.haptics;
    saveSettings(s);
    setHaptics(s.haptics);
    rerender();
  };
}

// ---- 地图页的汉堡菜单:语言 / 声音 / 震动 ----
let menuOpen = false;
function renderMenu() {
  menuOpen = true;
  const cur = lang();
  const seg = (l: 'zh' | 'en', name: string) => `<button id="lang-${l}" aria-pressed="${cur === l}">${name}</button>`;
  showCard(`<h2>${t('menu.title')}</h2>
    <div class="sub" style="text-align:left;margin-bottom:6px">${t('menu.lang')}</div>
    <div class="seg">${seg('zh', '中文')}${seg('en', 'English')}</div>
    ${settingsRows()}
    <div class="btns"><button class="alt" id="menuClose">${t('menu.close')}</button></div>`);
  $('menuClose').onclick = closeMenu;
  bindSettings(renderMenu);
  for (const l of ['zh', 'en'] as const) {
    $(`lang-${l}`).onclick = () => {
      if (l === lang()) return;
      setLang(l);
      location.reload(); // 在地图页,没有进行中的关卡,直接重载换语言
    };
  }
}
function closeMenu() {
  if (!menuOpen) return;
  menuOpen = false;
  hideCard();
}
$('menuBtn').onclick = renderMenu;

function renderPause(confirmQuit = false) {
  showCard(`<h2>${t('pause.title')}</h2>
    ${settingsRows()}
    <div class="btns"><button id="pResume">${t('pause.resume')}</button></div>
    ${confirmQuit ? `<div class="sub hint" style="margin-top:12px">${t('pause.quitHint')}</div>` : ''}
    <div class="btns" style="margin-top:10px"><button class="alt" id="pRestart">${t('pause.restart')}</button><button class="${confirmQuit ? 'danger' : 'alt'}" id="pQuit">${t(confirmQuit ? 'pause.quitSure' : 'pause.quit')}</button></div>`);
  $('pResume').onclick = closePause;
  $('pRestart').onclick = () => startLevel(levelNo);
  $('pQuit').onclick = () => (confirmQuit ? showHome() : renderPause(true));
  bindSettings(() => renderPause(confirmQuit));
}
function openPause() {
  if (!started || paused || game.status !== 'playing') return;
  paused = true;
  hammerMode = false;
  renderItems();
  view.select(null);
  selected = null;
  renderPause();
}
function closePause() {
  if (!paused) return;
  paused = false;
  hideCard();
}
$('pauseBtn').onclick = openPause;
$('overlay').addEventListener('pointerdown', (ev) => {
  if (ev.target !== $('overlay')) return;
  if (paused) closePause(); // 点面板外面 = 继续
  else closeMenu();
});
window.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (menuOpen) closeMenu();
  else if (paused) closePause();
  else openPause();
});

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
  put(2, 2, Special.Burst);
}

function onEvent(e: GameEvent) {
  shown.apply(e);
  if (e.kind === 'match' || e.kind === 'blast') showPraise(e);
  if (e.kind === 'bonus') toast(`${t(e.reason === 'star' ? 'bonus.star' : 'bonus.chain')}!${e.moves ? ` ${t('bonus.moves', { n: e.moves })}` : ` ${t('bonus.secs', { n: e.seconds ?? 0 })}`}`);
  if (e.kind === 'boss' && game.boss) {
    stage.react(e, game.boss);
    if (e.act === 'defeat' || e.act === 'free') toast(t(`boss.win.${game.boss.kind}` as Key, { name: bossName(game.boss.chapter) }));
  }
  if (e.kind === 'monster-act') toast(t('monster.act'));
  if (e.kind === 'monster-defeat') toast(`${t('monster.defeat')}${e.bonus.moves ? ` ${t('bonus.moves', { n: e.bonus.moves })}` : ` ${t('bonus.secs', { n: e.bonus.seconds ?? 0 })}`}`);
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
  stage.refresh();
  renderHud();
}

// ---- 道具:锤子、洗牌、提示 ----
let hammerMode = false;
const ITEM_IDS: Record<ItemKind, [string, string]> = { hammer: ['toolHammer', 'nHammer'], shuffle: ['toolShuffle', 'nShuffle'], hint: ['toolHint', 'nHint'] };

function renderItems() {
  const items = loadItems();
  for (const k of ITEM_KINDS) {
    const [btn, n] = ITEM_IDS[k];
    $(n).textContent = String(items[k]);
    $(btn).classList.toggle('zero', items[k] <= 0);
  }
  $('toolHammer').classList.toggle('on', hammerMode);
}

function toggleHammer() {
  if (!canPlay()) return;
  if (hammerMode) {
    hammerMode = false;
    toast(t('tip.cancel'));
  } else if (loadItems().hammer <= 0) {
    toast(t('tip.none'));
  } else {
    hammerMode = true;
    toast(t('tip.hammer'));
  }
  renderItems();
}

async function useShuffleItem() {
  if (!canPlay()) return;
  if (!useItem('shuffle')) return void toast(t('tip.none'));
  hammerMode = false;
  renderItems();
  view.select(null);
  selected = null;
  await run(game.useShuffle());
}

async function useHintItem() {
  if (!canPlay()) return;
  const h = findHint(game.board);
  if (!h) return void toast(t('tip.noHint'));
  if (!useItem('hint')) return void toast(t('tip.none'));
  renderItems();
  busy = true;
  for (let k = 0; k < 2; k++) await Promise.all([view.wiggle(h[0]), view.wiggle(h[1])]);
  busy = false;
}

async function smash(cell: Pos) {
  hammerMode = false;
  if (!useItem('hammer')) return void renderItems();
  renderItems();
  view.select(null);
  selected = null;
  await run(game.useHammer(cell));
}

$('toolHammer').onclick = toggleHammer;
$('toolShuffle').onclick = () => void useShuffleItem();
$('toolHint').onclick = () => void useHintItem();

async function attempt(a: Pos, b: Pos) {
  view.select(null);
  selected = null;
  await run(game.play(a, b));
}

// ---- 输入:点选后点相邻格,或直接拖动 ----
const canvas = view.renderer.domElement;
let start: { cell: Pos; x: number; y: number } | null = null;
const isFrozen = (p: Pos) => game.board.ice[p.r * game.board.cols + p.c] > 0;
const canPlay = () => started && !paused && !busy && game.status === 'playing';

canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  start = null; // 上一次没收到 pointerup(比如拖出画布)留下的残局,一律作废
  if (!canPlay()) return;
  try { canvas.setPointerCapture(ev.pointerId); } catch { /* 合成事件没有活动指针 */ }
  const cell = view.pickCell(ev.clientX, ev.clientY);
  if (!cell) return;
  if (hammerMode) {
    start = null;
    void smash(cell);
    return;
  }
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
  if (ev.pointerType === 'mouse' && ev.buttons === 0) { start = null; return; } // 鼠标已经松开了,别再当拖动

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

canvas.addEventListener('pointercancel', () => { start = null; });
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
const panel = import.meta.env.DEV && (params.has('fps') || params.has('bench')) ? new FpsPanel() : null;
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
  if (started && !paused && !busy && game.status === 'playing' && game.config.limit.kind === 'time') {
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

if (import.meta.env.DEV && (params.has('level') || auto || params.has('demo'))) startLevel(levelNo);
else showHome();

// ?demo=row|col:摆好一个条纹球并自动触发,用来看它横着/竖着消一条的效果
function demoStripe() {
  const b = game.board;
  const r = 4;
  const c = 2;
  const at = (rr: number, cc: number) => rr * b.cols + cc;
  b.cells[at(r, c)] = 0;
  b.cells[at(r, c + 1)] = 0;
  b.cells[at(r + 1, c + 2)] = 0;
  b.cells[at(r, c + 2)] = 1;
  b.cells[at(r - 1, c + 2)] = 2;
  b.cells[at(r + 2, c + 2)] = 3;
  b.cells[at(r - 1, c)] = 2;
  b.cells[at(r + 1, c)] = 3;
  b.cells[at(r - 1, c + 1)] = 3;
  b.cells[at(r + 1, c + 1)] = 2;
  b.specials[at(r, c)] = params.get('demo') === 'col' ? Special.StripeCol : Special.StripeRow;
  if (params.get('demo') === 'cross') {
    // 两个条纹球(一横一竖)互换:十字
    b.specials[at(r, c)] = Special.StripeRow;
    b.specials[at(r, c + 1)] = Special.StripeCol;
    setTimeout(() => void attempt({ r, c }, { r, c: c + 1 }), 1500);
    return;
  }
  setTimeout(() => void attempt({ r, c: c + 2 }, { r: r + 1, c: c + 2 }), 1500);
}
