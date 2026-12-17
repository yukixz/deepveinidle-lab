import { createWorkTimeEngine } from '../../../vendor/work-time/index.js';
import * as game from '../../upstream.js';
import { translatedName } from '../../core/i18n.js';
import { pageValuation } from '../../shared/prices/page-prices.js';
import { createCharacterContext } from './boss-feed-character.js';
import {
  batchQuantity,
  goldCost,
  marketSellQuantity,
  marketSupply,
  procurementGold,
  quote,
} from './boss-feed-economics.js';

export const rarityCount = 5;
const { bossWorkTimeGame: gameFile, bossFeedRules: native } = game;
const bossLabels = { heart: '熔炉之心', kraken: '海妖', colony: '菌群', blight: '枯萎之花', siege: '围城' };
export const bossList = native.rawBosses.map((boss) => ({
  ...boss,
  label: bossLabels[boss.key] ?? boss.name,
}));
export const gameSource = gameFile.source;
export const gameVersion = gameSource.sourceVersion;

const engine = createWorkTimeEngine(gameFile);
const potionDurationSeconds = (game.brewDurationTicks * gameFile.tickMs) / 1000;
const singleRecipes = new Map();
for (const recipe of gameFile.recipes) {
  if (recipe.inputs.length && !recipe.retired && !singleRecipes.has(recipe.output.itemId)) {
    singleRecipes.set(recipe.output.itemId, recipe);
  }
}

const isKnown = (value) => Number.isFinite(value) && value >= 0;
const itemName = (id) => {
  const item = native.item(native.decodeBase(Number(id)));
  return translatedName(item.name, 'zh');
};
function xpContext(actor, worldXp) {
  return {
    hypothetical: true,
    windows: [{ fromTick: actor.lastTick, toTick: actor.lastTick, xpMult: 1 + worldXp }],
  };
}

function material(id, quantity) {
  const itemId = Number(id);
  return {
    id: itemId,
    name: itemName(itemId),
    englishName: native.item(native.decodeBase(itemId)).name,
    quality: native.tier(itemId),
    quantity,
  };
}

export function calculateFuelRows(boss, priceSnapshot) {
  const rows = [];
  for (const base of boss.fuelItems) {
    const qualities = gameFile.itemSupportsRarity(base) ? rarityCount : 1;
    for (let quality = 0; quality < qualities; quality++) {
      const itemId = native.withRarity(base, quality);
      const itemQuote = priceSnapshot?.getItem(itemId);
      const burnHours = (native.fuelBurnTicks(1, quality) * gameFile.tickMs) / 3_600_000;
      const hourlyCost = isKnown(itemQuote?.avg7d)
        ? (itemQuote.avg7d * native.fuelItemsPerBatch) / burnHours
        : null;
      rows.push({
        itemId,
        quality,
        name: itemName(base),
        englishName: native.item(base).name,
        hourlyCost,
        supply: marketSellQuantity(itemQuote),
      });
    }
  }
  return rows.sort(
    (left, right) =>
      (left.hourlyCost ?? Infinity) - (right.hourlyCost ?? Infinity) || left.itemId - right.itemId,
  );
}

function prep({ recipe, quality, quantity, character }) {
  if (quantity === null) return { materials: [], seconds: null, xp: null, reason: 'craftQuantity' };
  const actor = character.actorFor(recipe.skill);
  const options = {
    character: character.workCharacter(recipe.skill),
    task: { jobId: recipe.id, tier: quality, quantity },
  };
  const result = engine.estimateTaskTime(options);
  const materials = Object.entries(result.materials ?? {}).map(([id, count]) => material(id, count));
  const products = result.products?.[gameFile.withRarity(recipe.output.itemId, quality)];
  const xp =
    actor && isKnown(products)
      ? (native.productionXp(
          actor,
          xpContext(actor, character.worldXp),
          recipe,
          quality,
          actor.lastTick,
          false,
          game.workSpeedOverflow(recipe, actor),
        ) *
          products) /
        recipe.output.qty
      : null;
  const savesMaterials =
    actor && native.materialSavingSkill(native.equippedSkillTool(actor, recipe.skill)) === recipe.skill;
  return {
    materials,
    seconds: result.seconds ?? null,
    xp,
    note: savesMaterials ? 'regularRecipe' : null,
    reason: result.status === 'ok' ? null : (result.reason ?? result.status),
    levelTooLow: result.status === 'levelTooLow',
  };
}

