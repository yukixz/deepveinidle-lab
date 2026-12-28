import * as game from '../../upstream.js';
import {
  createWorkRouteResolver,
  walkBatchRoute,
  batchTimeModel,
} from '../../../vendor/work-time/batch-time.js';
import {
  craftingPlayer,
  normalizeCrafting,
  craftingPotions,
  craftingRooms,
  craftingPerks,
} from '../../shared/work/crafting-model.js';
import { workStrideSpeed } from '../../shared/work/work-config-effects.js';
import { importWorkConfig } from '../../shared/work/work-import.js';
import { gatheringGear } from '../../shared/work/gathering-model.js';
import { manualWindows } from '../../shared/combat/manual-settings.js';
import { itemCategory, validItemId } from '../../shared/prices/item-prices.js';

const rules = game.alchemyRules;
export const products = ['house', 'boss', 'enhance'];
export const slots = ['flask', 'mount', 'body'];
export const rooms = craftingRooms.filter((r) => r.bonus.kind === 'alchemyYield');
export const perks = craftingPerks.filter((p) => p.id !== 'hands');
export const masteries = game.masteries.filter((m) => ['xp', 'move', 'rare', 'craft'].includes(m.id));
export function normalizeAlchemy(raw = {}) {
  const state = normalizeCrafting({ ...raw, skill: 'alchemy' });
  const rare = raw.masteries?.rare ?? 0;
  if (!Number.isInteger(rare) || rare < 0 || rare > game.masteryRankLimit) throw Error('invalidMastery');
  state.masteries.rare = rare;
  const locked = raw.bankLocked ?? [];
  if (!Array.isArray(locked) || !locked.every(validItemId)) throw Error('invalidSnapshot');
  state.bankLocked = locked;
  return state;
}
export function importAlchemy(state, snapshot) {
  const result = importWorkConfig(state, snapshot, {
    skills: ['alchemy'],
    slots,
    potions: craftingPotions,
    rooms,
    perks,
    masteries,
    gear: gatheringGear,
    normalize: normalizeAlchemy,
  });
  if (!Array.isArray(snapshot.player.bankLocked)) throw Error('invalidSnapshot');
  result.state = normalizeAlchemy({ ...result.state, bankLocked: snapshot.player.bankLocked });
  return result;
}
export function alchemyPlayer(state) {
  const { player } = craftingPlayer(state);
  player.masteries.rare = state.masteries.rare;
  player.bankLocked = state.bankLocked;
  return player;
}

// Owe chooses the work entrance by player ID and the bank entrance with seed zero.
const routes = new Map();
function routeResolver(playerId) {
  if (!routes.has(playerId)) {
    const work = game.bossWorkTimeGame,
      bank = work.world.bankById.get(1);
    routes.set(
      playerId,
      createWorkRouteResolver({
        ...work,
        siteEntrance: (world, x, y, seed, from) =>
          work.siteEntrance(world, x, y, x === bank.x && y === bank.y ? seed : playerId, from),
      }),
    );
  }
  return routes.get(playerId);
}
function turnover(product, stride, resolveRoute) {
  const route = resolveRoute(rules.jobId(product));
  if (!route) throw Error('missingAlchemyRoute');
  const cost = (n) => {
    const { totalWalkTicks, walkStarts } = walkBatchRoute(route, n, stride);
    return totalWalkTicks + walkStarts;
  };
  return (
    batchTimeModel.turnoverTicks +
    (cost(route.cycleStart + route.cycleLength) - cost(route.cycleStart)) / route.cycleLength
  );
}

function catalog() {
  const player = alchemyPlayer(normalizeAlchemy({ levels: { alchemy: game.maxLevel } }));
  const rows = [];
  for (const product of products) {
    for (const { id, stackable } of game.items) {
      if (rules.eligibility(player, product, id) !== null) continue;
      rows.push({
        id,
        product,
        output: rules.output(product),
        tier: game.itemTier(id),
        category: itemCategory(id),
        stackable,
        level: Math.max(rules.config.productLevel[product], rules.inputLevel(id)),
        pet: rules.petChance(rules.baseProgress(id)),
      });
    }
  }
  return rows;
}
let candidates;
export function calculateAlchemy(state) {
  candidates ??= catalog();
  const player = alchemyPlayer(state),
    progress = rules.progress(player),
    capacity = game.packCapacity(player),
    stride = workStrideSpeed(player);
  const multiplier = rules.xpMultiplier(
    player,
    { hypothetical: true, windows: manualWindows(1, 2, state.weeklyXp) },
    1,
  );
  const trips = new Map(products.map((p) => [p, turnover(p, stride, routeResolver(player.id))]));
  const locks = new Set(state.bankLocked);
  const ticks = 3600000 / game.tickMs;
  const rows = candidates.map((row) => {
    const { id, product, stackable } = row;
    const reason = locks.has(id) ? 'locked' : row.level > state.levels.alchemy ? 'level' : null;
    const threshold = rules.threshold(player, id, product);
    const batch = stackable ? Infinity : capacity - 1;
    // Progress carries between trips, but each full pack takes at least one whole work tick.
    const work = Math.max(
      threshold / progress,
      stackable ? 1 / rules.config.maxPerTick : Math.ceil(batch / rules.config.maxPerTick) / batch,
    );
    const trip = trips.get(product),
      overhead = trip / batch;
    const count = ticks / (work + overhead);
    const milli = rules.yieldMilli(player, product, id),
      unit = milli / 1000;
    const chance = rules.cleanChance(player, id, product),
      amount = rules.cleanAmount(product, id, milli);
    const unitXp = Math.round(rules.xpMilli(player, id) * multiplier) / 1000;
    return {
      ...row,
      reason,
      threshold,
      batch,
      trip,
      work,
      overhead,
      count,
      unit,
      chance,
      amount,
      unitXp,
      essence: count * unit,
      clean: count * chance * amount,
      xp: count * unitXp,
    };
  });
  return { rows, progress, capacity, stride, multiplier };
}

export function valueAlchemy(rows, quote) {
  const price = (id, group) => {
    const result = quote(id, group);
    return result.fallback ? null : result.price;
  };
  const cleanPrice = price(rules.cleanId, 'products');
  const outputPrices = new Map(products.map((p) => [p, price(rules.output(p), 'products')]));
  return rows.map((row) => {
    const inputPrice = price(row.id, 'materials'),
      outputPrice = outputPrices.get(row.product);
    const cost = inputPrice == null ? null : inputPrice * row.count;
    const income =
      outputPrice == null || (row.clean > 0 && cleanPrice == null)
        ? null
        : outputPrice * row.essence + cleanPrice * row.clean;
    const profit = income == null || cost == null ? null : income - cost;
    return {
      ...row,
      inputPrice,
      outputPrice,
      cleanPrice,
      cost,
      income,
      profit,
      margin: cost && profit != null ? (profit / cost) * 100 : null,
    };
  });
}
