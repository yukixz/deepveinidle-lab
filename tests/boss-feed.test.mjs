import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bossList,
  calculateFuelRows,
  calculateRows,
  estimateRoutes,
  gameSource,
  gameVersion,
  refreshRouteQuotes,
  valueRoutes,
} from '../src/pages/boss-feed/boss-feed-model.js';
import { batchQuantity } from '../src/pages/boss-feed/boss-feed-economics.js';
import { visibleBossRows } from '../src/pages/boss-feed/boss-feed-results.js';
import {
  importLabCharacter,
  normalizeCharacter,
  resetBossCharacter,
} from '../src/pages/boss-feed/boss-feed-character.js';
import { parseMarketPrices } from '../src/shared/prices/market-import.js';
import { priceDefaults } from '../src/shared/prices/item-prices.js';
import { createPriceSnapshot } from '../src/shared/prices/price-protocol.js';
import { readFile } from 'node:fs/promises';
import { bossWorkTimeGame, levelXp } from '../src/upstream.js';
import { createWorkTimeEngine } from '../vendor/work-time/index.js';

const priceState = {
  ...priceDefaults(),
  quotes: parseMarketPrices({
    game: 'Deep Vein Idle',
    generatedAt: new Date().toISOString(),
    refreshSeconds: 60,
    items: {
      5: { lowestSell: 810, highestBuy: 700, avg7d: 770, sellQty: 1_390_000 },
      1008: { lowestSell: 630, highestBuy: 420, avg7d: 500, sellQty: 0 },
      2008: { lowestSell: 8500, avg7d: 8500, sellQty: 42_000 },
      4008: { lowestSell: null },
      2044: { lowestSell: 16_000, avg7d: 16_000, sellQty: 20 },
      225: { lowestSell: null, avg7d: 4465 },
    },
  }).quotes,
  prices: {
    5: { price: 900 },
    1008: { price: 1, locked: true },
    2008: { price: 8500 },
    2044: { price: 16_000 },
    3008: { price: 0, locked: true },
  },
};
const priceSnapshot = createPriceSnapshot(priceState);
const character = {
  levels: Object.fromEntries(bossList.flatMap((boss) => boss.skills.map((skill) => [skill, 105]))),
  perks: { pockets: 3 },
  masteries: { xp: 20, move: 20, gather: 20, craft: 20 },
};
const compare = (options = {}) =>
  calculateRows({
    bossId: 0,
    config: character,
    priceSnapshot,
    dailyProfit: 150_000_000,
    ...options,
  });
const find = (rows, itemId, kind) => rows.find((row) => row.itemId === itemId && row.kind === kind);

test('clearing the selected boss character preserves other bosses and restores shared fields', () => {
  const character = normalizeCharacter({
    levels: { mining: 65, smithing: 70, fishing: 75 },
    masteries: { mining: { xp: 10 }, fishing: { xp: 15 } },
    equipment: { mount: 328 },
    guildXp: 0.2,
    blessing: true,
    bossMarks: [0, 1],
  });
  assert.equal(character.masteries.xp, 10);
  const legacy = {
    masteries: { mining: { xp: 10, gather: 8 }, fishing: { xp: 15 }, cooking: { craft: 11 } },
  };
  assert.deepEqual(normalizeCharacter(legacy, ['fishing', 'cooking']).masteries, {
    xp: 15,
    move: 0,
    gather: 8,
    craft: 11,
  });
  const cleared = resetBossCharacter(character, { id: 0, skills: ['mining', 'smithing'] });
  assert.equal(cleared.levels.mining, 1);
  assert.equal(cleared.levels.smithing, 1);
  assert.equal(cleared.levels.fishing, 75);
  assert.deepEqual(cleared.masteries, { xp: 0, move: 0, gather: 0, craft: 0 });
  assert.equal(cleared.equipment.mount, null);
  assert.equal(cleared.guildXp, 0);
  assert.equal(cleared.blessing, false);
  assert.deepEqual(cleared.bossMarks, [1]);
});

