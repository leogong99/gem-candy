import type { BossAct } from './boss';
export interface Pos {
  r: number; // 行,0 为最上面
  c: number; // 列,0 为最左边
}

export const EMPTY = -1;
/** 彩色球没有颜色,用这个值占位;它不会参与普通三连。 */
export const RAINBOW_TYPE = -2;
/** 棋盘上不存在的格子(异形棋盘的空洞),不参与任何规则。 */
export const HOLE = -3;
/** 石块:不能交换、不参与三连,会随重力下落;旁边的球被消掉时碎裂。 */
export const ROCK = -4;

/** 特殊球种类,存在 Board.specials 里。 */
export const Special = {
  None: 0,
  StripeRow: 1, // 消除时清掉所在整行
  StripeCol: 2, // 消除时清掉所在整列
  Rainbow: 3, // 和某色交换,清掉全盘该色;两个彩色球交换,清掉全盘
  Burst: 4, // 爆破球:L/T 形消除产出,消除时清掉周围 3×3
} as const;

export interface Board {
  rows: number;
  cols: number;
  /** 宝石种类数,取值 0..types-1 */
  types: number;
  /** 行优先,下标 = r * cols + c。EMPTY 为空,RAINBOW_TYPE 为彩色球 */
  cells: number[];
  /** 与 cells 一一对应,取值见 Special */
  specials: number[];
  /** 与 cells 一一对应,冰层数:0 没有冰;>0 被冰封,不能被交换,每被消到一次掉一层,冰耗尽那次才消掉 */
  ice: number[];
  /** 与 cells 一一对应,1 表示这是奖励宝石:被消掉时奖励步数/时间 */
  star: number[];
  /** 与 cells 一一对应,炸弹倒计时:0 没有炸弹;>0 还剩几步,走完一步减 1,减到 0 就爆炸输掉;把它消掉就拆除 */
  fuse: number[];
  /** 石头球标记:1 = 这颗球是石头造型(颜色照常,跟同色球一起消) */
  rock: number[];
}

export interface FallMove {
  from: Pos;
  to: Pos;
}

export interface SpawnItem {
  pos: Pos; // 最终落点
  type: number;
  /** 从棋盘上方多少格之外落下(>=1) */
  drop: number;
}

/** 规则层输出的事件流。表现层只订阅事件,不碰规则。 */
export type GameEvent =
  | { kind: 'swap'; a: Pos; b: Pos }
  | { kind: 'invalid-swap'; a: Pos; b: Pos }
  | {
      kind: 'match';
      /** 被消掉的格子(不含正在产出特殊球的那一格) */
      cells: Pos[];
      type: number;
      points: number;
      combo: number;
      /** 被消到但还没解冻的冰封球:球留在原地,只掉了一层冰 */
      frozen?: { pos: Pos; left: number }[];
      /** 冰耗尽、连球一起消掉的格子(冰壳碎裂) */
      thawed?: Pos[];
      /** 超过 3 个球出条纹球、直线 5 连出彩色球:该格保留并变成特殊球 */
      create?: { pos: Pos; type: number; special: number };
    }
  | {
      kind: 'blast';
      /** 特殊球发动的位置 */
      origin: Pos;
      special: number;
      /** 彩色球清除的颜色,-1 表示全盘 */
      type: number;
      /** 这次额外清掉的格子 */
      cells: Pos[];
      frozen?: { pos: Pos; left: number }[];
      thawed?: Pos[];
      /** 与 cells 一一对应的颜色(用来统计"消除某色"目标) */
      types: number[];
      points: number;
      combo: number;
    }
  | { kind: 'convert'; origin: Pos; cells: { pos: Pos; special: number }[] } // 彩色球 + 条纹球:同色球变条纹球
  | { kind: 'fall'; moves: FallMove[] }
  | { kind: 'spawn'; items: SpawnItem[] }
  | { kind: 'shuffle'; cells: number[]; specials: number[] }
  | { kind: 'monster-tick'; left: number } // 怪物倒计时(还剩几步发作)
  | { kind: 'monster-hit'; pos: Pos; left: number } // 怪物被打到,剩余血量
  | { kind: 'rock-break'; cells: Pos[] }
  | { kind: 'star-collect'; cells: Pos[] }
  | { kind: 'bomb-defuse'; cells: Pos[] }
  | { kind: 'bomb-tick'; bombs: { pos: Pos; left: number }[] }
  | { kind: 'bomb-explode'; pos: Pos }
  | { kind: 'bonus'; reason: 'chain' | 'star'; moves?: number; seconds?: number }
  | { kind: 'monster-defeat'; pos: Pos; bonus: { moves?: number; seconds?: number } }
  | { kind: 'monster-act'; from: Pos; to: Pos; changed: { pos: Pos; type: number }[] } // 怪物发作:搞乱周围的球,然后跳走
  | ({ kind: 'boss' } & BossAct)
  | { kind: 'level-end'; result: 'won' | 'lost'; stars: number };
