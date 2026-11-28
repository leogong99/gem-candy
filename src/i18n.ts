/** 中英文界面文字。默认跟随系统语言,地图页右上角可以切换,?lang=en|zh 也可以指定。 */
export type Lang = 'zh' | 'en';
const KEY = 'sugarsparkle.lang';

const dict = {
  zh: {
    title: '闪糖物语',
    'hud.level': '关卡',
    'hud.score': '分数',
    'hud.moves': '步数',
    'hud.time': '时间',
    play: '▶ 开始',
    map: '☰ 地图',
    chapter: '第 {n} 章',
    'world.0': '糖果草原',
    'world.1': '果冻森林',
    'world.2': '冰淇淋雪山',
    'world.3': '巧克力火山',
    'world.4': '彩虹云端',
    'world.5': '星空乐园',
    'goal.score': '得分',
    'goal.clear': '消除',
    'goal.make': '合成特殊球',
    'goal.ice': '打碎冰球',
    'goal.bomb': '拆除炸弹',
    'goal.rock': '敲碎石块',
    'goal.monster': '击败怪物',
    'line.score': '得分达到 {n}',
    'line.clear': '消除 {n} 个{dot}宝石',
    'line.ice': '❄ 打碎 {n} 个冰封的球(要消好几次)',
    'line.bomb': '💣 拆除 {n} 颗炸弹:在倒计时走完前把它消掉',
    'line.rock': '🪨 敲碎 {n} 块石头:在石头旁边消球',
    'line.monster': '👾 击败怪物:在它脚下的红色范围里消球,把血打光',
    'line.make': '合成 {n} 个特殊球',
    'intro.level': '第 {n} 关',
    'intro.board': '{shape}棋盘 · {types} 种宝石',
    'intro.boss': '👑 Boss 关:大怪物警戒范围是 5×5,血很厚!',
    'intro.moves': '{n} 步内完成:',
    'intro.time': '{n} 秒内(限时)完成:',
    start: '开始',
    win: '过关啦!',
    'lose.time': '时间到了',
    'lose.moves': '步数用完了',
    retryHint: '再来一次吧',
    score: '得分',
    record: '🏆 新纪录!',
    best: '最高分 {n}',
    skip: '跳过本关',
    next: '下一关',
    retry: '重试',
    toMap: '关卡地图',
    'praise.6': '太神啦!',
    'praise.5': '超赞!',
    'praise.4': '好厉害!',
    'praise.blast': '大爆破!',
    'praise.3': '完美!',
    'praise.2': '很棒!',
    'praise.1': '不错!',
    combo: '连击 ×{n}',
    'bonus.star': '奖励宝石',
    'bonus.chain': '连锁奖励',
    'bonus.moves': '+{n} 步',
    'bonus.secs': '+{n} 秒',
    'monster.act': '怪物发飙了!',
    'monster.defeat': '击败怪物!',
    'shape.square': '方形',
    'shape.small': '小方块',
    'shape.tall': '长条',
    'shape.octagon': '八角',
    'shape.heart': '爱心',
    'shape.diamond': '钻石',
    'shape.cross': '十字',
    'shape.pyramid': '金字塔',
    'item.hammer': '锤子',
    'item.shuffle': '洗牌',
    'item.hint': '提示',
    'tip.hammer': '🔨 点一个球把它砸掉',
    'tip.none': '道具用完了',
    'tip.cancel': '已取消',
    'tip.noHint': '暂时没有可走的步',
    'chest.title': '宝箱开啦!',
    'chest.ok': '收下',
    'chest.locked': '通过第 {n} 关就能打开',
    langBtn: 'EN',
  },
  en: {
    title: 'Sugar Sparkle',
    'hud.level': 'Level',
    'hud.score': 'Score',
    'hud.moves': 'Moves',
    'hud.time': 'Time',
    play: '▶ Play',
    map: '☰ Map',
    chapter: 'Chapter {n}',
    'world.0': 'Candy Meadow',
    'world.1': 'Jelly Forest',
    'world.2': 'Ice Cream Peaks',
    'world.3': 'Chocolate Volcano',
    'world.4': 'Rainbow Clouds',
    'world.5': 'Starlight Park',
    'goal.score': 'Score',
    'goal.clear': 'Clear',
    'goal.make': 'Make specials',
    'goal.ice': 'Break ice',
    'goal.bomb': 'Defuse bombs',
    'goal.rock': 'Smash rocks',
    'goal.monster': 'Defeat monster',
    'line.score': 'Reach {n} points',
    'line.clear': 'Clear {n} {dot}gems',
    'line.ice': '❄ Break {n} frozen gems (needs several hits)',
    'line.bomb': '💣 Defuse {n} bombs: clear them before the countdown ends',
    'line.rock': '🪨 Smash {n} rocks: clear gems next to them',
    'line.monster': '👾 Defeat the monster: clear gems in the red zone under it until its HP is gone',
    'line.make': 'Make {n} special gems',
    'intro.level': 'Level {n}',
    'intro.board': '{shape} board · {types} gem types',
    'intro.boss': '👑 Boss level: the big monster guards a 5×5 zone and has lots of HP!',
    'intro.moves': 'Within {n} moves:',
    'intro.time': 'Within {n} s (timed):',
    start: 'Start',
    win: 'Level clear!',
    'lose.time': "Time's up",
    'lose.moves': 'Out of moves',
    retryHint: 'Give it another go!',
    score: 'Score',
    record: '🏆 New record!',
    best: 'Best {n}',
    skip: 'Skip level',
    next: 'Next level',
    retry: 'Retry',
    toMap: 'Level map',
    'praise.6': 'Unreal!',
    'praise.5': 'Awesome!',
    'praise.4': 'Great!',
    'praise.blast': 'Big blast!',
    'praise.3': 'Perfect!',
    'praise.2': 'Nice!',
    'praise.1': 'Good!',
    combo: 'Combo ×{n}',
    'bonus.star': 'Bonus gem',
    'bonus.chain': 'Chain bonus',
    'bonus.moves': '+{n} moves',
    'bonus.secs': '+{n} s',
    'monster.act': 'The monster is furious!',
    'monster.defeat': 'Monster defeated!',
    'shape.square': 'Square',
    'shape.small': 'Mini',
    'shape.tall': 'Tall',
    'shape.octagon': 'Octagon',
    'shape.heart': 'Heart',
    'shape.diamond': 'Diamond',
    'shape.cross': 'Cross',
    'shape.pyramid': 'Pyramid',
    'item.hammer': 'Hammer',
    'item.shuffle': 'Shuffle',
    'item.hint': 'Hint',
    'tip.hammer': '🔨 Tap a gem to smash it',
    'tip.none': 'Out of that power-up',
    'tip.cancel': 'Cancelled',
    'tip.noHint': 'No moves right now',
    'chest.title': 'Chest opened!',
    'chest.ok': 'Collect',
    'chest.locked': 'Clear level {n} to open',
    langBtn: '中文',
  },
} as const;

export type Key = keyof (typeof dict)['zh'];

function detect(): Lang {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'zh') return q;
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    /* 忽略 */
  }
  return (navigator.language || 'zh').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

let current: Lang = detect();
export const lang = () => current;

export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* 忽略 */
  }
}

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  let s: string = dict[current][key];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
