import type { Pos } from './types';

/**
 * Boss:每章末尾的守关大王,站在棋盘外面的场景里。三种打法轮换:
 * - battle 守关大王:你消球就是发射糖弹打它,它隔几步往棋盘上砸冰块;
 * - feed   馋嘴大王:它点名要某种颜色的糖,消对应颜色的球就是在喂它,喂满几口就过关;
 * - rescue 救精灵:闪糖精灵被关在棋盘里的冰牢笼里,把冰砸开就救出来,Boss 会一层层加固牢笼。
 */
export type BossKind = 'battle' | 'feed' | 'rescue';

/** 第几章用哪种 Boss(循环)。 */
export const BOSS_PLAN: BossKind[] = ['feed', 'battle', 'rescue', 'battle', 'feed', 'rescue'];

export interface BossSpec {
  kind: BossKind;
  /** 第几章(从 1 开始),决定 Boss 的造型和台词 */
  chapter: number;
  hp?: number;
  /** battle:每几步砸一次冰;feed:每一口的步数限期;rescue:每几步加固牢笼 */
  every: number;
  rounds?: number;
  need?: number;
  /** rescue:牢笼初始冰层数 */
  cage?: number;
}

export interface BossState {
  kind: BossKind;
  chapter: number;
  hp: number;
  maxHp: number;
  every: number;
  countdown: number;
  rage: boolean;
  /** feed:当前第几口(从 0 开始)、共几口、想吃的颜色、这口还差多少 */
  round: number;
  rounds: number;
  color: number;
  need: number;
  got: number;
  /** rescue:牢笼现在几层冰、最多几层 */
  cage: number;
  cageMax: number;
  defeated: boolean;
}

/** Boss 相关的事件。 */
export type BossAct =
  | { act: 'hit'; damage: number; left: number; max: number } // battle:挨了一发糖弹
  | { act: 'feed'; count: number; got: number; need: number; color: number; round: number; rounds: number; roundDone: boolean; nextColor?: number }
  | { act: 'attack'; cells: { pos: Pos; layers: number }[]; reason: 'timer' | 'angry' | 'reinforce' }
  | { act: 'tick'; left: number }
  | { act: 'rage' }
  | { act: 'free'; pos: Pos } // rescue:牢笼碎了,精灵获救
  | { act: 'defeat' };

export const bossHpFor = (chapter: number) => 100 + 18 * (chapter - 1);
