import type { BossState, GameEvent } from './core';
import { GEM_COLORS } from './render/gems';
import { t, type Key } from './i18n';

/** 每章的 Boss 造型(表情符号 + 主题色)。 */
const LOOKS = [
  { face: '🐻', a: '#ffb36b', b: '#ff7a59' },
  { face: '🐙', a: '#c9a6ff', b: '#8f6bff' },
  { face: '🍦', a: '#ffd1e8', b: '#ff8fc8' },
  { face: '🐲', a: '#9be0a6', b: '#35a665' },
  { face: '🐳', a: '#9ad7ff', b: '#4a8dff' },
  { face: '👾', a: '#b8a6ff', b: '#5a46c8' },
];
const look = (chapter: number) => LOOKS[(chapter - 1) % LOOKS.length];
export const bossName = (chapter: number) => t(`boss.name.${((chapter - 1) % 6) + 1}` as Key);
export const bossFace = (chapter: number) => look(chapter).face;

const dot = (color: number) =>
  `<span class="dot" style="display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:-2px;background:#${GEM_COLORS[color].toString(16).padStart(6, '0')}"></span>`;

/** 棋盘上方的 Boss 舞台:大角色 + 对话气泡 + 状态条。只管显示,规则全在 core。 */
export class BossStage {
  private el: HTMLElement;
  private bubbleTimer = 0;
  private s: BossState | null = null;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  /** 舞台高度(像素),给棋盘让位用。 */
  get height() {
    return this.s ? this.el.offsetHeight + 4 : 0;
  }

  show(s: BossState | null) {
    this.s = s;
    if (!s) {
      this.el.classList.add('hidden');
      this.el.innerHTML = '';
      return;
    }
    const l = look(s.chapter);
    this.el.classList.remove('hidden');
    this.el.style.setProperty('--ba', l.a);
    this.el.style.setProperty('--bb', l.b);
    this.el.innerHTML = `<div class="bface">${s.kind === 'rescue' ? `<span class="cage">${l.face}</span>` : l.face}</div>
      <div class="binfo"><div class="bname">${bossName(s.chapter)}</div><div class="bstat"></div><div class="bnext"></div></div>
      <div class="bbubble"></div>`;
    this.refresh();
  }

  private q(sel: string) {
    return this.el.querySelector(sel) as HTMLElement;
  }

  say(text: string, ms = 1800) {
    const b = this.q('.bbubble');
    if (!b) return;
    b.innerHTML = text;
    b.classList.add('on');
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = window.setTimeout(() => b.classList.remove('on'), ms);
  }

  private anim(cls: string, ms = 450) {
    const f = this.q('.bface');
    if (!f) return;
    f.classList.remove(cls);
    void f.offsetWidth;
    f.classList.add(cls);
    setTimeout(() => f.classList.remove(cls), ms);
  }

  /** 按当前 Boss 状态刷新血条/任务/倒计时。 */
  refresh() {
    const s = this.s;
    if (!s) return;
    let stat = '';
    let next = '';
    if (s.kind === 'battle') {
      const pct = Math.max(0, (s.hp / s.maxHp) * 100);
      stat = `<div class="hp"><div style="width:${pct}%"></div></div>`;
      next = t('boss.next.battle', { n: s.countdown });
    } else if (s.kind === 'feed') {
      const pips = Array.from({ length: s.need }, (_, i) => `<i class="${i < s.got ? 'on' : ''}"></i>`).join('');
      stat = `<div class="feedrow">${dot(s.color)}<span class="pips">${pips}</span></div>`;
      next = `${t('boss.feed.round', { n: Math.min(s.rounds, s.round + 1), m: s.rounds })} · ${t('boss.next.feed', { n: s.countdown })}`;
    } else {
      stat = `<div class="feedrow">🧚 ❄×${s.cage}</div>`;
      next = t('boss.next.rescue', { n: s.countdown });
    }
    this.q('.bstat').innerHTML = stat;
    this.q('.bnext').textContent = s.defeated ? '' : next;
  }

  /** 事件到来时的表演。state 是 core 里已经更新过的最新 Boss 状态。 */
  react(e: Extract<GameEvent, { kind: 'boss' }>, s: BossState) {
    this.s = s;
    if (e.act === 'hit') {
      this.anim('hit');
      this.q('.hp > div') && ((this.q('.hp > div') as HTMLElement).style.width = `${Math.max(0, (e.left / e.max) * 100)}%`);
      if (Math.random() < 0.35) this.say(t('boss.say.battle.hit'), 900);
    } else if (e.act === 'attack') {
      this.anim('atk');
      this.say(t(s.kind === 'rescue' ? 'boss.say.rescue.atk' : 'boss.say.battle.atk'));
    } else if (e.act === 'rage') {
      this.anim('atk', 700);
      this.say(t('boss.say.battle.rage'), 2200);
    } else if (e.act === 'feed') {
      this.anim('eat');
      if (e.roundDone) this.say(e.nextColor === undefined ? t('boss.say.full') : `${t('boss.say.feed.yum')} ${t('boss.say.feed.want', { dot: dot(e.nextColor) })}`, 2200);
    } else if (e.act === 'free') {
      this.anim('hit');
      this.say(t('boss.say.free'), 2400);
    } else if (e.act === 'defeat') {
      this.anim('die', 900);
      this.say(t(s.kind === 'feed' ? 'boss.say.full' : 'boss.say.defeat'), 2400);
    }
    this.refresh();
  }

  /** 开局问候。 */
  greet() {
    const s = this.s;
    if (!s) return;
    if (s.kind === 'feed') this.say(t('boss.say.feed.want', { dot: dot(s.color) }), 2600);
    else if (s.kind === 'battle') this.say(t('boss.say.battle.atk'), 2000);
  }
}
