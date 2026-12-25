export const snapshotVersion = 1;
export const maxCompressedBytes = 128 * 1024;
export const maxJsonBytes = 512 * 1024;

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const tick = (value) => Number.isSafeInteger(value) && value >= 0;
const boolean = (value) => typeof value === 'boolean';
const playerFields = {
  id: (value) => tick(value) && value > 0,
  name: (value) =>
    typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9 '-]{0,23}$/.test(value) && value === value.trim(),
  ironman: boolean,
  lastTick: tick,
  skills: record,
  equipment: record,
  masteries: record,
  masteryPage: tick,
  masterySkills: record,
  masteryAway: record,
  house: record,
  houseFurniture: record,
  perks: record,
  guildBonus: Number.isFinite,
  foodItemId: (value) => value === null || Number.isSafeInteger(value),
  eatAt: Number.isFinite,
  foodMaxTier: Number.isSafeInteger,
  foodPerTrip: Number.isSafeInteger,
  brews: record,
  brewTier: record,
  brewBuckets: record,
  bank: record,
  bankLocked: Array.isArray,
  lockedUsable: boolean,
};
const rootFields = {
  version: (value) => value === 2,
  capturedAt: (value) => tick(value) && value > 0 && value <= Date.now() + 60000,
  guild: (value) => value === null || record(value),
  worldTick: tick,
  worldBuffs: Array.isArray,
  worldBuffsVersion: tick,
  player: record,
};

function pick(source, fields) {
  return Object.fromEntries(
    Object.keys(fields)
      .filter((key) => Object.hasOwn(source, key))
      .map((key) => [key, source[key]]),
  );
}

// Retain selected subtrees verbatim, including raw XP and empty slots.
export function filterSnapshot(snapshot) {
  return { ...pick(snapshot, rootFields), player: pick(snapshot.player, playerFields) };
}

function matches(value, fields) {
  return Object.keys(value).every((key) => Object.hasOwn(fields, key) && fields[key](value[key]));
}

export function validSnapshot(data) {
  return (
    record(data) &&
    data.version === 2 &&
    Object.hasOwn(data, 'capturedAt') &&
    record(data.player) &&
    ['id', 'name', 'lastTick', 'skills', 'equipment'].every((key) => Object.hasOwn(data.player, key)) &&
    matches(data, rootFields) &&
    matches(data.player, playerFields)
  );
}
