import { craftingStorageKey, craftingDefaults, normalizeCrafting } from './crafting-model.js';
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function build(raw) {
  if (!record(raw) || !record(raw.levels) || !record(raw.gear)) throw Error('savedInvalid');
  return normalizeCrafting(raw);
}
export function saveCraftingConfig(storage, state) {
  storage.setItem(craftingStorageKey, JSON.stringify({ version: 1, build: normalizeCrafting(state) }));
}
export function loadCraftingConfig(storage) {
  const saved = storage.getItem(craftingStorageKey);
  if (saved === null) return craftingDefaults();
  const raw = JSON.parse(saved);
  if (raw?.version !== 1) throw Error('savedInvalid');
  return build(raw.build);
}
export function resetCraftingConfig(storage) {
  storage.removeItem(craftingStorageKey);
}
