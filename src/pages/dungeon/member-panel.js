import { gameIcon } from '../../components/game-icon.js';
import { bonusPercent, formatCardNumber } from '../../utils/number-format.js';

import * as game from '../../upstream.js';
import {
  characterFoodSelection,
  characterFoodThreshold,
  characterGearRow,
  characterOutfitBlock,
  characterGearRows,
  characterLoadout,
  characterSkills,
  escapeCharacterText as esc,
  consumableSelect,
} from '../../components/character-build.js';

import {
  dungeonDustNote,
  dungeonEarringNote,
  dungeonFedNote,
  dungeonFoodNote,
  dungeonSignatureNote,
  dungeonZonePotionNote,
} from './dungeon-config-effects.js';

import { characterBonusField, characterFieldWithNote } from '../../components/character-bonus-fields.js';
import { potionEffectNote } from '../../shared/character/potion-effects.js';

import {
  combatOutfitEffectsNote,
  configuredWorkEquipment,
  outfitEffectsNote,
  veinBlessingNote,
  workOutfitXpEffect,
} from '../../shared/work/work-config-effects.js';
import {
  makePlayer,
  equippedItemId,
  gearDetails,
  gearEnhancementLimit,
  gearForStyle,
  gearRelicLimit,
  skills,
  slots,
} from '../../shared/combat/model.js';
import {
  campBrews,
  campGearChoices,
  campRooms,
  campSkillTypes,
  campEquipment,
  dungeonBrews,
  dungeonFoodBuffs,
  dungeonFoodKeepFreeLimit,
  dungeonFoods,
  dungeonMasteries,
  dungeonPaths,
  dungeonRooms,
  dungeonSupplyPlayer,
  fighterPerks,
} from './dungeon-model.js';

