import * as game from '../../upstream.js';
import { foodThresholdPercent, skills, slots } from '../../shared/combat/model.js';
import {
  allCampRooms,
  allCampSlots,
  campBrews,
  campMasteryIds,
  campSkills,
  campSkillTypes,
  campSlots,
  dungeonBrews,
  dungeonFoodBuffs,
  dungeonFoods,
  dungeonMasteries,
  dungeonPaths,
  dungeonRooms,
  normalizeDungeon,
} from './dungeon-model.js';

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const natural = (value) => Number.isSafeInteger(value) && value >= 0;
const memberId = (value) => natural(value) && value > 0;
const hasName = (value) => typeof value === 'string' && value.trim().length > 0;
const slotsFor = (member) => (member.role === 'camp' ? campSlots(member.path) : slots);
const requireData = (condition) => {
  if (!condition) throw Error('invalidDungeonParty');
};
const flippedAtDoor = (player, id) => player.doorChanged.includes(id);

function doorBrewTier(player, itemId) {
  if (!player || !Array.isArray(player.doorChanged) || !record(player.bank)) return undefined;
  return [4, 3, 2, 1, 0].find((tier) => {
    const id = game.withRarity(itemId, tier);
    return player.bank[id] > 0 && tier <= 1 !== flippedAtDoor(player, id);
  });
}

function decodeItem(value) {
  if (!natural(value) || value === 0) return null;
  return {
    id: game.baseItemId(value),
    tier: game.itemTier(value),
    plus: game.itemEnhancement(value),
    relics: game.itemRelics(value),
  };
}

function unreadField(missing, path) {
  requireData(missing !== undefined);
  missing.push(path);
}

function decodeGear(source, member, missing) {
  return Object.fromEntries(
    slotsFor(member).flatMap((slot) => {
      const path = `build.gear.${slot}.id`;
      if (!record(source)) {
        unreadField(missing, path);
        return [];
      }
      const value = source[slot];
      if (value === undefined || value === null || value === 0) return [];
      const gear = decodeItem(value);
      const item = gear && (game.gear(value) ?? game.tool(value));
      if (item?.slot !== slot) {
        unreadField(missing, path);
        return [];
      }
      return [[slot, gear]];
    }),
  );
}

function ownEquipment(player, member) {
  const { depths } = player;
  if (!record(depths) || !record(player.equipment)) return undefined;
  let set = depths.gearSet;
  if (member.role === 'camp') {
    const { gather, make } = game.dungeonPaths[member.path];
    set = [depths.skillerSet, player.skillSets?.[make], player.skillSets?.[gather]].find(
      (index) => natural(index) && record(player.gearSets?.[index]?.items),
    );
  }
  if (set !== null && set !== undefined) {
    const items = player.gearSets?.[set]?.items;
    return record(items) ? { ...player.equipment, ...items } : undefined;
  }
  return player.equipment;
}

function activeSnapshotBrew(player, kind) {
  const { brews, lastTick } = player;
  if (!record(brews) || !Number.isFinite(lastTick)) return undefined;
  const end = Object.hasOwn(brews, kind) ? brews[kind] : 0;
  return natural(end) ? end > lastTick : undefined;
}

function ownBuild(player, member, missing) {
  const camp = member.role === 'camp';
  const keys = camp ? campSkillTypes(member.path) : skills;
  const levels = Object.fromEntries(
    keys.flatMap((key) => {
      const xp = player.skills?.[key];
      if (!Number.isFinite(xp) || xp < 0) {
        unreadField(missing, `build.levels.${key}`);
        return [];
      }
      return [[key, game.level(xp)]];
    }),
  );
  if (camp)
    for (const key of campSkills) {
      const xp = player.skills?.[key];
      if (!Object.hasOwn(levels, key) && Number.isFinite(xp) && xp >= 0) levels[key] = game.level(xp);
    }
  const masteries = game.dungeonActiveMasteries(
    {
      ...player,
      masteries: player.masteries ?? {},
      masteryDepths: player.masteryDepths ?? {},
      masteryAway: player.masteryAway ?? {},
      masteryDepthsMore: player.masteryDepthsMore ?? {},
      masteryPage: player.masteryPage ?? 1,
    },
    member.role,
  );
  const house = Object.fromEntries(
    Object.entries(player.house ?? {}).filter(([id]) => record(player.houseFurniture?.[id])),
  );
  const brews = Object.fromEntries(
    (camp ? campBrews : dungeonBrews).flatMap(({ kind, itemId }) => {
      const active = Number.isFinite(player.lastTick) && player.brews?.[kind] > player.lastTick;
      const activeTier = active ? game.activeBrewTier(player, kind) : -1;
      const doorTier = camp ? undefined : doorBrewTier(player, itemId);
      const tier = Math.max(activeTier, doorTier ?? -1);
      return tier >= 0 ? [[kind, tier]] : [];
    }),
  );
  const buffs = Object.fromEntries(
    (camp ? ['blessing'] : dungeonFoodBuffs).map((kind) => [kind, activeSnapshotBrew(player, kind)]),
  );
  return {
    levels,
    gear: decodeGear(ownEquipment(player, member), member, missing),
    masteries,
    house,
    brews,
    ...buffs,
    perks: player.perks ?? {},
  };
}