test('ranks boss fire fuel by hourly market cost for each quality', () => {
  const fuels = createPriceSnapshot({
    ...priceDefaults(),
    quotes: parseMarketPrices({
      game: 'Deep Vein Idle',
      generatedAt: new Date().toISOString(),
      refreshSeconds: 60,
      items: { 5: { avg7d: 20, lowestSell: 50, sellQty: 1000 }, 1005: { avg7d: 20, lowestSell: null } },
    }).quotes,
    prices: { 5: { price: 900, locked: true } },
  });
  const rows = calculateFuelRows(bossList[0], fuels);
  assert.deepEqual(
    rows.map((row) => row.itemId),
    [1005, 5, 2005, 3005, 4005],
  );
  assert.ok(Math.abs(rows[0].hourlyCost - 20_000 / 1.3) < 1e-9);
  assert.equal(rows[0].supply, 0);
  assert.equal(rows[1].hourlyCost, 20_000);
  assert.equal(rows[1].supply, 1000);
  assert.equal(rows[2].hourlyCost, null);
  assert.equal(rows[2].supply, null);
  assert.deepEqual(
    bossList.map((boss) => calculateFuelRows(boss, fuels).length),
    [5, 40, 30, 30, 20],
  );
});

test('uses locked prices or seven-day averages independently of market quantities', () => {
  const rows = compare();
  const ore = find(rows, 1008, 'buy');
  assert.equal(ore.materials[0].unitPrice, 1);
  assert.equal(ore.materialGold, ore.quantity);
  assert.equal(ore.supply, 0);
  const free = find(rows, 3008, 'buy');
  assert.equal(free.materialGold, 0);
  assert.equal(free.supply, null);
  const unpriced = find(rows, 4008, 'buy');
  assert.equal(unpriced.materialGold, 0);
  assert.equal(unpriced.missingMaterialPrice, true);
  assert.equal(unpriced.supply, 0);
  const bar = find(rows, 2044, 'craft');
  assert.equal(bar.supply, 42_000);
  assert.equal(find(rows, 2044, 'buy').supply, 20);
});

test('material source reprices direct purchases and recipe inputs without changing supply or time', () => {
  const original = compare();
  const ask = compare({ materialSource: 'sellPrice' });
  const bid = compare({ materialSource: 'buyPrice' });
  const vendor = compare({ materialSource: 'vendorPrice' });
  const free = compare({ materialSource: 'none' });
  assert.equal(find(ask, 5, 'buy').materials[0].unitPrice, 810);
  assert.equal(find(bid, 5, 'buy').materials[0].unitPrice, 700);
  assert.ok(Number.isFinite(find(vendor, 5, 'buy').materials[0].unitPrice));
  assert.equal(find(ask, 1008, 'buy').materials[0].unitPrice, 1);
  assert.equal(find(free, 1008, 'buy').materialGold, 0);
  const bar = find(bid, 2044, 'craft');
  assert.equal(bar.missingMaterialPrice, true);
  assert.equal(bar.materialGold, bar.materials.find((item) => item.id === 5).quantity * 700);
  assert.equal(find(ask, 2044, 'craft').supply, find(original, 2044, 'craft').supply);
  assert.equal(find(free, 2044, 'craft').totalSeconds, find(original, 2044, 'craft').totalSeconds);
});

test('gold sorting keeps missing materials after priced routes, including locked zero prices', () => {
  const rows = compare({ dailyProfit: 0 });
  const ores = [4008, 1008, 3008].map((id) => find(rows, id, 'buy'));
  const filters = { search: '', qualities: ['1', '3', '4'], strategy: 'buy', minimumSupply: null };
  const sorted = (ascending) =>
    visibleBossRows(ores, filters, { key: 'totalGold', ascending }).map((row) => row.itemId);
  assert.deepEqual(sorted(true), [3008, 1008, 4008]);
  assert.deepEqual(sorted(false), [1008, 3008, 4008]);
});

test('boss contribution settles in whole chests and leaves progress below the next threshold', () => {
  assert.deepEqual(batchQuantity(12, 3), { quantity: 400, chests: 100 });
  assert.deepEqual(batchQuantity(12, 7), { quantity: 172, chests: 100 });
});

