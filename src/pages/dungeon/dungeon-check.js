import * as game from '../../upstream.js';
import {
  allCampRooms,
  campBrews,
  campMasteryIds,
  campRooms,
  dungeonBrews,
  dungeonFoods,
  dungeonMasteries,
  dungeonRooms,
  dungeonSupplyPlayer,
} from './dungeon-model.js';

export function checkFields(role, { text, name, itemName, rarityOptions }) {
  const camp = role === 'camp';
  const food = text('食物', 'Food'),
    supplies = text('地牢补给', 'Dungeon supplies');
  const tiers = rarityOptions();
  const fields = [];
  function add(group, path, label, options, minimum = false) {
    fields.push({
      group,
      path,
      label,
      ...(typeof options === 'number' ? { max: options } : { choices: options }),
      minimum,
      key: role + '.' + path,
    });
  }
  add(
    food,
    'food.id',
    camp ? text('装入', 'Packs') : food,
    dungeonFoods.map(({ id }) => [id, itemName(id)]),
  );
  add(food, 'food.tier', text('食物稀有度', 'Food rarity'), tiers, true);
  for (const { kind, itemId } of camp ? campBrews : dungeonBrews)
    add(text('药剂', 'Potions'), 'build.brews.' + kind, itemName(itemId), tiers, true);
  if (!camp) {
    fields.push({
      group: supplies,
      key: role + '.supply',
      label: text('招牌技补给', 'Signature supply'),
      choices: tiers,
      minimum: true,
      resolve(member, zone) {
        const item = game.dungeonSupplyItem(dungeonSupplyPlayer(member), zone);
        return item ? { path: 'supply.' + zone, source: 'build.gear.weapon.id' } : null;
      },
    });
  }
  add(
    supplies,
    'dust',
    text('粉尘', 'Dust'),
    Object.entries(game.dungeonDust).map(([key, id]) => [key, itemName(id)]),
  );
  if (!camp) {
    for (const { id, potion } of game.dungeonZones)
      add(supplies, 'zonePotion.' + id, itemName(potion), [[true, text('启用', 'Enabled')]]);
  }
  for (const entry of camp ? game.masteries.filter((m) => campMasteryIds.includes(m.id)) : dungeonMasteries)
    add(
      text('精通', 'Masteries'),
      'build.masteries.' + entry.id,
      name(entry.name),
      game.masteryRankLimit,
      true,
    );
  const home = text('家园', 'Home');
  const rooms = camp
    ? game.rooms.filter((r) => allCampRooms.includes(r.id) && r.bonus.kind !== 'rareChance')
    : dungeonRooms;
  fields.push({
    group: home,
    key: role + '.build.house.linked',
    label: camp ? text('路线建筑', 'Path building') : text('战斗建筑', 'Combat building'),
    max: game.houseLevelLimit,
    minimum: true,
    legacyKeys: rooms.map((r) => role + '.build.house.' + r.id),
    resolve(member) {
      const room = camp
        ? campRooms(member.path).find((r) => r.bonus.kind !== 'rareChance')
        : rooms.find((r) => r.bonus.skill === (member.build.style ?? 'melee'));
      return {
        path: 'build.house.' + room.id,
        source: camp ? 'path' : 'build.gear.weapon.id',
      };
    },
  });
  if (camp) {
    const shared = game.rooms.find((r) => allCampRooms.includes(r.id) && r.bonus.kind === 'rareChance');
    add(home, 'build.house.' + shared.id, name(shared.name), game.houseLevelLimit, true);
  }
  return fields;
}

export function checkParty({ members, zone }, fields, rules) {
  const issues = [];
  let checked = 0;
  members.forEach((member, index) => {
    for (const field of fields[member.role]) {
      const { key, choices, minimum } = field;
      const required = rules[key];
      if (required === undefined) continue;
      const resolved = field.resolve ? field.resolve(member, zone) : field;
      if (!resolved) continue;
      const { path, source } = resolved;
      checked++;
      const current = path.split('.').reduce((value, k) => value?.[k], member);
      const pending =
        member.missing?.includes(path === 'food.tier' ? 'food.id' : path) || member.missing?.includes(source);
      if (!pending && (minimum ? current >= required : current === required)) continue;
      const display = (value) =>
        field.max ? String(value) : (choices.find(([id]) => id === value)?.[1] ?? (value === 0 ? '0' : null));
      issues.push({
        index,
        label: field.label,
        current: display(current),
        pending,
        required: (minimum ? '≥ ' : '') + display(required),
      });
    }
  });
  return { checked, issues };
}