function feedPoints(boss, actor, itemId) {
  const basePoints = native.pointsBase(itemId);
  return actor && basePoints > 0
    ? basePoints *
        (actor.bossMarks.includes(boss.id) ? native.markMultiplier : 1) *
        (1 + native.contributionBonus(actor, boss))
    : null;
}

function feed({ boss, category, base, itemId, character, settings }) {
  const skill = category.skill;
  const actor = character.actorFor(skill);
  const workCharacter = character.workCharacter(skill, { farmingFeed: native.feedUsesFarmingSpeed(base) });
  const recipe = native.feedRecipe(base);
  const level = workCharacter?.skills?.[skill]?.level;
  const levels = boss.skills.map((key) => workCharacter?.skills?.[key]?.level);
  const bossUnlocked = levels.some((value) => value >= gameFile.bossUnlockLevel);
  const low = (isKnown(level) && level < recipe?.levelReq) || (levels.every(isKnown) && !bossUnlocked);
  const points = feedPoints(boss, actor, itemId);
  const { quantity, chests } = batchQuantity(native.chestThreshold(boss), points);
  const xpPerItem =
    recipe && actor
      ? native.feedXp(
          actor,
          xpContext(actor, character.worldXp),
          itemId,
          skill,
          actor.lastTick,
          settings.fire,
        )
      : null;
  const rate = engine.estimateBossFeedRate({ character: workCharacter, task: { bossId: boss.id, itemId } });
  const { secondsPerItem: feedSecondsPerItem } = rate;
  return {
    points,
    quantity,
    chests,
    xpPerItem,
    feedSecondsPerItem,
    feedSeconds: feedSecondsPerItem !== null && quantity !== null ? feedSecondsPerItem * quantity : null,
    feedWorkSecondsPerItem: rate.feedSecondsPerItem,
    feedLogisticsSecondsPerItem: rate.logisticsSecondsPerItem,
    status: low
      ? 'levelTooLow'
      : rate.status === 'ineligibleItem'
        ? 'ineligible'
        : feedSecondsPerItem === null
          ? 'unknown'
          : 'ok',
    reason: low
      ? level < recipe?.levelReq
        ? 'feedLevel'
        : 'bossLevel'
      : rate.status === 'ineligibleItem'
        ? 'ineligibleItem'
        : feedSecondsPerItem === null
          ? (rate.reason ?? 'feedTime')
          : null,
    requiredLevel: level < recipe?.levelReq ? recipe.levelReq : gameFile.bossUnlockLevel,
  };
}

