import * as game from '../../upstream.js';
import {
  defaults,
  foods,
  makePlayer,
  normalize,
  equippedItemId,
  gearDetails,
  skills,
  slots,
} from '../../shared/combat/model.js';
import { validateSimulationSeed } from '../../utils/simulation-seed.js';
import { normalizeWorkGear, slotItems, workEquipmentSlots } from '../../shared/work/gathering-model.js';
import { manualWindows, normalizeWorldRarity } from '../../shared/combat/manual-settings.js';

export const dungeonStorageKey = 'dvi-dungeon-v1';
const dungeonDefaultRuns = 100;
export const dungeonMaxRuns = 10000;
export const dungeonWorkerUrl = new URL('../../dungeon-observed-worker.js', import.meta.url);
export const dungeonFoods = foods;
export const dungeonFoodBuffs = ['fed', 'rooted'];
export const dungeonBrews = game.potions.filter(({ kind }) => game.dungeonBrewKinds.includes(kind));
export const campBrews = game.potions.filter(({ kind }) => kind === 'hunter');
export const dungeonMasteries = game.masteries.filter(({ id }) =>
  ['hp', 'maxhit', 'accuracy', 'move'].includes(id),
);
export const dungeonRooms = game.rooms.filter(({ bonus }) => bonus.kind === 'dmg');
export const fighterPerks = game.perks.filter(({ id }) => ['pockets', 'meals'].includes(id));
export const dungeonPaths = game.enabledDungeonPaths;
export const campSkills = [...new Set(dungeonPaths.flatMap((path) => campSkillTypes(path)))];
export const campEquipment = ['amulet', 'earring', ...workEquipmentSlots];
export const allCampSlots = [...new Set(campSkills.map(game.dungeonToolSlot)), ...campEquipment];
export const campMasteryIds = ['craft', 'rare'];
const campPerkIds = ['quick', 'pockets'];
const reserve = 10000;
export const allCampRooms = [
  ...new Set(dungeonPaths.flatMap((path) => campRooms(path).map((room) => room.id))),
];
const fieldPaths = (prefix, keys, suffix = '') => keys.map((key) => `${prefix}.${key}${suffix}`);
const campImportFields = new Set([
  'path',
  'food.id',
  'foodKeepFree',
  'dust',
  'build.blessing',
  ...fieldPaths(
    'build.brews',
    campBrews.map(({ kind }) => kind),
  ),
  ...fieldPaths('build.levels', campSkills),
  ...fieldPaths('build.gear', allCampSlots, '.id'),
  ...fieldPaths('build.masteries', campMasteryIds),
  ...fieldPaths('build.house', allCampRooms),
  ...fieldPaths('build.perks', campPerkIds),
]);
const fighterImportFields = new Set([
  'role',
  'food.id',
  'foodKeepFree',
  'foodMaxTier',
  'build.eatAt',
  'dust',
  'build.meals',
  'build.manual.perks.pockets',
  ...fieldPaths('build', dungeonFoodBuffs),
  ...fieldPaths('build.levels', skills),
  ...fieldPaths('build.gear', slots, '.id'),
  ...fieldPaths(
    'build.masteries',
    dungeonMasteries.map(({ id }) => id),
  ),
  ...fieldPaths(
    'build.house',
    dungeonRooms.map(({ id }) => id),
  ),
  ...fieldPaths(
    'build.brews',
    dungeonBrews.map(({ kind }) => kind),
  ),
  ...fieldPaths(
    'supply',
    game.dungeonZones.map(({ id }) => id),
  ),
  ...fieldPaths(
    'zonePotion',
    game.dungeonZones.map(({ id }) => id),
  ),
]);

function bounded(value, min, max, fallback = min) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
}

export function campSkillTypes(path) {
  const { gather, make } = game.dungeonPaths[path];
  return [...new Set([gather, make])];
}

export function campSlots(path) {
  return [...campSkillTypes(path).map(game.dungeonToolSlot), ...campEquipment];
}

export function campGearChoices(slot) {
  if (slot !== 'earring') return slotItems(slot);
  const { warden, quartermaster, thrifty, steady } = game.earringIds;
  const ids = [warden, quartermaster, thrifty, steady];
  return game.equipment.filter((item) => ids.includes(item.itemId));
}

export function campRooms(path) {
  const { make } = game.dungeonPaths[path];
  return game.rooms.filter(
    ({ bonus }) =>
      bonus.kind === 'rareChance' ||
      (bonus.kind === 'craftSpeed' && bonus.skill === make) ||
      (make === 'alchemy' && bonus.kind === 'alchemyYield'),
  );
}

