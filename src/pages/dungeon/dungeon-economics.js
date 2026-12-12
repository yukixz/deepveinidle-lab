import * as game from '../../upstream.js';

const chestEarrings = new Set(game.dungeonChestRules.earringKinds.map((kind) => game.earringIds[kind]));
export const isDungeonChestEarring = (id) => chestEarrings.has(game.baseItemId(id));

export function dungeonCostCategory(id) {
  const baseId = game.baseItemId(id);
  if (game.potions.some(({ itemId }) => itemId === baseId)) return 'potion';
  if (game.item(baseId).heals > 0) return 'food';
  return 'supply';
}

export function dungeonCostEstimate(tally, observation, members, priceFor) {
  if (
    !tally?.runs ||
    !observation ||
    !members.every((_, index) => observation.members?.[index + 1]?.consumables)
  )
    return null;
  const rows = members.map(({ campDrink }, index) => {
    const { entryFee, consumables, brewTicks = {}, elapsedTicks } = observation.members[index + 1];
    const items = Object.entries(consumables)
      .filter(([id]) => !Object.hasOwn(brewTicks, id))
      .map(([id, quantity]) => ({ id: Number(id), quantity, estimated: false }));
    const timed = { ...brewTicks };
    if (campDrink && elapsedTicks > 0) timed[campDrink] = elapsedTicks;
    for (const [id, ticks] of Object.entries(timed)) {
      if (ticks > 0)
        items.push({ id: Number(id), quantity: ticks / game.brewDurationTicks, estimated: true });
    }
    let supplies = 0,
      missing = false;
    for (const item of items) {
      const { price, fallback } = priceFor(item.id);
      item.price = fallback ? null : price;
      item.amount = fallback ? null : item.quantity * price;
      supplies += item.amount ?? 0;
      missing ||= fallback;
    }
    const total = entryFee + supplies;
    return { entryFee, items, supplies, total, missing };
  });
  const entryFee = rows.reduce((sum, row) => sum + row.entryFee, 0);
  const supplies = rows.reduce((sum, row) => sum + row.supplies, 0);
  const total = entryFee + supplies;
  if (!Number.isFinite(total) || total > Number.MAX_SAFE_INTEGER) throw Error('priceOverflow');
  return { rows, entryFee, supplies, total, missing: rows.some((row) => row.missing) };
}

export function dungeonChestExpectation(zone, keyTier) {
  const rules = game.dungeonChestRules;
  const { min, max, jackpot, jackpotOneIn } = rules.coins(zone.id);
  const multiplier = rules.keyMultiplier(keyTier);
  const chance = (base) => Math.min(1, base * multiplier);
  // The native roll awards one quarter heart if either the random roll or pity succeeds.
  const heartPity = { id: zone.quarterHeart, quantity: 1 / rules.heartPityChests };
  const items = [
    { id: zone.material, quantity: rules.relicMean },
    { id: zone.potion, quantity: (chance(rules.potionChance) * (rules.potionMin + rules.potionMax)) / 2 },
    { id: zone.quarterHeart, quantity: chance(rules.heartChance) * (1 - heartPity.quantity) },
    { id: rules.scrollId, quantity: chance(rules.scrollChance) },
  ];
  if (game.features.earrings) {
    const tierRolls = rules.gearTierChances.map((probability, index) => ({
      probability,
      roll: rules.gearTierChances.slice(index + 1).reduce((sum, value) => sum + value, 0) + probability / 2,
    }));
    const earringChance = chance(rules.earringChance) / chestEarrings.size;
    for (const kind of rules.earringKinds) {
      const qualities = new Map();
      for (const { probability, roll } of tierRolls) {
        const tier = rules.gearTier(zone.id, roll, kind);
        qualities.set(tier, (qualities.get(tier) ?? 0) + probability);
      }
      for (const [tier, probability] of qualities)
        items.push({
          id: game.withRarity(game.earringIds[kind], tier),
          quantity: earringChance * probability,
        });
    }
    tierRolls.forEach(({ probability }, index) =>
      items.push({
        id: game.withRarity(game.packmasterCoatId, index + 1),
        quantity: chance(rules.coatChance) * probability,
      }),
    );
    items.push({ id: game.bosskeeperTonicId, quantity: chance(rules.tonicChance) });
  }
  return { coins: (min + max) / 2 + jackpot / jackpotOneIn, items, heartPity };
}

