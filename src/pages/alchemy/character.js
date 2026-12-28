import { characterBuildPanel } from '../../shared/character/import-controls.js';
import {
  characterGroup,
  characterSkills,
  characterGearRows,
  characterLoadout,
  consumableSelect,
} from '../../components/character-build.js';
import { workGearRow, workEquipmentNote } from '../../components/work-gear.js';
import { characterBonusField } from '../../components/character-bonus-fields.js';
import { bonusPercentageField } from '../../components/percentage-field.js';
import { gameIcon } from '../../components/game-icon.js';
import { translatedName, translatedItemName } from '../../core/i18n.js';
import { craftingSlotItems, craftingPotions } from '../../shared/work/crafting-model.js';
import { gatheringGear } from '../../shared/work/gathering-model.js';
import { potionEffectNote } from '../../shared/character/potion-effects.js';
import * as game from '../../upstream.js';
import { slots, masteries, perks, rooms } from './model.js';

export function character(state, language) {
  const t = (zh, en) => (language === 'zh' ? zh : en);
  const label = t('炼金', 'Alchemy');
  const skills = characterSkills(
    label,
    [
      {
        button: `<span class="character-skill-label selected">${gameIcon('alchemy')}${label}</span>`,
        field: `<input type="number" min="1" max="${game.maxLevel}" aria-label="${t('炼金等级', 'Alchemy level')}" data-alchemy-field="levels.alchemy" value="${state.levels.alchemy}">`,
      },
    ],
    { work: true },
  );
  const gear = characterGearRows(slots, (slot) => {
    const value = state.gear[slot];
    const item = value.id
      ? gatheringGear(slot, game.encode(game.withRarity(value.id, value.tier), value.plus))
      : null;
    const note = !item
      ? '—'
      : slot === 'body'
        ? workEquipmentNote(slot, state, language)
        : t(slot === 'mount' ? '移动速度' : '溶解速度', slot === 'mount' ? 'Movement' : 'Dissolve speed') +
          ' +' +
          Number((item.bonus * 100).toFixed(2)) +
          '%';
    return workGearRow({
      language,
      attribute: 'data-alchemy-field',
      slot,
      value,
      items: craftingSlotItems(slot),
      note,
    });
  });
  const group = (key, title, fields) =>
    characterGroup('alchemy-' + key, title, `<div class="character-field-grid">${fields}</div>`);
  const bonuses = (key, title, items) =>
    group(
      key,
      title,
      items
        .map(({ id, name }) =>
          characterBonusField(
            'alchemy',
            key + '.' + id,
            translatedName(name, language),
            state[key][id],
            language,
          ),
        )
        .join(''),
    );
  const potions = craftingPotions
    .map(
      ({ itemId, kind }) =>
        `<div>${consumableSelect({ language, itemId, name: translatedItemName(itemId, language), value: state.brews[kind], field: `data-alchemy-field="brews.${kind}"` })}<p class="micro">${potionEffectNote(kind, state.brews[kind], language)}</p></div>`,
    )
    .join('');
  const extras =
    bonusPercentageField(t('公会经验', 'Guild XP'), 'data-alchemy-field="guildXp"', state.guildXp) +
    bonusPercentageField(
      t('世界增益经验', 'World buff XP'),
      'data-alchemy-field="weeklyXp"',
      state.weeklyXp,
    ) +
    `<label class="check"><input type="checkbox" data-alchemy-field="blessing" ${state.blessing ? 'checked' : ''}>${t('矿脉祝福', 'Vein Blessing')}</label>`;
  const equipment =
    characterGroup('alchemy-equipment', t('工具与装备', 'Tools and equipment'), gear) +
    group('potions', t('药水', 'Potions'), potions);
  const groups =
    bonuses('masteries', t('精通', 'Masteries'), masteries) +
    bonuses('house', t('家园', 'Home'), rooms) +
    bonuses('perks', t('特权', 'Perks'), perks) +
    group('other', t('其它', 'Other'), extras);
  return characterBuildPanel(language, {
    page: 'alchemy',
    importId: 'alchemy-import',
    statusId: 'alchemy-import-status',
    content:
      characterLoadout(skills, equipment, groups) +
      '<p role="status" class="save-note" id="alchemy-save"></p>',
  });
}
