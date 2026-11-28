/** 进度存档:已解锁到第几关(下一关),以及每关的最好星级。 */
const LEVEL_KEY = 'gemcandy.level';
const STARS_KEY = 'gemcandy.stars';

const read = <T>(key: string, fallback: T, parse: (s: string) => T): T => {
  try {
    const s = localStorage.getItem(key);
    return s === null ? fallback : parse(s);
  } catch {
    return fallback;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 存不了就算了 */
  }
};

/** 现在能玩到的最高关(= 通关最高的那关 + 1)。 */
export const loadUnlocked = () => read(LEVEL_KEY, 1, (s) => Math.max(1, Number(s) || 1));
export const loadStars = (): Record<number, number> => read(STARS_KEY, {}, (s) => JSON.parse(s) as Record<number, number>);

/** 通关:解锁下一关,记录最好星级。 */
export function recordWin(level: number, stars: number) {
  write(LEVEL_KEY, String(Math.max(loadUnlocked(), level + 1)));
  const all = loadStars();
  all[level] = Math.max(all[level] ?? 0, stars);
  write(STARS_KEY, JSON.stringify(all));
}

/** 调试用:?unlock=N 假装已通关到第 N-1 关(星级随机)。 */
export function debugUnlock(n: number) {
  write(LEVEL_KEY, String(n));
  const all: Record<number, number> = {};
  for (let i = 1; i < n; i++) all[i] = 1 + ((i * 7) % 3);
  write(STARS_KEY, JSON.stringify(all));
}