const validLevel = (level) => natural(level) && level > 0 && level <= game.maxLevel;

function cardCampLevels(path, stats, partial) {
  const { gather, make } = game.dungeonPaths[path];
  const entries = [
    [gather, stats?.gather],
    [make, stats?.make],
  ];
  if (!partial && !entries.every(([, level]) => validLevel(level))) return null;
  return Object.fromEntries(entries.filter(([, level]) => validLevel(level)));
}

function cardBuild({ card = {}, paths } = {}, member, picks, missing, hidden) {
  let levels;
  if (member.role === 'camp') {
    const camp =
      member.pathMissing || (card.path && card.path !== member.path)
        ? paths?.[member.path]
        : (card.camp ?? paths?.[member.path]);
    const chosen = cardCampLevels(member.path, camp, missing !== undefined);
    requireData(chosen !== null);
    levels = {};
    for (const path of dungeonPaths) {
      const stats = path === card.path ? (card.camp ?? paths?.[path]) : paths?.[path];
      Object.assign(levels, cardCampLevels(path, stats, missing !== undefined));
    }
    Object.assign(levels, chosen);
  } else {
    levels = Object.fromEntries(
      skills.flatMap((skill, index) => {
        const level = card.levels?.[index];
        if (!validLevel(level)) {
          unreadField(missing, `build.levels.${skill}`);
          return [];
        }
        return [[skill, level]];
      }),
    );
  }
  const gear = decodeGear(hidden ? undefined : (picks.set ?? card.gear), member, missing);
  const { masteries, house, meals, pockets, quick } = card.lifts ?? {};
  const brews = Object.fromEntries(
    (Array.isArray(card.brews) ? card.brews : []).flatMap((brew) => {
      const potion = (member.role === 'camp' ? campBrews : dungeonBrews).find(
        ({ kind }) => kind === brew?.kind,
      );
      const item = decodeItem(brew?.item);
      return potion &&
        item?.id === potion.itemId &&
        item.tier <= 4 &&
        (brew.left === undefined || brew.left > 0)
        ? [[potion.kind, item.tier]]
        : [];
    }),
  );
  const flags = Array.isArray(card.brews) ? card.brews.filter((brew) => natural(brew?.left)) : [];
  const buffs = Object.fromEntries(
    (member.role === 'camp' ? ['blessing'] : dungeonFoodBuffs).flatMap((kind) => {
      const matching = flags.filter((brew) => brew.kind === kind);
      return matching.length ? [[kind, matching.some(({ left }) => left > 0)]] : [];
    }),
  );
  return { levels, gear, masteries, house, perks: { meals, pockets, quick }, brews, ...buffs };
}

function foodFromPick(value) {
  if (value === null) return null;
  const food = decodeItem(value);
  return food && dungeonFoods.some(({ id }) => id === food.id) && food.tier <= 4
    ? { id: food.id, tier: food.tier }
    : undefined;
}

function supplyFromPick(value, zone) {
  const item = decodeItem(value),
    definition = item && game.dungeonSupplyDefinition(item.id);
  return definition && item.tier <= 4 && (!zone || definition.zone === zone)
    ? [definition.zone, item.tier]
    : null;
}