function essenceFeed(boss, character) {
  const itemId = native.essenceItemId;
  const actor = character.actorFor(boss.skills[0]);
  const points = feedPoints(boss, actor, itemId);
  const { quantity, chests } = batchQuantity(native.chestThreshold(boss), points);
  const unlocked = boss.skills.some((skill) => native.level(actor.skills[skill]) >= gameFile.bossUnlockLevel);
  let essenceCategory = null;
  let feedSeconds = null;
  if (unlocked && quantity !== null)
    for (const { cls, skill } of boss.classes) {
      const feeder = character.actorFor(skill);
      const rate = native.essenceItemsPerTick(feeder, itemId, cls);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      const batch = native.essenceBatchSize(feeder, cls);
      const seconds = (Math.ceil(quantity / batch) * gameFile.tickMs) / 1000 / Math.min(1, rate / batch);
      if (feedSeconds !== null && seconds >= feedSeconds) continue;
      essenceCategory = cls;
      feedSeconds = seconds;
    }
  const feedSecondsPerItem = feedSeconds === null ? null : feedSeconds / quantity;
  return {
    itemId,
    name: itemName(itemId),
    englishName: native.item(itemId).name,
    quality: 0,
    skill: null,
    category: 'essence',
    essenceCategory,
    bossSkills: boss.skills,
    points,
    quantity,
    chests,
    xpPerItem: null,
    feedSecondsPerItem,
    feedWorkSecondsPerItem: feedSecondsPerItem,
    feedLogisticsSecondsPerItem: feedSeconds === null ? null : 0,
    feedSeconds,
    status: !unlocked ? 'levelTooLow' : feedSeconds === null ? 'unknown' : 'ok',
    reason: !unlocked ? 'bossLevel' : feedSeconds === null ? 'feedTime' : null,
    requiredLevel: gameFile.bossUnlockLevel,
  };
}

function rowFor(baseRow, production) {
  const { materials, seconds: craftSeconds } = production;
  const xpBySkill = Object.fromEntries(
    baseRow.bossSkills.map((skill) => [skill, baseRow.skill === null ? null : 0]),
  );
  if (baseRow.skill !== null)
    xpBySkill[baseRow.skill] =
      baseRow.xpPerItem !== null && baseRow.quantity !== null ? baseRow.xpPerItem * baseRow.quantity : null;
  if (production.skill) {
    const previous = Object.hasOwn(xpBySkill, production.skill) ? xpBySkill[production.skill] : 0;
    xpBySkill[production.skill] =
      previous !== null && production.xp !== null ? previous + production.xp : null;
  }
  return {
    ...baseRow,
    kind: production.kind,
    key: `${baseRow.itemId}:${production.kind}`,
    materials,
    craftSeconds,
    craftXp: production.xp,
    craftSkill: production.skill,
    xpBySkill,
    totalSeconds:
      craftSeconds !== null && baseRow.feedSeconds !== null ? craftSeconds + baseRow.feedSeconds : null,
    status: production.levelTooLow
      ? 'levelTooLow'
      : baseRow.status === 'ok' && production.reason
        ? 'unknown'
        : baseRow.status,
    reason: baseRow.reason ?? production.reason ?? null,
    note: production.note ?? null,
  };
}

// 枯萎之花可接收角色正在使用的同品质药剂，两种用途独立取价。
const quoteKey = (item) => (item.potion ? `potion:${item.id}` : item.id);