test('uses the Lab upstream provenance and both work-time estimates', async () => {
  const manifest = JSON.parse(await readFile(new URL('../vendor/manifest.json', import.meta.url), 'utf8'));
  assert.equal(gameSource, bossWorkTimeGame.source);
  assert.equal(gameVersion, manifest.changelogVersion);
  assert.equal(bossWorkTimeGame.source.sha256, manifest.sha256);
  assert.equal(bossWorkTimeGame.source.sourceUrl, manifest.sourceUrl);
  const rows = compare();
  const ore = find(rows, 1008, 'buy');
  const bar = find(rows, 2044, 'craft');
  assert.ok(ore.feedWorkSecondsPerItem > 0 && ore.feedLogisticsSecondsPerItem > 0);
  assert.equal(ore.xpPerItem, 112);
  assert.ok(bar.craftSeconds > 0 && bar.craftXp > 0);
  assert.ok(bar.chests >= 100);
  assert.ok(Math.abs(bar.totalGold - (bar.materialGold + bar.totalSeconds * (150_000_000 / 86400))) < 1e-7);
  const adjusted = find(compare({ settings: { fire: false, chargeCraftTime: false } }), 2044, 'craft');
  assert.equal(find(compare({ settings: { fire: false } }), 1008, 'buy').xpPerItem, 102);
  assert.equal(adjusted.feedSeconds, bar.feedSeconds);
  assert.equal(adjusted.countedSeconds, adjusted.feedSeconds);
  assert.equal(adjusted.craftSeconds, bar.craftSeconds);
  assert.ok(adjusted.xpPerItem < bar.xpPerItem);
});

test('revalues existing route estimates with current quotes and time charges', () => {
  const { routes, quoteItems } = estimateRoutes({ bossId: 0, config: character });
  const quotes = refreshRouteQuotes(quoteItems, priceSnapshot);
  const repriced = {
    getItem(id) {
      const item = priceSnapshot.getItem(id);
      return id === 1008 ? { ...item, price: 500, sellQuantity: 31 } : item;
    },
  };
  const currentQuotes = refreshRouteQuotes(quoteItems, repriced, quotes);
  assert.equal(refreshRouteQuotes(quoteItems, { getItem: repriced.getItem }, currentQuotes), currentQuotes);
  const rows = valueRoutes(routes, currentQuotes, { dailyProfit: 86400, chargeCraftTime: false });
  const ore = find(rows, 1008, 'buy');
  assert.equal(ore.supply, 31);
  assert.equal(ore.materialGold, 500 * ore.quantity);
  const original = find(routes, 2044, 'craft');
  const bar = find(rows, 2044, 'craft');
  assert.equal(bar.craftSeconds, original.craftSeconds);
  assert.equal(bar.totalSeconds, original.totalSeconds);
  assert.equal(bar.opportunityGold, original.feedSeconds);
  assert.deepEqual(bar.xpBySkill, original.xpBySkill);
});

test('the shared snapshot supports all three raw fish feeding routes for Kraken', () => {
  const boss = bossList.find((entry) => entry.key === 'kraken');
  const engine = createWorkTimeEngine(bossWorkTimeGame);
  const rate = engine.estimateBossFeedRate({
    character: {
      skills: { fishing: { level: 105, speedMultiplier: 1 }, cooking: { level: 105, speedMultiplier: 1 } },
      movement: { strideSpeed: 1, capacity: 20 },
    },
    task: { bossId: boss.id, itemId: 20 },
  });
  assert.equal(rate.status, 'ok');
  assert.equal(rate.secondsPerItemRange.routeCount, 3);
  assert.equal(rate.secondsPerItemRange.knownRoutes, 3);
  assert.ok(rate.logisticsSecondsPerItem > 0);
});

test('covers the five skill pairings, existing direct-buy variants and universal boss essence', () => {
  assert.equal(bossList.length, 5);
  let count = 0;
  for (const boss of bossList) {
    const rows = compare({ bossId: boss.id, settings: { strategy: 'buy' } });
    assert.equal(new Set(rows.map((row) => row.itemId)).size, rows.length);
    const essence = find(rows, 778, 'buy');
    assert.ok(essence);
    assert.equal(essence.points, 0.75);
    assert.ok(boss.classes.some((category) => category.cls === essence.essenceCategory));
    assert.ok(Number.isFinite(essence.feedSeconds) && essence.feedSeconds > 0 && essence.chests >= 100);
    assert.equal(essence.xpPerItem, null);
    const ordinaryRows = rows.filter((row) => row.skill !== null);
    assert.deepEqual(new Set(ordinaryRows.map((row) => row.skill)), new Set(boss.skills));
    assert.ok(
      ordinaryRows.every(
        (row) =>
          row.feedWorkSecondsPerItem > 0 &&
          Number.isFinite(row.feedLogisticsSecondsPerItem) &&
          row.feedLogisticsSecondsPerItem >= 0 &&
          Number.isFinite(row.feedSeconds) &&
          row.chests >= 100,
      ),
    );
    assert.ok(rows.every((row) => row.status === 'ok' && row.feedSecondsPerItem > 0));
    if (boss.key === 'siege') {
      assert.deepEqual(
        [260, 261, 262].map((id) => find(rows, id, 'buy').points),
        [1.607684, 2.906198, 2.040522],
      );
    }
    count += rows.length;
  }
  assert.equal(count, 565);
});

