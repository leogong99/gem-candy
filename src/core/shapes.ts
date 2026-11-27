/**
 * 棋盘形状:# 是可玩格,. 是洞。
 * 规则:每一列的可玩格必须连续(洞只能出现在列的上端或下端)。
 */
export const SHAPES = {
  square: ['########', '########', '########', '########', '########', '########', '########', '########'],
  small: ['######', '######', '######', '######', '######', '######'],
  tall: ['#######', '#######', '#######', '#######', '#######', '#######', '#######', '#######', '#######'],
  octagon: ['..####..', '.######.', '########', '########', '########', '########', '.######.', '..####..'],
  heart: ['.##..##.', '########', '########', '.######.', '..####..', '...##...'],
  diamond: ['....#....', '...###...', '..#####..', '.#######.', '#########', '.#######.', '..#####..', '...###...', '....#....'],
  cross: ['...###...', '...###...', '...###...', '#########', '#########', '#########', '...###...', '...###...', '...###...'],
  pyramid: ['....#....', '...###...', '..#####..', '.#######.', '#########', '#########'],
} as const;

export type ShapeName = keyof typeof SHAPES;
export const SHAPE_NAMES = Object.keys(SHAPES) as ShapeName[];

export const SHAPE_LABEL: Record<ShapeName, string> = {
  square: '方形',
  small: '小方块',
  tall: '长条',
  octagon: '八角',
  heart: '爱心',
  diamond: '钻石',
  cross: '十字',
  pyramid: '金字塔',
};

export function shapeSize(name: ShapeName) {
  const rows = SHAPES[name];
  return { rows: rows.length, cols: rows[0].length };
}

export function shapeMask(name: ShapeName): boolean[] {
  return SHAPES[name].flatMap((row) => row.split('').map((ch) => ch === '#'));
}