function campBuild(raw = {}) {
  return {
    levels: Object.fromEntries(
      campSkills.map((skill) => [skill, bounded(raw.levels?.[skill], 1, game.maxLevel)]),
    ),
    gear: Object.fromEntries(
      allCampSlots.map((slot) => [slot, normalizeWorkGear(slot, raw.gear?.[slot], campGearChoices(slot))]),
    ),
    masteries: Object.fromEntries(
      campMasteryIds.map((id) => [id, bounded(raw.masteries?.[id], 0, game.masteryRankLimit)]),
    ),
    house: Object.fromEntries(
      allCampRooms.map((id) => [id, bounded(raw.house?.[id], 0, game.houseLevelLimit)]),
    ),
    perks: Object.fromEntries(
      game.perks
        .filter(({ id }) => campPerkIds.includes(id))
        .map(({ id, ranks }) => [id, bounded(raw.perks?.[id], 0, ranks)]),
    ),
    brews: Object.fromEntries(campBrews.map(({ kind }) => [kind, bounded(raw.brews?.[kind], -1, 4, -1)])),
    blessing: typeof raw.blessing === 'boolean' ? raw.blessing : true,
  };
}

function foodChoice(raw, fallback) {
  if (raw === null) return null;
  const id = raw?.id;
  return dungeonFoods.some((food) => food.id === id)
    ? { id, tier: game.itemSupportsRarity(id) ? bounded(raw.tier, 0, 4) : 0 }
    : fallback;
}

export function resetDungeonMember(role, path = null) {
  return role === 'camp'
    ? { role, path, build: campBuild(), food: null, dust: null }
    : {
        role,
        build: normalize({ ...defaults(), fed: true, rooted: true }),
        food: defaults().food,
        supply: {},
        dust: null,
        zonePotion: {},
      };
}

export function dungeonFoodKeepFreeLimit({ role, build }) {
  const {
    gear: { body },
  } = build;
  const perks = role === 'camp' ? build.perks : build.manual.perks;
  return game.packCapacity({ perks, equipment: { body: body.id ? equippedItemId(body) : null } }) - 1;
}

export function normalizeDungeon(raw) {
  const zone = game.dungeonZones.find(({ id }) => id === raw?.zone) ?? game.dungeonZones[0];
  const runs =
    Number.isInteger(raw?.runs) && raw.runs >= 1 && raw.runs <= dungeonMaxRuns
      ? raw.runs
      : dungeonDefaultRuns;
  const members = ['front', 'back', 'back', 'camp', 'camp'].map((role, index) => {
    const member = raw?.members?.[index];
    const name = typeof member?.name === 'string' ? member.name.trim() || undefined : undefined;
    const allowed = role === 'camp' ? campImportFields : fighterImportFields;
    const missing = Array.isArray(member?.missing)
      ? [...new Set(member.missing.filter((field) => allowed.has(field)))]
      : [];
    const review = missing.length ? { missing } : {};
    const build = role === 'camp' ? campBuild(member?.build ?? {}) : normalize(member?.build);
    const foodKeepFree = bounded(member?.foodKeepFree, 0, dungeonFoodKeepFreeLimit({ role, build }));
    const dust = Object.hasOwn(game.dungeonDust, member?.dust) ? member.dust : null;
    if (role === 'camp') {
      const path = dungeonPaths.includes(member?.path) ? member.path : dungeonPaths[index - 3];
      return { role, name, path, build, food: foodChoice(member?.food, null), foodKeepFree, dust, ...review };
    }
    if (['front', 'back'].includes(member?.role)) role = member.role;
    const fallback = resetDungeonMember(role);
    for (const key of dungeonFoodBuffs) {
      build[key] = typeof member?.build?.[key] === 'boolean' ? member.build[key] : fallback.build[key];
    }
    return {
      role,
      name,
      build,
      food: foodChoice(member?.food, fallback.food),
      foodKeepFree,
      foodMaxTier: bounded(member?.foodMaxTier, 0, 4, 4),
      supply: Object.fromEntries(
        game.dungeonZones.map(({ id }) => [id, bounded(member?.supply?.[id], -1, 4, -1)]),
      ),
      dust,
      zonePotion: Object.fromEntries(
        game.dungeonZones.map(({ id }) => [id, member?.zonePotion?.[id] === true]),
      ),
      ...review,
    };
  });
  return {
    zone: zone.id,
    runs,
    keyTier: bounded(raw?.keyTier, 0, 4),
    worldRarity: normalizeWorldRarity(raw?.worldRarity),
    members,
  };
}

export function validDungeonLineup({ members }) {
  return members[3].path !== members[4].path;
}

