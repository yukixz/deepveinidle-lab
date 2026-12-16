import { percentageField } from './percentage-field.js';
import { escapeHtml as escapeCharacterText } from '../utils/html.js';
export { escapeCharacterText };
import { gear, itemSupportsRarity } from '../upstream.js';
import { bindSearchSelect } from './search-select.js';
import { foodThresholds } from '../shared/combat/model.js';
import { translatedName } from '../core/i18n.js';

export const characterRarities = (language) =>
  language === 'zh'
    ? ['普通', '罕见', '稀有', '史诗', '传说']
    : ['Normal', 'Uncommon', 'Rare', 'Epic', 'Legendary'];

export function characterRarityOptions(language, inactive, tiers = [4, 3, 2, 1, 0]) {
  const names = characterRarities(language);
  const choices = tiers.map((tier) => [tier, names[tier]]);
  if (inactive !== undefined) choices.unshift([-1, inactive]);
  return choices;
}

const workSkillIcons = {
  mining: '<path d="M5 3c7-1 12 4 14 10M9 5l-6 14 3 2 7-14M4 3l3 1"/>',
  fishing:
    '<path d="M16 12c-3-6-9-6-13 0 4 6 10 6 13 0Zm0 0 5-5v10l-5-5M8 8l3-4 3 4M8 16l3 4 3-4"/><circle cx="6" cy="11" r=".7" fill="currentColor" stroke="none"/>',
  woodcutting: '<path d="m12 8-7 13 3 1 7-13M10 4l6 3 5-2-1 8-9-4Z"/>',
  thieving:
    '<path d="m8 3 2 5h4l2-5H8Zm2 5C6 11 4 14 4 17c0 3 3 4 8 4s8-1 8-4c0-3-2-6-6-9M9 8h6"/><circle cx="12" cy="15" r="2.5"/>',
  farming: '<path d="M12 21V4m0 6C8 10 6 8 6 5c4 0 6 2 6 5Zm0 6c4 0 6-2 6-5-4 0-6 2-6 5Z"/>',
  cooking: '<path d="M3 10h13v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm13 2h5M6 3v4m4-4v4m4-4v4"/>',
  smithing: '<path d="m5 3 9 3-3 7-9-3Zm5 9 8 9M15 4l5 2-3 7-5-2"/>',
  fletching: '<path d="m3 21 17-17M13 4h7v7M5 13v6h6M3 15h6v6"/>',
  herblore: '<path d="M9 3h6m-5 0v7L4 18a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-8V3M7 15h10"/>',
  crafting: '<path d="m5 21 13-17a2 2 0 0 1 3 2L7 22Zm11-13 3 2M4 5c7 0 2 7 7 7"/>',
};
const workGearNames = {
  pickaxe: 'Pickaxe',
  rod: 'Fishing rod',
  axe: 'Axe',
  gloves: 'Gloves',
  hoe: 'Hoe',
  amulet: 'Amulet',
  pan: 'Pan',
  hammer: 'Hammer',
  knife: 'Knife',
  mortar: 'Mortar',
  needle: 'Needle',
  mount: 'Mount',
  shield: 'Off-hand',
  helmet: 'Head',
  body: 'Body',
  legs: 'Legs',
  earring: 'Earring',
};

export const workSkillIcon = (skill) =>
  `<span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${workSkillIcons[skill]}</svg></span>`;
export const workGearLabel = (slot, language) => translatedName(workGearNames[slot], language);

export function characterOptions(choices, value) {
  return choices
    .map(
      ([id, label]) =>
        `<option value="${escapeCharacterText(id)}" ${String(id) === String(value) ? 'selected' : ''}>${escapeCharacterText(label)}</option>`,
    )
    .join('');
}

export function characterOutfitBlock(note = '') {
  return `<p class="character-outfit-effect">${escapeCharacterText(note)}</p>`;
}

export function characterGroup(id, label, content, open = true) {
  return `<details class="config-detail" id="${id}" ${open ? 'open' : ''}><summary>${escapeCharacterText(label)}</summary>${content}</details>`;
}

export function characterSkills(label, entries, { work = false } = {}) {
  return `<div class="character-levels"><div class="presets ${work ? 'gather-skills ' : ''}character-skills" role="group" aria-label="${escapeCharacterText(label)}">
 ${entries.map(({ button, field }) => `<div class="character-skill">${button}${field}</div>`).join('')}
 </div></div>`;
}

export function characterLoadout(skills, equipment, groups) {
  return `${skills}<div class="character-loadout">${equipment}<div class="character-groups">${groups}</div></div>`;
}

