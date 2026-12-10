import { Special, type GameEvent } from './core';
import { sfx } from './audio/sfx';

type Handler<K extends GameEvent['kind']> = (e: Extract<GameEvent, { kind: K }>) => void;

let hapticsOn = true;
export const setHaptics = (on: boolean) => {
  hapticsOn = on;
};

const buzz = (ms: number | number[]) => {
  if (!hapticsOn) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 不支持就忽略 */
  }
};

/**
 * 反馈表:每一种事件都必须有声音(和触感)。
 * 用映射类型保证:新增事件而漏写反馈,TypeScript 会直接报错。
 * 动画在 BoardView.play 里按同一事件播放。
 */
export const feedbackTable: { [K in GameEvent['kind']]: Handler<K> } = {
  swap: () => {
    sfx.swap();
    buzz(8);
  },
  'invalid-swap': () => {
    sfx.invalid();
    buzz([20, 40, 20]);
  },
  match: (e) => {
    sfx.match(e.combo, e.cells.length);
    if (e.create) sfx.create();
    if (e.frozen?.length) sfx.iceHit();
    if (e.thawed?.length) sfx.iceBreak();
    buzz(e.create ? 35 : 12);
  },
  blast: (e) => {
    if (e.special === Special.Rainbow) sfx.rainbow();
    else if (e.special === Special.Burst) sfx.burst();
    else sfx.stripe();
    if (e.frozen?.length) sfx.iceHit();
    if (e.thawed?.length) sfx.iceBreak();
    buzz([30, 30, 60]);
  },
  'level-end': (e) => {
    if (e.result === 'won') {
      sfx.win();
      buzz([30, 40, 30, 40, 80]);
    } else {
      sfx.lose();
      buzz(120);
    }
  },
  'star-collect': () => {
    sfx.starGet();
    buzz(25);
  },
  'bomb-defuse': () => {
    sfx.defuse();
    buzz([20, 20, 40]);
  },
  'bomb-tick': (e) => sfx.bombTick(Math.min(...e.bombs.map((b) => b.left))),
  'bomb-explode': () => {
    sfx.boom();
    buzz([120, 50, 200]);
  },
  'rock-break': () => {
    sfx.rockBreak();
    buzz(30);
  },
  bonus: () => {
    sfx.win();
    buzz([30, 30, 60]);
  },
  'monster-tick': (e) => sfx.monsterTick(e.left),
  'monster-hit': () => {
    sfx.monsterHit();
    buzz(40);
  },
  'monster-defeat': () => {
    sfx.monsterDie();
    buzz([40, 30, 40, 30, 90]);
  },
  'monster-act': () => {
    sfx.monsterRoar();
    buzz([80, 40, 120]);
  },
  boss: (e) => {
    if (e.act === 'hit') sfx.monsterHit();
    else if (e.act === 'feed') sfx.starGet();
    else if (e.act === 'attack' || e.act === 'rage') {
      sfx.monsterRoar();
      buzz([80, 40, 120]);
    } else if (e.act === 'tick') sfx.monsterTick(e.left);
    else if (e.act === 'free') sfx.win();
    else if (e.act === 'defeat') {
      sfx.monsterDie();
      buzz([40, 30, 40, 30, 90]);
    }
  },
  convert: () => {
    sfx.starGet();
    buzz([30, 20, 30]);
  },
  fall: () => sfx.land(),
  spawn: () => {},
  shuffle: () => {
    sfx.shuffle();
    buzz(30);
  },
};

export function feedback(e: GameEvent) {
  (feedbackTable[e.kind] as (e: GameEvent) => void)(e);
}