export function dungeonEquipmentIssues({ members }) {
  return members.flatMap(({ role, path, build }, index) => {
    const camp = role === 'camp',
      activeSkills = camp ? campSkillTypes(path) : skills;
    const twoHanded = !camp && game.gear(build.gear.weapon.id)?.twoHanded;
    return (camp ? campSlots(path) : slots).flatMap((slot) => {
      const { id } = build.gear[slot];
      if (!id || (slot === 'shield' && twoHanded)) return [];
      const gear = gearDetails(slot, id);
      return gear && activeSkills.includes(gear.needs) && build.levels[gear.needs] < gear.levelReq
        ? [{ index, id, skill: gear.needs, level: gear.levelReq }]
        : [];
    });
  });
}

function equipCamp(player, member) {
  const { path, build } = member;
  for (const skill of campSkillTypes(path)) player.skills[skill] = game.levelXp(build.levels[skill]);
  for (const slot of campSlots(path)) {
    const gear = build.gear[slot];
    if (gear.id) player.equipment[slot] = equippedItemId(gear);
  }
  for (const { id } of campRooms(path)) {
    if (build.house[id] > 0) {
      player.house[id] = build.house[id];
      player.houseFurniture[id] = { cell: 0, slot: 0 };
    }
  }
  Object.assign(player.perks, build.perks);
  player.masteries = { ...build.masteries };
  player.depths.campPath = path;
  for (const { kind } of campBrews) {
    const tier = build.brews[kind];
    if (tier >= 0) {
      player.brews[kind] = Number.MAX_SAFE_INTEGER;
      player.brewTier[kind] = tier;
    }
  }
  if (build.blessing) player.brews.blessing = Number.MAX_SAFE_INTEGER;
}

function equipFighter(player, member) {
  // Reuse the combat build's equipment and level checks. The dungeon door
  // applies its own consumables and fight state.
  const { player: build } = makePlayer(member.build);
  for (const key of ['equipment', 'masteries', 'house', 'houseFurniture']) player[key] = { ...build[key] };
  Object.assign(player.skills, build.skills);
  player.perks.meals = member.build.meals;
  player.perks.pockets = member.build.manual.perks.pockets;
  for (const buff of dungeonFoodBuffs) if (member.build[buff]) player.brews[buff] = Number.MAX_SAFE_INTEGER;
  for (const { kind, itemId } of dungeonBrews) {
    const tier = member.build.brews[kind];
    if (tier < 0) continue;
    const id = game.withRarity(itemId, tier);
    player.bank[id] = reserve;
    // The game enables common and uncommon at the door by default.
    if (tier > 1) player.doorChanged.push(id);
  }
  for (const { id, potion } of game.dungeonZones) if (member.zonePotion[id]) player.bank[potion] = reserve;
}

export function createDungeonJob(raw, { job = 1, tick = game.predictionStartTick, seed = 0 } = {}) {
  const state = normalizeDungeon(raw);
  if (!validDungeonLineup(state)) throw Error('duplicateCampPath');
  if (dungeonEquipmentIssues(state).length) throw Error('dungeonEquipmentLevel');
  const zone = game.dungeonZones.find(({ id }) => id === state.zone);
  const door = game.world.sites.find((site) => site.look === 'depths-door');
  if (!door) throw Error('missingDungeonDoor');
  const members = state.members.map((member, index) => {
    const p = game.createPlayer(index + 1, '', door.x, door.y + 2, 0);
    const { role, food } = member,
      camp = role === 'camp';
    p.depths.role = role;
    p.coins = zone.fee;
    if (camp) equipCamp(p, member);
    else equipFighter(p, member);
    game.applyDungeonPicks(
      p,
      {
        gearSet: null,
        path: camp ? member.path : null,
        food: food ? game.withRarity(food.id, food.tier) : null,
        eatAt: camp ? 0 : member.build.eatAt / 100,
        supply: camp || member.supply[zone.id] < 0 ? null : member.supply[zone.id],
        dust: member.dust,
      },
      null,
      zone.id,
    );
    p.foodKeepFree = member.foodKeepFree;
    if (!camp) p.depths.food.foodMaxTier = member.foodMaxTier;
    return { role, p };
  });
  const windows = manualWindows(tick, Number.MAX_SAFE_INTEGER, 0, true, undefined, state.worldRarity);
  return {
    job,
    members,
    level: zone.first,
    tick,
    seed: validateSimulationSeed(seed),
    camp: true,
    runs: state.runs,
    windows,
  };
}

export function dungeonSupplyPlayer(member) {
  const weapon = member.build.gear.weapon;
  return { depths: { gearSet: null }, equipment: { weapon: weapon.id ? equippedItemId(weapon) : null } };
}