export function estimateRoutes({ bossId, config, settings = {} }) {
  const routes = [],
    quoteItems = new Map();
  const boss = bossList.find((entry) => entry.id === Number(bossId));
  if (!boss) return { routes, quoteItems };
  const options = { fire: true, strategy: 'both', skills: boss.skills, ...settings };
  const character = createCharacterContext(config);
  for (const category of boss.classes) {
    if (!options.skills.includes(category.skill)) continue;
    for (const base of category.items) {
      const recipe = singleRecipes.get(base);
      const englishName = native.item(base).name;
      const name = itemName(base);
      const maxQuality = gameFile.itemSupportsRarity(base) ? rarityCount - 1 : 0;
      for (let quality = 0; quality <= maxQuality; quality++) {
        const itemId = gameFile.withRarity(base, quality);
        const result = feed({ boss, category, base, itemId, character, settings: options });
        const baseRow = {
          itemId,
          name,
          englishName,
          quality,
          skill: category.skill,
          category: category.cls,
          bossSkills: boss.skills,
          ...result,
        };
        if (options.strategy !== 'craft') {
          const buy = { kind: 'buy', materials: [material(itemId, result.quantity)], seconds: 0, xp: 0 };
          routes.push(rowFor(baseRow, buy));
        }
        if (recipe && options.strategy !== 'buy') {
          const craft = prep({ recipe, quality, quantity: result.quantity, character });
          routes.push(rowFor(baseRow, { ...craft, kind: 'craft', skill: recipe.skill }));
        }
      }
    }
  }
  if (options.strategy !== 'craft') {
    const row = essenceFeed(boss, character);
    routes.push(
      rowFor(row, { kind: 'buy', materials: [material(row.itemId, row.quantity)], seconds: 0, xp: 0 }),
    );
  }
  const actor = character.actorFor(boss.skills[0]);
  const potionIds = game.potions
    .filter(({ kind }) => Object.hasOwn(actor.brewTier, kind))
    .map(({ kind, itemId }) => gameFile.withRarity(itemId, actor.brewTier[kind]));
  for (const route of routes) {
    const doses = route.totalSeconds === null ? null : route.totalSeconds / potionDurationSeconds;
    for (const id of potionIds) route.materials.push({ ...material(id, doses), potion: true });
    if (actor.tonicTicks) {
      const tonicDoses =
        route.feedSeconds === null ? null : Math.ceil((route.feedWorkSecondsPerItem * route.quantity) / 3600);
      route.materials.push({ ...material(game.bosskeeperTonicId, tonicDoses), potion: true });
    }
    for (const item of route.materials) quoteItems.set(quoteKey(item), item);
  }
  return { routes, quoteItems };
}

export function refreshRouteQuotes(
  quoteItems,
  priceSnapshot,
  previousQuotes,
  { materials = 'avg7d', consumables = 'avg7d', missing = 'warn' } = {},
) {
  const priceFor = pageValuation('boss-feed', priceSnapshot, { materials, consumables, missing });
  const quotes = new Map();
  let unchanged = previousQuotes?.size === quoteItems.size;
  for (const [key, item] of quoteItems) {
    const latest = quote(priceSnapshot, item, priceFor);
    quotes.set(key, latest);
    const previous = previousQuotes?.get(key);
    unchanged &&=
      previous?.unitPrice === latest.unitPrice &&
      previous.fallback === latest.fallback &&
      previous.sellQty === latest.sellQty;
  }
  return unchanged ? previousQuotes : quotes;
}

export function valueRoutes(routes, quotes, { dailyProfit = 0, chargeCraftTime = true } = {}) {
  return routes.map((route) => {
    const materials = route.materials.map((row) => ({ ...row, ...quotes.get(quoteKey(row)) }));
    const materialGold = materials.length ? procurementGold(materials) : null;
    const potionGold = procurementGold(materials.filter((row) => row.potion));
    const { supply, limitingIds } =
      route.kind === 'buy'
        ? { supply: materials[0]?.sellQty ?? null, limitingIds: [] }
        : marketSupply(
            materials.filter((row) => !row.potion),
            route.quantity,
          );
    const costs = goldCost({
      materialGold,
      feedSeconds: route.feedSeconds,
      craftSeconds: route.craftSeconds,
      dailyProfit,
      chargeCraftTime: route.kind === 'craft' && chargeCraftTime,
    });
    for (const row of materials) row.limiting = !row.potion && limitingIds.includes(row.id);
    return {
      ...route,
      ...costs,
      materials,
      missingMaterialPrice: materials.some((item) => !item.potion && item.fallback),
      missingPrice: materials.some((item) => item.fallback),
      materialGold,
      potionGold,
      supply,
    };
  });
}

export function calculateRows({
  priceSnapshot = null,
  dailyProfit = 0,
  materialSource,
  consumableSource,
  missing,
  ...options
}) {
  const { routes, quoteItems } = estimateRoutes(options);
  const quotes = refreshRouteQuotes(quoteItems, priceSnapshot, undefined, {
    materials: materialSource,
    consumables: consumableSource,
    missing,
  });
  return valueRoutes(routes, quotes, { dailyProfit, chargeCraftTime: options.settings?.chargeCraftTime });
}