export function memberPanel({
  select,
  text,
  state,
  activeMember,
  pathNames,
  named,
  language,
  itemName,
  empty,
  group,
  grid,
  getZone,
  name,
  levelField,
}) {
  function roleControls(member) {
    if (member.role !== 'camp')
      return select(
        'role',
        text('站位', 'Position'),
        [
          ['front', text('前排', 'Front')],
          ['back', text('后排', 'Back')],
        ],
        member.role,
      );
    const otherPath = state.members[activeMember === 3 ? 4 : 3].path;
    const options = dungeonPaths.map((path) => {
      const label = `${text(...pathNames[path])} (${campSkillTypes(path).map(named).join(' + ')})`;
      return `<option value="${path}" ${path === member.path ? 'selected' : ''} ${path === otherPath && path !== member.path ? 'disabled' : ''}>${esc(label)}</option>`;
    });
    return `<label class="potion"><span>${text('后勤路线', 'Camp path')}</span><select data-dungeon-field="path">${options.join('')}</select></label>`;
  }

  function gearNote(member, slot) {
    const value = member.build.gear[slot];
    if (!value.id) return '—';
    const encoded = equippedItemId(value);
    const camp = member.role === 'camp';
    const route = camp ? game.dungeonPaths[member.path] : null;
    const tool = camp && campSkillTypes(member.path).some((skill) => game.dungeonToolSlot(skill) === slot);
    const gear = tool ? game.tool(encoded) : gearDetails(slot, encoded);
    if (!gear) return '—';
    const speedLabel = slot === 'mount' ? text('移动速度', 'Movement speed') : text('工具速度', 'Tool speed');
    return (
      [
        Number.isFinite(gear.bonus) && `${speedLabel} ${bonusPercent(gear.bonus, language)}`,
        gear.accuracy && `${text('命中', 'Accuracy')} +${gear.accuracy}`,
        gear.strength && `${text('力量', 'Strength')} +${gear.strength}`,
        gear.defence && `${text('防御', 'Defence')} +${gear.defence}`,
        gear.luck && `${text('幸运', 'Luck')} ${bonusPercent(gear.luck, language)}`,
        gear.speed &&
          `${text('基础攻击间隔', 'Base attack interval')} ${formatCardNumber((gear.speed * game.tickMs) / 1000, language)} ${text('秒', 's')}`,
        tool &&
          slot === game.dungeonToolSlot(route.gather) &&
          `${text('幸运', 'Luck')} ${bonusPercent(game.toolLuck(encoded), language)}`,
        slot === 'earring' && dungeonEarringNote(encoded, camp, language),
        camp &&
          slot === 'shield' &&
          gear.offhand &&
          campSkillTypes(member.path).includes(gear.offhand.skill) &&
          `${named(gear.offhand.skill)}${text('速度', ' speed')} ${bonusPercent(gear.offhand.lift, language)}`,
      ]
        .filter(Boolean)
        .join(' · ') || '—'
    );
  }

  function gearRow(member, slot) {
    const camp = member.role === 'camp',
      value = member.build.gear[slot],
      { id } = value;
    const style = member.build.style ?? 'melee';
    const source = camp
      ? campGearChoices(slot)
      : gearForStyle(slot, style).sort((a, b) => a.levelReq - b.levelReq);
    const choices = source.map((gear) => [gear.itemId, itemName(gear.itemId)]);
    const noGear = slot === 'weapon' ? text('空手', 'Unarmed') : empty();
    if (slot !== 'weapon' || style === 'melee') choices.unshift([0, noGear]);
    return characterGearRow({
      language,
      attribute: 'data-dungeon-gear',
      slot,
      label: named(slot),
      value,
      choices,
      maxPlus: gearEnhancementLimit(id),
      canEnhance: game.canEnhance(id),
      relicLimit: camp ? 0 : gearRelicLimit(id),
      note: gearNote(member, slot),
    });
  }

  function foodGroup(member) {
    const camp = member.role === 'camp';
    const caps = text(
      ['仅普通', '最高罕见', '最高稀有', '最高史诗', '任意品质'],
      ['Normal only', 'Up to uncommon', 'Up to rare', 'Up to epic', 'Any rarity'],
    );
    const food = characterFoodSelection({
      language,
      attribute: 'data-dungeon-field',
      id: 'dungeon-food',
      label: camp ? text('装入', 'Packs') : text('食物', 'Food'),
      choices: [
        [0, camp ? empty() : text('从不进食', 'Never eats')],
        ...dungeonFoods.map(({ id }) => [id, itemName(id)]),
      ],
      value: member.food?.id ?? 0,
      tier: member.food?.tier ?? 0,
      noteId: 'dungeon-food-healing-note',
      note: dungeonFoodNote(member, language),
    });
    const fields =
      food +
      (camp
        ? ''
        : characterFoodThreshold(
            language,
            'data-dungeon-field="build.eatAt"',
            member.build.eatAt,
            !member.food,
            text('进食于', 'Eat at'),
          ) +
          `<div>${select(
            'foodMaxTier',
            text('可吃', 'May eat'),
            caps.map((label, tier) => [tier, label]).reverse(),
            member.foodMaxTier,
            !member.food,
          )}
   <p class="micro">${text('仅限制其他食物。', 'Other foods only.')}</p></div>`);
    const buffs = camp
      ? ''
      : dungeonFoodBuffs
          .map((key) => {
            const label = key === 'fed' ? text('饱食', 'Well fed') : text('扎根', 'Well rooted');
            const note =
              key === 'fed'
                ? dungeonFedNote(member, language)
                : text('受到伤害 −20%。', 'Damage taken −20%.');
            const noteId = `dungeon-food-${key}-note`;
            return `<div><label class="check"><span>${label}</span>
   <input type="checkbox" data-dungeon-field="build.${key}" aria-describedby="${noteId}" ${member.build[key] ? 'checked' : ''}></label>
   <p class="micro" id="${noteId}">${note}</p></div>`;
          })
          .join('');
    const keepFree = `<div><label class="number-field"><span>${text('预留空格', 'Keep free')}</span>
  <input type="number" min="0" max="${dungeonFoodKeepFreeLimit(member)}" step="1" value="${member.foodKeepFree}" data-dungeon-field="foodKeepFree"></label>
  <p class="micro">${text('装食物时保留。', 'Reserved when packing food.')}</p></div>`;
    return group('food', text('食物', 'Food'), grid(fields + buffs + keepFree));
  }

  function potionsGroup(member) {
    const camp = member.role === 'camp';
    const inactive = text('未启用', 'Inactive');
    const brews = (camp ? campBrews : dungeonBrews)
      .map(({ kind, itemId }) => {
        const tier = member.build.brews[kind];
        return `<div>${consumableSelect({ language, name: itemName(itemId), itemId, value: tier, field: `data-dungeon-field="build.brews.${kind}"` })}
  <p class="micro">${esc(potionEffectNote(kind, tier, language))}</p></div>`;
      })
      .join('');
    return group(
      'potions',
      text('药剂', 'Potions'),
      grid(
        brews +
          (camp
            ? characterFieldWithNote(
                select(
                  'build.blessing',
                  text('矿脉祝福', 'Vein Blessing'),
                  [
                    [0, inactive],
                    [1, text('启用', 'Enabled')],
                  ],
                  Number(member.build.blessing),
                ),
                veinBlessingNote(language, { xp: false, rarity: true }),
              )
            : ''),
        'character-potions',
      ),
    );
  }

  function suppliesGroup(member) {
    const inactive = text('未启用', 'Inactive'),
      enabled = text('启用', 'Enabled');
    const dust = characterFieldWithNote(
      consumableSelect({
        language,
        field: 'data-dungeon-field="dust"',
        name: text('粉尘', 'Dust'),
        value: member.dust ?? '',
        itemId: game.dungeonDust[member.dust] ?? game.dungeonDust.sunder,
        choices: [
          ['', inactive, text('粉尘', 'Dust'), game.dungeonDust.sunder],
          ...Object.entries(game.dungeonDust).map(([key, id]) => [key, enabled, itemName(id), id]),
        ],
      }),
      dungeonDustNote(member.dust, language),
    );
    const label = text('地牢补给', 'Dungeon supplies');
    if (member.role === 'camp') return group('supplies', label, grid(dust));
    const zone = getZone(),
      tier = member.supply[zone.id];
    const player = dungeonSupplyPlayer(member);
    const item = game.dungeonSupplyItem(player, zone.id);
    return group(
      'supplies',
      label,
      grid(
        characterFieldWithNote(
          consumableSelect({
            language,
            field: `data-dungeon-field="supply.${zone.id}"`,
            name: item ? itemName(item) : text('招牌技补给', 'Signature supply'),
            itemId: item,
            value: item ? tier : -1,
            disabled: !item,
          }),
          dungeonSignatureNote(game.dungeonSignature(player), item ? tier : -1, language),
        ) +
          dust +
          game.dungeonZones
            .map(({ id, potion }) =>
              characterFieldWithNote(
                consumableSelect({
                  language,
                  field: `data-dungeon-field="zonePotion.${id}"`,
                  name: itemName(potion),
                  itemId: potion,
                  value: Number(member.zonePotion[id]),
                  choices: [
                    [0, inactive],
                    [1, enabled],
                  ],
                }),
                dungeonZonePotionNote(id, language),
              ),
            )
            .join(''),
      ),
    );
  }

  function bonusGroup(id, label, entries, values) {
    const fields = entries
      .map((entry) => {
        const path = `${id}.${entry.id}`;
        return characterBonusField('dungeon', path, name(entry.name), values[entry.id], language, {
          inputPath: `build.${path}`,
        });
      })
      .join('');
    return group(id, label, grid(fields));
  }

  function memberOutfitNote(member) {
    if (member.role !== 'camp')
      return combatOutfitEffectsNote(makePlayer(member.build).player.equipment, language);
    const equipment = configuredWorkEquipment(member.build.gear);
    return outfitEffectsNote(
      campSkillTypes(member.path).map((skill) =>
        workOutfitXpEffect(equipment, skill, named(skill), language),
      ),
      language,
    );
  }

  function memberFields(member) {
    const camp = member.role === 'camp',
      build = member.build;
    const skillList = camp ? campSkillTypes(member.path) : skills;
    const levels = characterSkills(
      text('技能与等级', 'Skills and levels'),
      skillList.map((skill) => ({
        button: `<button type="button" ${camp || !['melee', 'ranged', 'magic'].includes(skill) ? 'disabled' : `data-dungeon-style="${skill}" aria-pressed="${build.style === skill}" class="${build.style === skill ? 'selected' : ''}"`}>${gameIcon(skill)}${esc(named(skill))}</button>`,
        field: levelField(skill, build.levels[skill]),
      })),
      { work: camp },
    );
    const renderGear = (slot) => gearRow(member, slot);
    const tools = camp
      ? group(
          'tools',
          text('工具', 'Tools'),
          characterGearRows(skillList.map(game.dungeonToolSlot), renderGear),
        )
      : '';
    const equipment = group(
      'equipment',
      text('装备', 'Equipment'),
      `${characterGearRows(camp ? campEquipment : slots, renderGear)}
   ${characterOutfitBlock(memberOutfitNote(member))}`,
    );
    const masteries = camp
      ? game.masteries.filter(({ id }) => Object.hasOwn(build.masteries, id))
      : dungeonMasteries;
    const perks = camp ? game.perks.filter(({ id }) => Object.hasOwn(build.perks, id)) : fighterPerks;
    const perkFields = perks
      .map((perk) => {
        const id = perk.id,
          path = camp ? `build.perks.${id}` : id === 'meals' ? 'build.meals' : `build.manual.perks.${id}`;
        const value = camp ? build.perks[id] : id === 'meals' ? build.meals : build.manual.perks[id];
        return characterBonusField('dungeon', `perks.${id}`, name(perk.name), value, language, {
          inputPath: path,
        });
      })
      .join('');
    const groups =
      foodGroup(member) +
      potionsGroup(member) +
      suppliesGroup(member) +
      bonusGroup('masteries', text('精通', 'Masteries'), masteries, build.masteries) +
      bonusGroup('house', text('家园', 'Home'), camp ? campRooms(member.path) : dungeonRooms, build.house) +
      group('perks', text('特权', 'Perks'), grid(perkFields));
    return roleControls(member) + characterLoadout(levels, tools + equipment, groups);
  }

  return { memberFields, dungeonSupplyPlayer, gearNote, memberOutfitNote };
}
