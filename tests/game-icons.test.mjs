import { skills } from '../src/shared/combat/model.js';
import { campSkills } from '../src/pages/dungeon/dungeon-model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameIcon } from '../src/components/game-icon.js';
import { createHash } from 'node:crypto';
import { iconSide, iconIndex, iconSourceHash, iconImageHash } from '../src/core/game-icon-index.js';
import { items, monsters, withRarity } from '../src/upstream.js';
import { craftingJobs, craftingSkills, craftingTiers } from '../src/shared/work/crafting-model.js';
import { gatheringJobs, gatheringSkills } from '../src/shared/work/gathering-model.js';

test('game atlas covers all task names, output rarities and skill buttons', () => {
  const keys = new Set([
    'combat',
    'enhancing',
    ...items.map(({ id }) => 'item-' + id),
    ...skills,
    ...gatheringSkills,
    ...craftingSkills,
    ...campSkills,
    ...monsters.map(({ id }) => 'enemy-' + id),
    ...gatheringJobs.map(({ id }) => 'gather-' + id),
    ...craftingJobs.flatMap((job) =>
      craftingTiers(job).map((tier) => 'item-' + withRarity(job.output.itemId, tier)),
    ),
  ]);
  assert.deepEqual(new Set(Object.keys(iconIndex)), keys);
  const png = readFileSync(new URL('../src/assets/game-icons.png', import.meta.url));
  const manifest = JSON.parse(readFileSync(new URL('../vendor/manifest.json', import.meta.url), 'utf8'));
  assert.equal(iconSourceHash, manifest.sha256);
  assert.equal(iconImageHash, createHash('sha256').update(png).digest('hex'));
  assert.equal(png.readUInt32BE(16), iconSide * 18);
  assert.equal(png.readUInt32BE(20), iconSide * 18);
  for (const key of keys) {
    assert.ok(iconIndex[key] >= 0 && iconIndex[key] < iconSide ** 2, key);
    assert.match(gameIcon(key), /aria-hidden="true"/, key);
  }
  assert.equal(gameIcon('missing'), '');
});