function missingBuildFields(member, build, own, card) {
  const missing = [];
  const camp = member.role === 'camp';
  // Shared gear encodes equipped slots only. Another camp route can use a different tool.
  if (camp) {
    const sharedSlots = campSlots(member.path);
    for (const slot of allCampSlots) if (!sharedSlots.includes(slot)) missing.push(`build.gear.${slot}.id`);
    for (const skill of campSkills)
      if (!Object.hasOwn(build.levels, skill)) missing.push(`build.levels.${skill}`);
  }
  const masteryIds = camp ? campMasteryIds : dungeonMasteries.map(({ id }) => id);
  const hasMasteries = own
    ? record(own.masteries) || record(own.masteryHeld)
    : record(card?.lifts?.masteries);
  for (const id of masteryIds) {
    const known = Object.hasOwn(build.masteries ?? {}, id) ? natural(build.masteries[id]) : hasMasteries;
    if (!known) missing.push(`build.masteries.${id}`);
  }
  const roomIds = camp ? allCampRooms : dungeonRooms.map(({ id }) => id);
  for (const id of roomIds) {
    const unplaced = own && record(own.houseFurniture) && !Object.hasOwn(own.houseFurniture, id);
    if (!unplaced && !natural(build.house?.[id])) missing.push(`build.house.${id}`);
  }
  const perks = camp
    ? { quick: 'build.perks.quick', pockets: 'build.perks.pockets' }
    : { meals: 'build.meals', pockets: 'build.manual.perks.pockets' };
  for (const [id, path] of Object.entries(perks)) if (!natural(build.perks[id])) missing.push(path);
  for (const { kind, itemId } of camp ? campBrews : dungeonBrews) {
    // Shared cards can omit camp buffs, while the personal snapshot records active buffs.
    const ownedDoorTier = camp ? undefined : doorBrewTier(own, itemId);
    const ownedDoorStock = ownedDoorTier !== undefined && ownedDoorTier === build.brews[kind];
    const known = own
      ? ownedDoorStock ||
        (record(own.brews) &&
          Number.isFinite(own.lastTick) &&
          (!Object.hasOwn(own.brews, kind) || natural(own.brews[kind])) &&
          (!Object.hasOwn(build.brews, kind) ||
            natural(own.brewTier?.[kind]) ||
            (Array.isArray(own.brewBuckets?.[kind]) && own.brewBuckets[kind].length > 0)))
      : Array.isArray(card?.brews) &&
        (Object.hasOwn(build.brews, kind) ||
          (camp
            ? card.brews.some((brew) => brew?.kind === kind && brew.left === 0)
            : !card.brews.some((brew) => brew?.kind === kind && !(brew.left <= 0))));
    if (!known) missing.push(`build.brews.${kind}`);
  }
  for (const kind of camp ? ['blessing'] : dungeonFoodBuffs)
    if (build[kind] === undefined) missing.push(`build.${kind}`);
  return missing;
}

function memberConfig(member, build, picks, sourceZone, { own, card, unread = [] }) {
  const camp = member.role === 'camp';
  const threshold = foodThresholdPercent(picks.eatAt);
  const food = !camp && threshold === 0 ? null : foodFromPick(picks.food);
  const supplies = Object.fromEntries(
    (Array.isArray(own?.depths?.supplies) ? own.depths.supplies : [])
      .map((value) => supplyFromPick(value))
      .filter(Boolean),
  );
  const supply = supplyFromPick(picks.supply, sourceZone);
  if (supply && !Object.hasOwn(supplies, supply[0])) supplies[supply[0]] = supply[1];
  const missing = [...new Set([...missingBuildFields(member, build, own, card), ...unread])];
  const keepFree = own ? own.foodKeepFree : card?.lifts?.keepFree;
  const maxTier = (own?.depths?.food ?? own)?.foodMaxTier;
  const zonePotion = {};
  if (food === undefined) missing.push('food.id');
  if (!Object.hasOwn(game.dungeonDust, picks.dust) && picks.dust !== null) missing.push('dust');
  if (!natural(keepFree) || keepFree > 63) missing.push('foodKeepFree');
  if (member.pathMissing) missing.push('path');
  if (!camp) {
    if (!natural(maxTier) || maxTier > 4) missing.push('foodMaxTier');
    if (member.roleMissing) missing.push('role');
    if (food !== null && threshold === undefined) missing.push('build.eatAt');
    for (const { id, potion } of game.dungeonZones) {
      if (!Object.hasOwn(supplies, id) && !(id === sourceZone && picks.supply === null))
        missing.push(`supply.${id}`);
      if (Array.isArray(own?.doorChanged) && flippedAtDoor(own, potion)) zonePotion[id] = false;
      else if (Array.isArray(own?.doorChanged) && record(own.bank) && Array.isArray(own.pack)) {
        zonePotion[id] =
          own.bank[potion] > 0 || own.pack.some((item) => item?.itemId === potion && item.qty > 0);
      } else missing.push(`zonePotion.${id}`);
    }
  }
  return {
    role: member.role,
    name: member.name,
    path: member.path,
    food,
    supply: supplies,
    dust: picks.dust,
    zonePotion,
    missing,
    foodKeepFree: natural(keepFree) && keepFree <= 63 ? keepFree : undefined,
    foodMaxTier: natural(maxTier) && maxTier <= 4 ? maxTier : undefined,
    build: camp
      ? build
      : {
          ...build,
          eatAt: threshold,
          meals: build.perks.meals,
          manual: { perks: { pockets: build.perks.pockets } },
        },
  };
}

