import { baseItemId, itemTier } from '../../upstream.js';
import { itemCategory, priceCategories } from './item-prices.js';

const ranks = new Map(priceCategories.map(({ key }, index) => [key, index]));
const rank = (id) => ranks.get(itemCategory(id)) ?? ranks.size;

export function compareItems(a, b) {
  return rank(a) - rank(b) || baseItemId(a) - baseItemId(b) || itemTier(b) - itemTier(a) || a - b;
}

export function sortedItems(items) {
  return Object.entries(items).sort(([a], [b]) => compareItems(Number(a), Number(b)));
}
