import * as game from '../upstream.js';
import { characterGearRow, workGearLabel } from './character-build.js';
import { translatedName } from '../core/i18n.js';
import { bonusPercent } from '../utils/number-format.js';
import { workEnhancementLimit } from '../shared/work/gathering-model.js';
import {
  workEarringNote,
  configuredWorkEquipment,
  packmasterEffectsNote,
  workOutfitNote,
} from '../shared/work/work-config-effects.js';

export function workEquipmentNote(slot, state, language) {
  const equipment = configuredWorkEquipment(state.gear);
  if (slot === 'body' && state.gear.body.id === game.packmasterCoatId)
    return packmasterEffectsNote(equipment, language);
  if (slot === 'earring') return workEarringNote(equipment, language);
  if (slot === 'shield') {
    const label = language === 'zh' ? '当前技能速度' : 'Current skill speed';
    return label + ' ' + bonusPercent(game.skillOffhandBonus(equipment, state.skill), language);
  }
  return workOutfitNote(equipment, state.skill, language, slot);
}

export function workGearRow({ language, attribute, slot, value, items, note }) {
  const { id } = value;
  const none = language === 'zh' ? '无' : 'None';
  const name = (itemId) => translatedName(game.item(itemId).name, language);
  return characterGearRow({
    language,
    attribute,
    slot,
    label: workGearLabel(slot, language),
    value,
    choices: [[0, none], ...items.map((x) => [x.itemId, name(x.itemId)])],
    selectionTitle: id ? name(id) : none,
    maxPlus: workEnhancementLimit(id),
    canEnhance: game.canEnhance(id),
    hasRarity: game.itemSupportsRarity(id),
    note,
  });
}