test('estimates essence opening time using the fastest class for current skill settings', () => {
  const essence = find(compare(), 778, 'buy');
  assert.equal(essence.essenceCategory, 'bars');
  assert.equal(essence.quantity, 669496);
  assert.equal(essence.feedLogisticsSecondsPerItem, 0);
  assert.ok(Math.abs(essence.feedSeconds - 169344.96729393787) < 1e-7);
  const locked = find(compare({ config: { levels: { mining: 89, smithing: 89 } } }), 778, 'buy');
  assert.equal(locked.status, 'levelTooLow');
  assert.equal(locked.feedSeconds, null);
});

test('Bosskeeper effects stack and tonic doses enter purchase cost', () => {
  const base = find(compare(), 1008, 'buy');
  const config = {
    ...character,
    equipment: { ...character.equipment, earring: 254988 },
    brews: { ...character.brews, bosskeeper: 0 },
  };
  const noQuote = find(compare({ config }), 1008, 'buy');
  const pricedTonic = createPriceSnapshot({
    ...priceDefaults(),
    prices: { 1008: { price: 1, locked: true }, 990: { price: 100, locked: true } },
  });
  const boosted = find(compare({ config, priceSnapshot: pricedTonic }), 1008, 'buy');
  assert.ok(Math.abs(boosted.points / base.points - 1.4) < 1e-12);
  assert.equal(noQuote.materialGold, noQuote.quantity);
  assert.ok(noQuote.materials.find((item) => item.id === 990).fallback);
  const tonic = boosted.materials.find((item) => item.id === 990);
  assert.equal(tonic.quantity, Math.ceil((boosted.feedWorkSecondsPerItem * boosted.quantity) / 3600));
  assert.ok(tonic.quantity < Math.ceil(boosted.feedSeconds / 3600));
  assert.equal(boosted.potionGold, tonic.quantity * 100);
  assert.equal(
    boosted.materialGold,
    boosted.materials.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
  );
});

test('enabled ordinary potions are priced by quality over the full route', () => {
  const config = { ...character, brews: { gatherer: 0, elixir: 1, swift: 0, bosskeeper: 0 } };
  const priced = createPriceSnapshot({
    ...priceState,
    prices: {
      5: { price: 2, locked: true },
      2008: { price: 1, locked: true },
      220: { price: 3600, locked: true },
      223: { price: 999, locked: true },
      1223: { price: 7200, locked: true },
      225: { price: 10800, locked: true },
      990: { price: 100, locked: true },
    },
  });
  const rows = compare({ config, priceSnapshot: priced, settings: { chargeCraftTime: false } });
  for (const row of [find(rows, 2008, 'buy'), find(rows, 2044, 'craft')]) {
    assert.ok(row.feedSeconds > row.feedWorkSecondsPerItem * row.quantity);
    assert.equal(row.countedSeconds, row.feedSeconds);
    for (const id of [220, 1223, 225]) {
      assert.equal(row.materials.find((item) => item.id === id)?.quantity, row.totalSeconds / 3600);
    }
    const tonic = row.materials.find((item) => item.id === 990);
    const oreCost = row.materials.find((item) => item.id === 2008).quantity;
    const coalCost = (row.materials.find((item) => item.id === 5)?.quantity ?? 0) * 2;
    assert.ok(Math.abs(row.potionGold - (row.totalSeconds * 6 + tonic.quantity * 100)) < 1e-7);
    assert.ok(Math.abs(row.materialGold - (oreCost + coalCost + row.potionGold)) < 1e-7);
    assert.equal(row.totalGold, row.materialGold + row.opportunityGold);
    assert.equal(row.supply, 42_000);
  }
});

test('Blight prices the same potion separately for feeding and character use', () => {
  const config = { ...character, brews: { swift: 0 } };
  const row = find(compare({ config, bossId: 3, materialSource: 'sellPrice' }), 225, 'buy');
  const [feed, potion] = row.materials;
  assert.equal(feed.unitPrice, 0);
  assert.equal(feed.fallback, true);
  assert.equal(potion.unitPrice, 4465);
  assert.equal(row.potionGold, potion.quantity * 4465);
  assert.equal(row.materialGold, row.potionGold);
  assert.equal(row.supply, 0);
});

