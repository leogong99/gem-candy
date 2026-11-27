export interface Pos {
  r: number; // 行,0 为最上面
  c: number; // 列,0 为最左边
}

export const EMPTY = -1;

export interface Board {
  rows: number;
  cols: number;
  /** 宝石种类数,取值 0..types-1 */
  types: number;
  /** 行优先,下标 = r * cols + c */
  cells: number[];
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
  | { kind: 'match'; cells: Pos[]; type: number; points: number; combo: number }
  | { kind: 'fall'; moves: FallMove[] }
  | { kind: 'spawn'; items: SpawnItem[] }
  | { kind: 'shuffle'; cells: number[] };