function itemSelector({ language, id, label, field, choices, value, tier, noteId, tiersFor }) {
  const esc = escapeCharacterText;
  const items = choices.map(([key, name]) => [
    key,
    name,
    tiersFor ? tiersFor(key) : key && itemSupportsRarity(key) ? [0, 1, 2, 3, 4] : [0],
  ]);
  const [, name, tiers] = items.find(([key]) => key === value);
  const title = tiers.length > 1 ? name + '·' + characterRarities(language)[tier] : name;
  return `<div class="search-select character-item">
 <input id="${id}" type="text" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" aria-label="${esc(label + ' · ' + title)}" title="${esc(title)}" ${noteId ? `aria-describedby="${noteId}"` : ''} ${field} data-item-id="${value}" data-tier="${tiers.length > 1 ? tier : tiers[0]}" data-items="${esc(JSON.stringify(items))}" placeholder="${language === 'zh' ? '搜索物品或稀有度' : 'Search item or rarity'}">
 <div id="${id}-list" class="search-select-list" role="listbox" aria-label="${esc(label)}" popover="manual" hidden></div><span id="${id}-status" role="status"></span></div>`;
}

export function bindCharacterItem(input, language, change) {
  const names = characterRarities(language);
  const options = JSON.parse(input.dataset.items).flatMap(([itemId, name, tiers]) =>
    tiers.map((tier) => ({
      level: gear(itemId)?.levelReq ?? 0,
      itemId,
      tier,
      name,
      value: `${itemId}:${tier}`,
      label: tiers.length > 1 ? name + '·' + names[tier] : name,
    })),
  );
  options.sort((a, b) => Number(!b.itemId) - Number(!a.itemId) || b.tier - a.tier || b.level - a.level);
  delete input.dataset.items;
  const value = input.dataset.itemId + ':' + input.dataset.tier;
  bindSearchSelect({
    id: input.id,
    root: input.getRootNode(),
    options,
    value,
    locateSelected: true,
    selectedLabel: (key) => options.find((x) => x.value === key).name,
    emptyText: language === 'zh' ? '无匹配项' : 'No matches',
    countText: () => '',
    onSelect: (key) => {
      const { itemId, tier } = options.find((x) => x.value === key);
      change({ id: itemId, tier });
      const next = document.getElementById(input.id);
      next?.focus({ preventScroll: true });
    },
  });
}

export function characterFoodSelection({
  language,
  attribute,
  id,
  label,
  choices,
  value,
  tier,
  noteId,
  note = '',
}) {
  const esc = escapeCharacterText;
  return `<div class="character-food-selection">
  <div class="character-food-choice">
   <label for="${id}">${esc(label)}</label>
   ${itemSelector({ language, id, label, choices, value, tier, noteId, field: `${attribute}="food.id"` })}
  </div>
  <p class="micro" id="${noteId}">${esc(note)}</p>
 </div>`;
}

export function characterFoodThreshold(language, attribute, value, disabled = false, label) {
  const zh = language === 'zh';
  label ??= zh ? '自动进食阈值' : 'Auto-eat threshold';
  const [min, next] = foodThresholds,
    max = foodThresholds.at(-1),
    step = next - min;
  const hint = zh
    ? `${min}%–${max}%，每 ${step} 个百分点一档`
    : `${min}%–${max}% in steps of ${step} percentage points`;
  return percentageField(
    label,
    `class="food-threshold" inputmode="numeric" required min="${min}" max="${max}" step="${step}"
  ${attribute} value="${value}" title="${hint}" ${disabled ? 'disabled' : ''}`,
    'potion',
  );
}

export function characterGearRow({
  language,
  attribute,
  slot,
  label,
  value,
  choices,
  maxPlus,
  canEnhance,
  tiersFor,
  note,
  relicLimit = 0,
}) {
  const { id, tier, plus, relics } = value,
    field = (part) => `${attribute}="gear.${slot}.${part}"`,
    zh = language === 'zh',
    relicLabel = zh ? '已投入遗物' : 'Relics invested',
    esc = escapeCharacterText;
  return `<div class="gear-row"><div class="gear-name"><span>${esc(label)}</span>
 ${itemSelector({ language, id: attribute + '-' + slot, label, choices, value: id, tier, field: field('id'), tiersFor })}</div>
 ${relicLimit ? `<label class="gear-number gear-relic-progress" title="${relicLabel}"><span aria-hidden="true">◆</span><input type="number" aria-label="${relicLabel}" min="1" max="${relicLimit}" step="1" ${field('relics')} value="${relics ?? 0}"></label>` : ''}
 <div class="gear-mods"><label class="gear-number enhance"><span>+</span><input type="number" min="0" max="${maxPlus}" step="1" ${field('plus')} value="${plus}" aria-label="${esc(label + ' ' + (zh ? '强化' : 'Enhance'))}" ${!id || !canEnhance ? 'disabled' : ''}></label></div>
 <small class="gear-stats">${esc(note)}</small></div>`;
}
