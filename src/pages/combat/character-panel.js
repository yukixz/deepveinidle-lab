import { escapeHtml as esc } from '../../utils/html.js';

import {
  characterFoodSelection,
  characterGearRow,
  characterGroup,
  characterOutfitBlock,
  characterLoadout,
  characterSkills,
  characterRarityOptions,
} from '../../components/character-build.js';
import * as game from '../../upstream.js';

import { potionEffectNote } from '../../shared/character/potion-effects.js';
import { characterBonusField } from '../../components/character-bonus-fields.js';

import { bonusPercent } from '../../utils/number-format.js';

import { characterBuildPanel, characterStorageFailureText } from '../../shared/character/import-controls.js';
import { combatPotions, combatRooms, combatMasteries } from '../../shared/combat/combat-options.js';

import {
  gearEnhancementLimit,
  gearRelicLimit,
  equippedItemId,
  gearDetails,
  slots,
  foods,
  gearForStyle,
} from '../../shared/combat/model.js';
export function combatCharacter({ language, state, t, name, saveOK }) {
  const options = (arr, value) =>
    arr
      .map(
        ([v, label]) =>
          `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(label)}</option>`,
      )
      .join('');
  const number = (path, label, value, max, min = 0, step = 1) =>
    `<label class="number-field"><span>${esc(label)}</span><input type="number" data-path="${path}" value="${value}" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}"></label>`;

  function gearSummary(slot, g) {
    if (!g) return '—';
    const percent = (value) => bonusPercent(value, language);
    if (slot === 'earring' && state.gear.earring.id === game.earringIds.scholar) {
      const bonus = game.worldEarringBonus({ earring: equippedItemId(state.gear.earring) }, 'scholar');
      return (language === 'zh' ? '额外热门加成' : 'Extra hot bonus') + ' ' + percent(bonus);
    }
    const attributes =
      slot === 'mount'
        ? [[g.bonus, t('moveSpeed'), percent]]
        : [
            [g.accuracy, t('acc')],
            [g.strength, t('str')],
            [g.defence, t('def')],
            [
              g.speed,
              language === 'zh' ? '基础攻击间隔' : 'Base attack interval',
              (value) => `${Number(((value * game.tickMs) / 1000).toFixed(2))} ${t('second')}`,
            ],
            [g.luck, language === 'zh' ? '幸运' : 'Luck', percent],
          ];
    return (
      attributes
        .filter(([value]) => Number.isFinite(value) && value !== 0)
        .map(([value, label, format]) => `${label} ${format ? format(value) : value}`)
        .join(' · ') || '—'
    );
  }
  function equipRow(slot) {
    const value = state.gear[slot],
      { id } = value,
      empty = t(slot === 'weapon' ? 'unarmed' : 'empty');
    const choices = gearForStyle(slot, state.style)
      .sort((a, b) => a.levelReq - b.levelReq)
      .map((x) => [
        x.itemId,
        `${name(game.item(x.itemId).name)}${slot === 'mount' ? '' : ` · ${x.levelReq}`}`,
      ]);
    if (slot !== 'weapon' || state.style === 'melee') choices.unshift([0, empty]);
    return characterGearRow({
      language,
      attribute: 'data-path',
      slot,
      label: t(slot),
      value,
      choices,
      selectionTitle: id ? name(game.item(id).name) : empty,
      maxPlus: gearEnhancementLimit(id),
      canEnhance: game.canEnhance(id),
      hasRarity: game.itemSupportsRarity(id),
      relicLimit: gearRelicLimit(id),
      note: gearSummary(slot, id ? gearDetails(slot, equippedItemId(value)) : null),
    });
  }
  function combatCharacterPanel(controls) {
    const section = characterGroup;
    const level = (skill) => number(`levels.${skill}`, t(skill), state.levels[skill], game.maxLevel, 1);
    const styleOptions = ['melee', 'ranged', 'magic'].map((skill, i) => ({
      button: `<button type="button" data-preset="${skill}" aria-pressed="${state.style === skill}" class="${state.style === skill ? 'selected' : ''}"><span aria-hidden="true">${['⚔', '➶', '✧'][i]}</span>${t(skill)}</button>`,
      field: level(skill),
    }));
    const skills = characterSkills(language === 'zh' ? '战斗风格与等级' : 'Combat styles and levels', [
      ...styleOptions,
      ...['defence', 'hitpoints'].map((skill) => ({
        button: `<button type="button" disabled>${t(skill)}</button>`,
        field: level(skill),
      })),
    ]);
    const equipment = section(
      'equipment-settings',
      t('equipment'),
      `
  <div class="character-equipment">${slots.map(equipRow).join('')}</div>${characterOutfitBlock()}`,
    );
    const food = section(
      'food-settings',
      t('food'),
      `
  <div class="character-field-grid character-food-fields">
   ${characterFoodSelection({
     language,
     attribute: 'data-path',
     id: 'combat-food',
     label: t('food'),
     choices: foods.map((x) => [x.id, name(x.name)]),
     value: state.food.id,
     tier: state.food.tier,
     noteId: 'combat-food-healing',
   })}
   ${controls.food}
   ${['fed', 'rooted']
     .map(
       (key) => `<div class="character-food-buff">
    <label class="check"><span>${t(key)}</span><input type="checkbox" data-path="${key}" aria-describedby="combat-food-${key}-note" ${state[key] ? 'checked' : ''}></label>
    <p class="micro" id="combat-food-${key}-note">${t(key + 'Effect')}</p>
   </div>`,
     )
     .join('')}
  </div>`,
    );
    const potions = section(
      'potion-settings',
      t('potions'),
      `<div class="character-field-grid character-potions">${combatPotions
        .map(
          ({ kind, itemId }) => `
  <div><label class="potion"><span>${esc(name(game.item(itemId).name))}</span><select class="character-rarity" data-path="brews.${kind}">${options(characterRarityOptions(language, t('off')), state.brews[kind])}</select></label>
  <p class="micro">${esc(potionEffectNote(kind, state.brews[kind], language))}</p></div>`,
        )
        .join('')}</div>`,
    );
    const masteries = section(
      'mastery-settings',
      t('masteries'),
      `
  <div class="character-field-grid">${combatMasteries
    .map((m) =>
      characterBonusField('combat', `masteries.${m.id}`, name(m.name), state.masteries[m.id], language),
    )
    .join('')}</div>`,
    );
    const home = section(
      'home-settings',
      t('home'),
      `
  <div class="character-field-grid">${combatRooms
    .map((r) => characterBonusField('combat', `house.${r.id}`, name(r.name), state.house[r.id], language))
    .join('')}</div>`,
    );
    return characterBuildPanel(language, {
      page: 'combat',
      importId: 'import-character',
      statusId: 'import-status',
      content: `
  ${characterLoadout(skills, equipment, food + potions + masteries + home + controls.other)}
  <p class="save-note" id="save-note"${saveOK ? '' : ' data-import-problem'}>${saveOK ? '● ' + t('saved') : characterStorageFailureText(language)}</p>`,
    });
  }

  return { gearSummary, combatCharacterPanel, number, options };
}