function priceItem(id, quantity, group, priceFor) {
  const { price, fallback } = quantity > 0 ? priceFor(id, group) : { price: 0, fallback: false };
  return { id, quantity, price: fallback ? null : price, amount: fallback ? null : quantity * price };
}

export function dungeonChestValuation(zone, keyTier, priceFor) {
  const { coins, items, heartPity } = dungeonChestExpectation(zone, keyTier);
  const drops = items
    .filter(({ id }) => game.canTradeItem(id))
    .map(({ id, quantity }) => priceItem(id, quantity, 'drops', priceFor));
  const pity = priceItem(heartPity.id, heartPity.quantity, 'drops', priceFor);
  const key = priceItem(game.withRarity(game.dungeonChestRules.keyId, keyTier), 1, 'keys', priceFor);
  const dropIncome = drops.reduce((sum, item) => sum + (item.amount ?? 0), coins);
  const income = dropIncome + (pity.amount ?? 0);
  if (!Number.isFinite(income) || income > Number.MAX_SAFE_INTEGER) throw Error('priceOverflow');
  return {
    coins,
    items: drops,
    heartPity: pity,
    key,
    dropIncome,
    income,
    profit: income - (key.amount ?? 0),
    dropsMissing: drops.some((item) => item.amount === null),
  };
}

export function dungeonDailyEstimate(tally, observation, battleCosts, zone, chest, priceFor) {
  if (!battleCosts || !(tally.cycleTicks > 0) || observation.relics === undefined) return null;
  const perDay = 86400000 / (tally.cycleTicks * game.tickMs);
  const chests = tally.chests * perDay;
  const keyPrice = chests > 0 ? chest.key.price : 0;
  const keys = {
    id: chest.key.id,
    quantity: chests,
    price: keyPrice,
    amount: keyPrice === null ? null : chests * keyPrice,
  };
  const relics = priceItem(zone.material, observation.relics * perDay, 'drops', priceFor);
  const entryFee = battleCosts.entryFee * perDay,
    supplies = battleCosts.supplies * perDay;
  const cost = entryFee + supplies + (keys.amount ?? 0);
  const chestIncome = chest.dropIncome * chests,
    heartPityIncome = (chest.heartPity.amount ?? 0) * chests;
  const chestMissing = chests > 0 && chest.dropsMissing,
    pityMissing = chests > 0 && chest.heartPity.amount === null;
  const income = (relics.amount ?? 0) + chestIncome + heartPityIncome,
    profit = income - cost;
  if ([cost, income].some((value) => !Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER))
    throw Error('priceOverflow');
  const sharedIncome = income / battleCosts.rows.length,
    sharedKeyCost = (keys.amount ?? 0) / battleCosts.rows.length;
  const rows = battleCosts.rows.map((row) => {
    const dungeonCost = row.total * perDay;
    return {
      dungeonCost,
      keyCost: sharedKeyCost,
      income: sharedIncome,
      profit: sharedIncome - dungeonCost - sharedKeyCost,
      dungeonCostMissing: row.missing,
    };
  });
  return {
    perDay,
    chests,
    keys,
    relics,
    entryFee,
    supplies,
    cost,
    chestIncome,
    heartPityIncome,
    pityMissing,
    income,
    profit,
    rows,
    supplyMissing: battleCosts.missing,
    costMissing: battleCosts.missing || keys.amount === null,
    incomeMissing: relics.amount === null || chestMissing || pityMissing,
  };
}
