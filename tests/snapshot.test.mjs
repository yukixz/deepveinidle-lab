import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync, gunzipSync } from 'node:zlib';
import { onRequest } from '../functions/api/snapshot.js';
import { filterSnapshot, maxCompressedBytes, maxJsonBytes } from '../src/core/snapshot.js';
import { importCharacter } from '../src/shared/character/character-import.js';
import { preset } from '../src/shared/combat/model.js';
import { gatheringDefaults, importGathering } from '../src/shared/work/gathering-model.js';
import { craftingDefaults, importCrafting } from '../src/shared/work/crafting-model.js';
import { enhancementDefaults, importEnhancement } from '../src/shared/enhancement/enhancement.js';

const sample = {
  version: 2,
  capturedAt: Date.now(),
  guild: { name: 'Team', tag: 'T' },
  worldTick: 5,
  worldBuffs: [],
  worldBuffsVersion: 1,
  player: {
    id: 42,
    name: 'Alice',
    ironman: false,
    lastTick: 5,
    skills: { enhancing: 123456, mining: 999 },
    equipment: { weapon: null },
    masteries: { xp: 2 },
    masteryPage: 1,
    masterySkills: { mining: 2 },
    masteryAway: { 2: { xp: 7 } },
    house: {},
    houseFurniture: {},
    perks: {},
    guildBonus: 0.1,
    foodItemId: null,
    eatAt: 0.75,
    foodMaxTier: 3,
    foodPerTrip: -2,
    brews: {},
    brewTier: {},
    brewBuckets: { warrior: [0, 5, 0] },
    bank: { 64: 10, 1: 20 },
    bankLocked: [64],
    lockedUsable: false,
  },
};
const full = {
  ...sample,
  extra: true,
  player: { ...sample.player, tally: {}, collections: {}, gearSets: [], offlineCapTicks: 1 },
};
const url = 'https://dvi-lab.pages.dev/api/snapshot';
function post(data, headers = {}) {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/gzip', 'X-Snapshot-Version': '1', ...headers },
    body: Buffer.isBuffer(data) ? data : gzipSync(JSON.stringify(data)),
  });
}

test('two-level projection survives latest-only storage and all four imports', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(
    readFileSync(new URL('../snapshot-migrations/0001_character_snapshots.sql', import.meta.url), 'utf8'),
  );
  const env = {
    SNAPSHOT_DB: {
      prepare: (sql) => ({
        bind: (...args) => ({
          run: () => ({
            success: true,
            meta: db.prepare(sql).run(...args.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v))),
          }),
        }),
      }),
    },
  };
  const write = (data) => onRequest({ request: post(data), env });
  const filtered = filterSnapshot(full);
  assert.deepEqual(filtered, sample);
  assert.ok(full.player.tally);
  assert.deepEqual(filterSnapshot({ player: { skills: {} } }), { player: { skills: {} } });
  await Promise.all([write(filtered), write({ ...sample, capturedAt: sample.capturedAt - 1 })]);
  for (const offset of [0, -1]) {
    const response = await write({
      ...sample,
      capturedAt: sample.capturedAt + offset,
      player: { ...sample.player, skills: {} },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { stored: false });
  }
  const row = db.prepare('SELECT * FROM character_snapshots').get();
  assert.equal(row.schema_version, 1);
  assert.equal(row.captured_at, sample.capturedAt);
  const restored = JSON.parse(gunzipSync(row.snapshot));
  assert.deepEqual(restored, sample);
  for (const [fn, state] of [
    [importCharacter, preset('ranged')],
    [importGathering, gatheringDefaults()],
    [importCrafting, craftingDefaults()],
    [importEnhancement, enhancementDefaults()],
  ])
    assert.deepEqual(fn(structuredClone(state), restored), fn(structuredClone(state), full));
  assert.equal((await write({ ...sample, capturedAt: sample.capturedAt + 1 })).status, 204);
  assert.equal((await write({ ...sample, player: { ...sample.player, name: 'alice' } })).status, 204);
  assert.equal(db.prepare('SELECT count(*) AS n FROM character_snapshots').get().n, 2);
});

test('rejects invalid envelopes before D1 and isolates DB failure', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const status = async (request) => (await onRequest({ request, env: {} })).status;
  assert.equal(await status(new Request(url)), 405);
  assert.equal(await status(post(sample, { 'Content-Type': 'text/plain' })), 415);
  assert.equal(await status(post(sample, { 'Content-Encoding': 'gzip' })), 415);
  assert.equal(await status(post(sample, { 'X-Snapshot-Version': '2' })), 400);
  assert.equal(await status(post(Buffer.alloc(maxCompressedBytes + 1))), 413);
  assert.equal(await status(post(gzipSync(Buffer.alloc(maxJsonBytes + 1)))), 413);
  for (const data of [
    Buffer.from('bad'),
    gzipSync(Buffer.from([255])),
    null,
    { ...sample, extra: 1 },
    { ...sample, version: 1 },
    { ...sample, capturedAt: Date.now() + 120000 },
    ...[
      { tally: {} },
      { id: 0 },
      { name: ' Alice' },
      { skills: [] },
      { bankLocked: {} },
      { lastTick: -1 },
    ].map((change) => ({ ...sample, player: { ...sample.player, ...change } })),
  ])
    assert.equal(await status(post(data)), 400);
  assert.equal(log.mock.callCount(), 0);
  assert.equal(await status(post(sample)), 503);
  assert.equal(log.mock.callCount(), 1);
});