test('missing ask prices use the selected policy without losing other costs or changing supply', () => {
  const config = { ...character, brews: { swift: 0 } };
  const ore = (missing) => find(compare({ config, consumableSource: 'sellPrice', missing }), 2008, 'buy');
  const warned = ore('warn');
  assert.equal(warned.potionGold, 0);
  assert.ok(warned.materials.find((item) => item.potion).fallback);
  assert.equal(warned.totalGold, warned.quantity * 8500 + warned.opportunityGold);
  assert.equal(warned.supply, 42_000);
  const vendor = ore('vendorPrice');
  assert.equal(vendor.potionGold, (vendor.totalSeconds / 3600) * priceSnapshot.getItem(225).vendorPrice);
  const free = ore('none');
  assert.equal(free.potionGold, 0);
  assert.equal(free.materials.find((item) => item.potion).fallback, false);
});

test('imports active Bosskeeper tonic, earring and Packmaster coat without dropping enhancements', () => {
  const snapshot = {
    version: 2,
    capturedAt: Date.now(),
    player: {
      lastTick: 10,
      skills: { mining: levelXp(100) },
      equipment: { earring: 254988, body: 254989 },
      brews: { bosskeeper: 11 },
    },
  };
  const { config } = importLabCharacter(snapshot, character, ['mining']);
  assert.equal(config.equipment.earring, 254988);
  assert.equal(config.equipment.body, 254989);
  assert.equal(config.brews.bosskeeper, 0);
  const expired = importLabCharacter({ ...snapshot, player: { ...snapshot.player, lastTick: 11 } }, config, [
    'mining',
  ]);
  assert.equal(expired.config.brews.bosskeeper, -1);
  const remaining = importLabCharacter(
    { ...snapshot, player: { ...snapshot.player, brews: {}, tonicTicks: 600 } },
    config,
    ['mining'],
  );
  assert.equal(remaining.config.brews.bosskeeper, 0);
  const exhausted = importLabCharacter(
    { ...snapshot, player: { ...snapshot.player, tonicTicks: 0 } },
    config,
    ['mining'],
  );
  assert.equal(exhausted.config.brews.bosskeeper, -1);
});

test('imports other boss levels, one page in the boss skill order and active world XP', () => {
  const capturedAt = Date.now();
  const snapshot = {
    version: 2,
    capturedAt,
    worldTick: 10,
    worldBuffsVersion: 1,
    worldBuffs: [
      { fromTick: 5, toTick: 10, xpMult: 1.25 },
      { fromTick: 11, toTick: 20, xpMult: 2 },
    ],
    player: {
      lastTick: 10,
      skills: { mining: 1000, smithing: 2000, fishing: levelXp(93) },
      masteryPage: 1,
      masterySkills: { mining: 1, smithing: 2, cooking: 2 },
      masteries: { move: 3, gather: 8 },
      masteryAway: { 2: { xp: 11, craft: 19 } },
    },
  };
  const previous = { ...character, levels: { ...character.levels, cooking: 73 } };
  const result = importLabCharacter(snapshot, previous, ['mining', 'smithing']);
  assert.equal(result.config.levels.fishing, 93);
  assert.equal(result.config.levels.cooking, 73);
  assert.ok(result.warnings.includes('skills.cooking'));
  assert.deepEqual(result.config.masteries, { xp: 0, move: 3, gather: 8, craft: 0 });
  assert.equal(result.masteryPage, 1);
  const kraken = importLabCharacter(snapshot, previous, ['fishing', 'cooking']);
  assert.equal(kraken.masteryPage, 2);
  assert.deepEqual(kraken.config.masteries, { xp: 11, move: 0, gather: 0, craft: 19 });
  const sameSnapshot = importLabCharacter(
    snapshot,
    { ...result.config, masteries: { ...result.config.masteries, xp: 15 } },
    ['fishing', 'cooking'],
    { sameAutomaticCapture: true },
  );
  assert.equal(sameSnapshot.config.masteries.xp, 15);
  assert.equal(result.config.worldXp, 0.25);
});

test('rejects out-of-range imported equipment and preserves the previous tool', () => {
  const previous = normalizeCharacter({ ...character, equipment: { pickaxe: 4084 } });
  const snapshot = {
    version: 2,
    capturedAt: Date.now(),
    player: { lastTick: 10, skills: { mining: 1000 }, equipment: { pickaxe: 70_084_084 } },
  };
  const result = importLabCharacter(snapshot, previous, ['mining']);
  assert.equal(result.config.equipment.pickaxe, 4084);
  assert.ok(result.warnings.includes('equipment.pickaxe'));
});
