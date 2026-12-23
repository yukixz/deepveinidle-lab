import { percentageField } from './percentage-field.js';
import { escapeHtml as escapeCharacterText } from '../utils/html.js';
export { escapeCharacterText };
import { gameIcon } from './game-icon.js';
import { gear, itemSupportsRarity, withRarity } from '../upstream.js';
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

// Each choice keeps its original stored value. Dust also supplies a different name and icon per choice.
export function consumableSelect({ language, name, itemId, value, field = '', disabled = false, choices }) {
  const inactive = language === 'zh' ? '未启用' : 'Inactive';
  const entries = choices ?? characterRarityOptions(language, inactive);
  const esc = escapeCharacterText;
  const rich = globalThis.HTMLSelectedContentElement && globalThis.CSS?.supports('appearance: base-select');
  let current = '';
  const options = entries.map(([key, status, label = name, id = itemId]) => {
    const selected = String(value) === String(key);
    const caption = `${gameIcon(id ? 'item-' + id : null)}<span class="consumable-name" title="${esc(label)}">${esc(label)}</span><span>·${esc(status)}</span>`;
    if (selected) current = caption;
    return `<option value="${esc(key)}" data-status="${esc(status)}" ${selected ? 'selected' : ''}>${rich ? caption : esc(label + '·' + status)}</option>`;
  });
  return `<label class="consumable${rich ? ' rich-select' : ''}">
    <select ${field} aria-label="${esc(name)}" ${choices ? '' : 'class="character-rarity"'} ${disabled ? 'disabled' : ''}>
      ${rich ? '<button type="button"><selectedcontent></selectedcontent></button>' : ''}${options.join('')}
    </select>
    ${rich ? '' : `<span class="consumable-current" aria-hidden="true">${current}</span>`}
  </label>`;
}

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
  flask: 'Flask',
  mount: 'Mount',
  shield: 'Off-hand',
  helmet: 'Head',
  body: 'Body',
  legs: 'Legs',
  earring: 'Earring',
};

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

export function characterGearRows(slots, renderRow) {
  return `<div class="character-equipment">${slots.map(renderRow).join('')}</div>`;
}

export function characterLoadout(skills, equipment, groups) {
  return `${skills}<div class="character-loadout"><div class="character-gear-groups">${equipment}</div><div class="character-groups">${groups}</div></div>`;
}

const itemIconKey = (id, tier) => (id ? 'item-' + withRarity(id, tier) : null);

function itemSelector({ language, id, label, field, choices, value, tier, noteId, tiersFor }) {
  const esc = escapeCharacterText;
  const items = choices.map(([key, name]) => [
    key,
    name,
    tiersFor ? tiersFor(key) : key && itemSupportsRarity(key) ? [0, 1, 2, 3, 4] : [0],
  ]);
  const [, name, tiers] = items.find(([key]) => key === value);
  const selectedTier = tiers.length > 1 ? tier : tiers[0];
  const title = tiers.length > 1 ? name + '·' + characterRarities(language)[tier] : name;
  return `<div class="search-select character-item">
 <input id="${id}" type="text" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" aria-label="${esc(label + ' · ' + title)}" title="${esc(title)}" ${noteId ? `aria-describedby="${noteId}"` : ''} ${field} data-item-id="${value}" data-tier="${selectedTier}" data-items="${esc(JSON.stringify(items))}" placeholder="${language === 'zh' ? '搜索物品或稀有度' : 'Search item or rarity'}">
 ${gameIcon(itemIconKey(value, selectedTier))}
 <div id="${id}-list" class="search-select-list" role="listbox" aria-label="${esc(label)}" popover="manual" hidden></div><span id="${id}-status" role="status"></span></div>`;
}

export function bindCharacterItem(input, language, change) {
  const names = characterRarities(language);
  const options = JSON.parse(input.dataset.items).flatMap(([itemId, name, tiers]) =>
    tiers.map((tier) => ({
      level: gear(itemId)?.levelReq ?? 0,
      itemId,
      icon: itemIconKey(itemId, tier),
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
   ${itemSelector({ language, id, label, choices, value, tier, noteId, field: `${attribute}="food.id"` })}
  </div>
  <p class="micro" id="${noteId}">${esc(note)}</p>
 </div>`;
}

export function characterFoodThreshold(language, attribute, value, disabled = false, label) {
  const zh = language === 'zh';
  label ??= zh ? '进食阈值' : 'Auto-eat threshold';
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