function memberSignature(member) {
  const { food, eatAt, supply, dust, set } = member?.picks ?? {};
  const gear = record(set) ? Object.entries(set).sort(([a], [b]) => a.localeCompare(b)) : set;
  return JSON.stringify({
    id: member?.id,
    role: member?.role,
    path: member?.path,
    hidden: member?.hidden === true,
    picks: record(member?.picks) ? { food, eatAt, supply, dust, gear } : null,
  });
}

function assignMembers(members, available, ownId) {
  const selected = members.slice(0, available.length);
  const own = members.find((member) => member.id === ownId);
  if (own && !selected.includes(own)) selected[selected.length - 1] = own;
  const used = new Set();
  const assignments = selected.map((member) => {
    const matches = available.filter(
      ({ previous, index }) => member.name && previous.name === member.name && !used.has(index),
    );
    const slot = matches.length === 1 ? matches[0] : undefined;
    if (slot) used.add(slot.index);
    return { member, slot };
  });
  const remaining = available.filter(({ index }) => !used.has(index));
  return assignments.map(({ member, slot }) => ({ member, ...(slot ?? remaining.shift()) }));
}

function retainUnread(config, previous) {
  const next = structuredClone(config);
  for (const field of next.missing) {
    // Equipment and food each come from one encoded item.
    const path = field === 'food.id' ? 'food' : field.startsWith('build.gear.') ? field.slice(0, -3) : field;
    const keys = path.split('.'),
      key = keys.pop();
    let target = next,
      source = previous;
    for (const part of keys) {
      if (!record(target[part])) target[part] = {};
      target = target[part];
      source = source?.[part];
    }
    if (source?.[key] !== undefined) target[key] = source[key];
  }
  return next;
}

