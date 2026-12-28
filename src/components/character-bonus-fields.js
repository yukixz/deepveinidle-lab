import {
  houseBonus,
  houseLevelLimit,
  masteryMultiplier,
  masteryRankLimit,
  perks,
  rooms,
  tickMs,
} from '../upstream.js';
import { bonusPercent, formatPercent } from '../utils/number-format.js';

const houseEffects = {
  combatXp: ['战斗经验', 'Combat XP'],
  skillXp: ['防御经验', 'Defence XP'],
  rareChance: ['稀有发现', 'Rare finds'],
  gatherSpeed: ['采集速度', 'Gather speed'],
  craftSpeed: ['制造速度', 'Craft speed'],
  alchemyYield: ['炼金速度', 'Alchemy speed'],
  melee: ['近战伤害', 'Melee damage'],
  ranged: ['远程伤害', 'Ranged damage'],
  magic: ['魔法伤害', 'Magic damage'],
};
const escapeLabel = (value) =>
  value.replace(/[&<>]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);

export function characterFieldWithNote(field, note) {
  return `<div>${field}<p class="micro">${escapeLabel(note)}</p></div>`;
}

export function compactSelectLabel(label) {
  return `<span class="compact-select-label" aria-hidden="true">${escapeLabel(label)}</span>`;
}

export const compactRarityLabel = (tier) => ['Norm.', 'Unc.', 'Rare', 'Epic', 'Leg.'][tier];

function perkNote(page, id, level, language) {
  const zh = language === 'zh';
  const gathering = page === 'gather';
  switch (id) {
    case 'pockets':
      return zh ? `背包容量 +${level} 格` : `Pack slots +${level}`;
    case 'meals':
      return (zh ? '食物恢复 ' : 'Food healing ') + bonusPercent(level * 0.025, language);
    case 'quick': {
      const label =
        page === 'boss-feed' || page === 'dungeon'
          ? zh
            ? '采集与制造速度'
            : 'Gathering and crafting speed'
          : gathering
            ? zh
              ? '采集速度'
              : 'Gathering speed'
            : zh
              ? '制造速度'
              : 'Crafting speed';
      return label + ' ' + bonusPercent(level * 0.005, language);
    }
    case 'hands': {
      const effect = gathering
        ? zh
          ? '偷窃被抓概率'
          : 'Chance of being caught'
        : zh
          ? '烹饪烧焦概率'
          : 'Burn chance';
      const reduction = formatPercent((level * 3) / 100, language);
      return zh ? `${effect}相对降低 ${reduction}` : `${effect} reduced by ${reduction} (relative)`;
    }
    case 'rest': {
      const seconds = ((level * tickMs) / 1000).toLocaleString(language, { maximumFractionDigits: 2 });
      return zh ? `泉水每点恢复时间缩短 ${seconds} 秒` : `Fountain healing interval reduced by ${seconds} s`;
    }
    default:
      throw Error('Unknown perk: ' + id);
  }
}

export function characterBonusNote(page, path, level, language) {
  const [group, id] = path.split('.');
  const index = language === 'zh' ? 0 : 1;
  if (group === 'perks') return perkNote(page, id, level, language);
  if (group === 'masteries') {
    const bonus = masteryMultiplier({ [id]: level }, id) - 1;
    return (index === 0 ? '当前加成' : 'Current bonus') + ' ' + bonusPercent(bonus, language);
  }
  const room = rooms.find((room) => room.id === id);
  const key = room.bonus.kind === 'dmg' ? room.bonus.skill : room.bonus.kind;
  const bonus = bonusPercent(houseBonus(room, level), language);
  if (page === 'craft' && key === 'alchemyYield')
    return index === 0
      ? `溶解速度 ${bonus}（不加速钥匙）`
      : `Dissolving speed ${bonus} (does not speed keys)`;
  return houseEffects[key][index] + ' ' + bonus;
}

export function characterBonusField(page, path, label, level, language, { inputPath = path } = {}) {
  const [group, id] = path.split('.');
  const field = page === 'combat' ? 'data-path' : `data-${page}-field`;
  if (page === 'combat' && group === 'perks') inputPath = id === 'meals' ? 'meals' : `manual.${path}`;
  const noteId = `${page}-bonus-${path.replace('.', '-')}`;
  const max =
    group === 'perks'
      ? perks.find((perk) => perk.id === id).ranks
      : group === 'masteries'
        ? masteryRankLimit
        : houseLevelLimit;
  return `<div class="character-bonus-field">
  <label class="number-field"><span>${escapeLabel(label)}</span><input type="number" ${field}="${inputPath}" value="${level}" min="0" max="${max}" step="1" aria-describedby="${noteId}"></label>
  <p class="micro character-bonus-note" id="${noteId}">${characterBonusNote(page, path, level, language)}</p>
 </div>`;
}

export function updateCharacterBonusNote(input, page, path, level, language) {
  const note = input.closest('.character-bonus-field')?.querySelector('.character-bonus-note');
  if (note) note.textContent = characterBonusNote(page, path, level, language);
}
