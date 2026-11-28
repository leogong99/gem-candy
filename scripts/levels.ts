import { getLevel } from '../src/core/index';
for (let n = 1; n <= 48; n++) {
  const l = getLevel(n);
  const g = l.goals.map((x) => (x.kind === 'score' ? `得分${x.target}` : x.kind === 'clear' ? `消色${x.type}×${x.target}` : x.kind === 'ice' ? `打冰${x.target}` : x.kind === 'monster' ? '击败怪物' : `合成${x.target}`)).join(' + ');
  const ice = (l.ice ? ` [冰${l.ice.count}×${l.ice.layers}]` : '') + (l.monster ? ` [怪物 血${l.monster.hp} 每${l.monster.every}步]` : '');
  console.log(String(n).padStart(2), l.shape.padEnd(8), l.types + '色', l.limit.kind === 'time' ? l.limit.value + '秒' : l.limit.value + '步', g + ice);
}