export function importDungeonParty(current, snapshot) {
  if (!snapshot || snapshot.closed) throw Error('noDungeonParty');
  if (snapshot.error) throw Error('dungeonCaptureFailed');
  requireData(snapshot.version === 1 && typeof snapshot.session === 'string' && snapshot.session.length > 0);
  const own = snapshot.player,
    group = snapshot.group?.value,
    cards = snapshot.cards?.value;
  const roster = group?.members;
  if (!Array.isArray(roster) || !roster.length) throw Error('noDungeonParty');
  requireData(
    roster.every((member) => record(member) && memberId(member.id)) &&
      new Set(roster.map((member) => member.id)).size === roster.length,
  );
  const warnings = new Set();
  const byId = new Map();
  if (Array.isArray(cards)) {
    requireData(
      cards.every((entry) => record(entry) && memberId(entry.id) && record(entry.card)) &&
        new Set(cards.map(({ id }) => id)).size === cards.length,
    );
    for (const entry of cards) byId.set(entry.id, entry);
  }
  const oldGroup = snapshot.groupAtCards?.value;
  const oldRoster = oldGroup?.members;
  const sameGroup =
    record(oldGroup) &&
    oldGroup.code === group.code &&
    oldGroup.level === group.level &&
    Array.isArray(oldRoster);
  const oldMembers = sameGroup ? new Map(oldRoster.map((member) => [member?.id, member])) : new Map();
  const comparable = sameGroup && oldMembers.size === oldRoster.length;
  const matches = (member) =>
    comparable &&
    oldMembers.has(member.id) &&
    memberSignature(oldMembers.get(member.id)) === memberSignature(member);
  if (
    !Array.isArray(cards) ||
    !comparable ||
    oldMembers.size !== roster.length ||
    roster.some((member) => !matches(member)) ||
    cards.some(({ id }) => !roster.some((member) => member.id === id)) ||
    !memberId(own?.id) ||
    !roster.some((member) => member.id === own.id)
  )
    warnings.add('incompleteDungeonParty');
  const members = roster.map((member) => {
    const isOwn = member.id === own?.id;
    const entry = matches(member) ? byId.get(member.id) : undefined;
    const hidden = !isOwn && (member.hidden === true || entry?.card.hidden === true);
    if (hidden) warnings.add('hiddenDungeonMember');
    if (!isOwn && (!entry || !record(member.picks))) warnings.add('incompleteDungeonParty');
    const role = member.role ?? (isOwn ? own.depths?.role : 'back');
    const path = member.path ?? (isOwn ? own.depths?.campPath : entry?.card.path);
    const name =
      isOwn && hasName(own.name) ? own.name : hasName(member.name) ? member.name : entry?.card.name;
    return {
      ...member,
      role,
      path,
      name,
      isOwn,
      entry,
      hidden,
      roleMissing: member.role == null && !isOwn,
      pathMissing: role === 'camp' && !dungeonPaths.includes(path),
    };
  });
  const fighters = members.filter(({ role }) => role === 'front' || role === 'back');
  const camp = members.filter(({ role }) => role === 'camp');
  if (
    members.length !== 5 ||
    fighters.length !== 3 ||
    camp.length !== 2 ||
    camp.some((member) => member.pathMissing) ||
    camp[0]?.path === camp[1]?.path
  )
    warnings.add('wrongDungeonLineup');
  const partial = warnings.size > 0;
  const previous = current.members.map((member, index) => ({ previous: member, index }));
  const assignments = partial
    ? [
        ...assignMembers(fighters, previous.slice(0, 3), own?.id),
        ...assignMembers(camp, previous.slice(3), own?.id),
      ]
    : [...fighters, ...camp].map((member, index) => ({ member, ...previous[index] }));
  if (!assignments.length) return { state: current, warnings: [...warnings] };
  const sourceZone = game.dungeonZones.find(
    (zone) => group.level >= zone.first && group.level <= zone.last,
  )?.id;
  const builds = [...current.members];
  const decodedGear = new Map();
  for (const { member, previous, index } of assignments) {
    const target = member.pathMissing ? { ...member, path: previous.path } : member;
    const unread = partial ? [] : undefined;
    const sharedPicks = record(member.picks) ? member.picks : {};
    let config;
    if (member.isOwn) {
      const food = own.depths?.food ?? own;
      const picks = { food: food.foodItemId, eatAt: food.eatAt, ...sharedPicks };
      if (own.depths?.food && foodThresholdPercent(food.eatAt) !== undefined) picks.eatAt = food.eatAt;
      if (foodFromPick(food.foodItemId)) picks.food = food.foodItemId;
      const dust = own.depths?.dust;
      if (dust === null || Object.hasOwn(game.dungeonDust, dust)) picks.dust = dust;
      config = memberConfig(target, ownBuild(own, target, unread), picks, sourceZone, { own, unread });
    } else {
      const { entry, hidden } = member;
      config = memberConfig(
        target,
        cardBuild(entry, target, sharedPicks, unread, hidden),
        sharedPicks,
        sourceZone,
        { card: entry?.card, unread },
      );
    }
    decodedGear.set(index, config.build.gear);
    builds[index] = partial ? retainUnread(config, previous) : config;
  }
  const state = normalizeDungeon({ ...current, members: builds });
  for (const [index, gear] of decodedGear) {
    const member = state.members[index];
    for (const slot of Object.keys(gear)) {
      if (!member.build.gear[slot].id) (member.missing ??= []).push(`build.gear.${slot}.id`);
    }
  }
  return { state, warnings: [...warnings] };
}
