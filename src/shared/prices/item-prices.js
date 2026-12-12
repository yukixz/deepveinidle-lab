import * as game from '../../upstream.js';

export const priceStorageKey = 'dvi-item-prices-v1';
// The market offers a dedicated gems shortcut as well as gems under resources.
// Pricing uses the primary groups without that duplicate shortcut.
export const priceCategories = game.marketCategories.filter((category) => category.key !== 'gems');
export function itemCategory(id) {
  const family = itemFamily(id);
  return priceCategories.find((category) => category.families.includes(family))?.key ?? null;
}
// This pricing subset does not change the market categories used by item filters.
const monsterValuables = new Set(
  game.monsters
    .map((monster) => game.baseItemId(monster.bonus.itemId))
    .filter((id) => itemCategory(id) === 'valuables'),
);
export const isMonsterValuable = (id) => monsterValuables.has(game.baseItemId(id));
const marketPriceModes = ['avg7d', 'avg30d', 'ask', 'bid'];
const priceSources = ['manual', ...marketPriceModes, 'vendor'];
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const time = (v) => Number.isSafeInteger(v) && v > 0 && v <= Date.now() + 60000;
export const validPrice = (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
export function validItemId(id) {
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  try {
    const base = game.baseItemId(id),
      tier = game.itemTier(id),
      plus = game.itemEnhancement(id),
      relics = game.itemRelics(id);
    const encoded = game.encodeRelics(game.encode(game.withRarity(base, tier), plus), relics);
    return (
      tier <= 4 &&
      plus <= game.maxEnhancement &&
      encoded === id &&
      game.item(id).id === id &&
      (!plus || game.canEnhance(id))
    );
  } catch {
    return false;
  }
}
export function itemFamily(id) {
  try {
    return game.marketFamily(game.baseItemId(id));
  } catch {
    return null;
  }
}
export function priceDefaults() {
  return { version: 8, prices: {}, quotes: {}, preferences: { autoImport: true } };
}
export function normalizePriceState(raw) {
  if (
    !record(raw) ||
    raw.version !== 8 ||
    !record(raw.prices) ||
    !record(raw.quotes) ||
    !record(raw.preferences) ||
    typeof raw.preferences.autoImport !== 'boolean'
  )
    throw Error('invalidPriceStorage');
  const next = priceDefaults();
  next.preferences.autoImport = raw.preferences.autoImport;
  for (const [key, p] of Object.entries(raw.prices)) {
    if (
      String(Number(key)) !== key ||
      !validItemId(Number(key)) ||
      !record(p) ||
      (p.price !== null && !validPrice(p.price)) ||
      typeof p.locked !== 'boolean' ||
      !priceSources.includes(p.source) ||
      !time(p.updatedAt) ||
      (p.quoteCapturedAt !== null && !time(p.quoteCapturedAt))
    )
      throw Error('invalidPriceStorage');
    next.prices[key] = {
      price: p.price,
      locked: p.locked,
      source: p.source,
      updatedAt: p.updatedAt,
      quoteCapturedAt: p.quoteCapturedAt,
    };
  }
  const parsed = validateMarketSnapshot({ version: 1, quotes: raw.quotes, invalid: 0 });
  if (parsed.invalid) throw Error('invalidPriceStorage');
  next.quotes = parsed.quotes;
  return next;
}
export function validateMarketSnapshot(raw) {
  if (
    !record(raw) ||
    raw.version !== 1 ||
    !record(raw.quotes) ||
    !Number.isSafeInteger(raw.invalid) ||
    raw.invalid < 0
  )
    throw Error('invalidMarketData');
  const quotes = {};
  let invalid = raw.invalid;
  for (const [key, q] of Object.entries(raw.quotes)) {
    const id = Number(key);
    if (String(id) !== key || !validItemId(id) || !itemFamily(id) || !record(q)) {
      invalid++;
      continue;
    }
    const entry = {};
    for (const side of marketPriceModes) {
      if (!Object.hasOwn(q, side)) continue;
      const v = q[side];
      if (
        !record(v) ||
        !time(v.capturedAt) ||
        !(v.invalid === true || v.value === null || (validPrice(v.value) && v.value > 0))
      ) {
        invalid++;
        continue;
      }
      entry[side] =
        v.invalid === true
          ? { invalid: true, capturedAt: v.capturedAt }
          : { value: v.value, capturedAt: v.capturedAt };
      if (v.quantityInvalid === true) entry[side].quantityInvalid = true;
      else if (Object.hasOwn(v, 'quantity')) {
        if (Number.isSafeInteger(v.quantity) && v.quantity >= 0) entry[side].quantity = v.quantity;
        else {
          entry[side].quantityInvalid = true;
          invalid++;
        }
      }
    }
    if (Object.keys(entry).length) quotes[key] = entry;
    else invalid++;
  }
  return { quotes, invalid };
}
export function setItemPrice(state, id, price, now = Date.now()) {
  if (!validItemId(id) || (price !== null && !validPrice(price))) throw Error('invalidPrice');
  return {
    ...state,
    prices: {
      ...state.prices,
      [id]: {
        price,
        locked: state.prices[id]?.locked ?? false,
        source: 'manual',
        updatedAt: now,
        quoteCapturedAt: null,
      },
    },
  };
}
export function lockItemPrices(state, ids, locked, now = Date.now()) {
  if (typeof locked !== 'boolean' || ids.some((id) => !validItemId(id))) throw Error('invalidPrice');
  const prices = { ...state.prices };
  let changed = 0;
  for (const id of new Set(ids)) {
    const old = prices[id];
    if ((old?.locked ?? false) === locked) continue;
    prices[id] = old
      ? { ...old, locked }
      : { price: null, locked, source: 'manual', updatedAt: now, quoteCapturedAt: null };
    changed++;
  }
  return { state: { ...state, prices }, changed };
}
export function clearUnlockedPrices(state) {
  const prices = Object.fromEntries(Object.entries(state.prices).filter(([, p]) => p.locked));
  const cleared = Object.values(state.prices).filter((p) => !p.locked && p.price !== null).length;
  return { state: { ...state, prices }, cleared };
}
export function itemPrice(id, prices) {
  return prices.getItem ? prices.getItem(Number(id)).price : (prices[id]?.price ?? null);
}
export function missingPriceValuation(missing = 'warn', vendorPrice) {
  if (missing === 'vendorPrice') return { price: vendorPrice() ?? 0, fallback: false };
  return { price: 0, fallback: missing === 'warn' };
}
export function valuationPrice(id, prices = {}) {
  id = Number(id);
  if (game.isPet(id)) return { price: 0, fallback: false };
  const price = itemPrice(id, prices);
  const vendor = prices.getItem
    ? prices.getItem(id).vendorPrice
    : game.canSell(id)
      ? game.vendorPrice(id)
      : null;
  return { price: price ?? vendor ?? 0, fallback: price === null };
}
export function valueItems(items, prices = {}, priceFor = (id) => valuationPrice(id, prices)) {
  let partial = 0;
  const missing = [];
  for (const [key, qty] of Object.entries(items)) {
    if (!Number.isFinite(qty) || qty < 0) throw Error('invalidDropQuantity');
    if (!qty) continue;
    const id = Number(key),
      { price, fallback } = priceFor(id);
    if (fallback) missing.push(id);
    partial += qty * price;
  }
  if (!Number.isFinite(partial) || partial > Number.MAX_SAFE_INTEGER) throw Error('priceOverflow');
  return { value: partial, partial, missing };
}
export function valueRewards(result, prices = {}, priceFor) {
  if (!result) return result;
  const normal = valueItems(result.normalItems, prices, priceFor),
    rare = valueItems(result.rareItems, prices, priceFor);
  const extra = valueItems(result.extraItems ?? {}, prices, priceFor);
  const totalIncome =
    normal.value === null || rare.value === null
      ? null
      : result.coins + normal.value + rare.value + extra.value;
  if (totalIncome !== null && (!Number.isFinite(totalIncome) || totalIncome > Number.MAX_SAFE_INTEGER))
    throw Error('priceOverflow');
  return {
    ...result,
    normalValue: normal.value,
    rareValue: rare.value,
    extraValue: extra.value,
    totalIncome,
    normalMissingPrices: normal.missing,
    rareMissingPrices: rare.missing,
    extraMissingPrices: extra.missing,
    missingPrices: [...normal.missing, ...rare.missing, ...extra.missing],
  };
}

export function valueCombatRewards(result, prices = {}, valuation) {
  const valued = valueRewards(result, prices, valuation?.rewards);
  if (!valued) return valued;
  const food = valueItems(result.foodItems ?? {}, prices, valuation?.consumables);
  const potions = valueItems(result.potionItems ?? {}, prices, valuation?.consumables);
  const consumableCost = food.value + potions.value;
  if (!Number.isFinite(consumableCost) || consumableCost > Number.MAX_SAFE_INTEGER)
    throw Error('priceOverflow');
  const profit = valued.totalIncome - consumableCost;
  if (!Number.isFinite(profit) || Math.abs(profit) > Number.MAX_SAFE_INTEGER) throw Error('priceOverflow');
  return {
    ...valued,
    consumableCost,
    consumableMissingPrices: [...food.missing, ...potions.missing],
    foodCost: food.value,
    potionCost: potions.value,
    foodMissingPrices: food.missing,
    potionMissingPrices: potions.missing,
    profitMissingPrices: [...valued.missingPrices, ...food.missing, ...potions.missing],
    profit,
  };
}
