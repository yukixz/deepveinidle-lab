import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function clientVersion(source, release, locale) {
  if (release) {
    assert.ok(release.env === 'live', 'Missing client changelog');
    assert.match(release.commit, /^[a-f0-9]{9}$/);
    assert.ok(source.includes('="' + release.commit + '"'), 'Client commit mismatch');
    const subjectMatch = release.subject?.match(/^Changelog (1\.0\.(\d+)):/);
    const branchMatch = release.branch?.match(/^release-(\d+)$/);
    if (subjectMatch || branchMatch) {
      assert.ok(
        subjectMatch && branchMatch && subjectMatch[2] === branchMatch[1] && release.dirty === false,
        'Missing client changelog',
      );
      return subjectMatch[1];
    }
    if (typeof locale === 'string') {
      let best = null;
      for (const m of locale.matchAll(/"Deep Vein (1\.0\.(\d+))\b/g)) {
        const num = Number(m[2]);
        if (!best || num > best.num) best = { version: m[1], num };
      }
      if (best) return best.version;
    }
    assert.fail('Missing client changelog');
  }
  const latest = source.match(/\[\{version:"([^"]+)",date:"[0-9-]+",title:"Deep Vein /);
  assert.ok(latest, 'Missing client changelog');
  return latest[1];
}

export function checkClientVersion(source, version, release, locale) {
  assert.equal(clientVersion(source, release, locale), version, 'Client changelog version mismatch');
}

function catalog(name, rows, valid, key = 'id') {
  assert.ok(Array.isArray(rows) && rows.length, `Empty or missing ${name}`);
  const ids = new Set();
  for (const row of rows) {
    const id = row?.[key];
    assert.ok(id != null && valid(row), `Invalid ${name} entry: ${id}`);
    assert.ok(!ids.has(id), `Duplicate ${name} ID: ${id}`);
    ids.add(id);
  }
  return ids;
}

// Fixed examples must not derive their expected values from the candidate mappings.
export function validateUpstream(game) {
  const ids = catalog(
    'items',
    game.items,
    (r) => Number.isInteger(r.id) && r.name && typeof r.stackable === 'boolean',
  );
  catalog('monsters', game.monsters, (r) => r.hp > 0 && r.speed > 0 && r.level > 0 && Array.isArray(r.gold));
  catalog('equipment', game.equipment, (r) => ids.has(r.itemId) && r.slot && r.levelReq > 0, 'itemId');
  catalog(
    'recipes',
    game.recipes,
    (r) => r.skill && Array.isArray(r.inputs) && ids.has(r.output?.itemId) && r.output.qty > 0,
  );
  catalog(
    'masteries',
    game.masteries,
    (r) => typeof r.id === 'string' && r.maxRanks > 0 && r.maxRanks <= game.masteryRankLimit,
  );

  assert.equal(game.masteryRankCost(5), 48, 'masteryRankCost');
  assert.equal(game.masteryTotalCost(5), 220, 'masteryTotalCost');
  assert.equal(game.item(110).id, 110, 'item lookup');
  assert.equal(game.gear(110).slot, 'weapon', 'gear lookup');
  assert.equal(game.levelXp(10), 1478, 'levelXp(10)');
  assert.equal(game.level(1477), 9, 'level below threshold');
  assert.equal(game.level(1478), 10, 'level at threshold');

  // Legendary shortbow +7 must keep both modifiers through the upgrade.
  assert.equal(game.withRarity(145, 4), 4145, 'withRarity');
  assert.equal(game.encode(4145, 7), 74145, 'encode');
  assert.equal(game.baseItemId(74145), 145, 'baseItemId');
  assert.equal(game.itemTier(74145), 4, 'itemTier');
  assert.equal(game.itemEnhancement(74145), 7, 'itemEnhancement');
  assert.equal(game.itemEnhancementLimit(110), 20, 'itemEnhancementLimit');
  const player = game.createPlayer(1, '', 0, 0, 0);
  assert.equal(game.enhanceChance(player, 19), 0.2, 'enhanceChance for a new player');
  const job = game.upgradeRecipes.find((r) => r.to.includes(629));
  assert.ok(job, 'Missing upgrade recipe for 629');
  assert.equal(game.upgradeResult(job, 74145), 74629, 'upgradeResult');
  assert.deepEqual(game.upgradeMaterials(job, 74145).named, [{ itemId: 4251, qty: 1 }], 'upgradeMaterials');

  const feed = game.bossFeedRules,
    work = game.bossWorkTimeGame;
  assert.ok(
    feed.inventoryCapacity === game.packCapacity && typeof game.packCapacity === 'function',
    'bossFeedRules.inventoryCapacity',
  );
  assert.ok(feed.rawBosses === work.bosses && work.bosses.length, 'boss catalog');
  for (const key of ['items', 'recipes', 'levelXp', 'upgradeMaterials']) {
    assert.ok(work[key] === game[key], 'bossWorkTimeGame.' + key);
  }

  assert.equal(game.isDungeonKey(game.dungeonChestRules.keyId), true, 'dungeonChestRules.keyId');
  const rules = game.dungeonConfigRules;
  assert.ok(rules.signature.every > 0 && rules.signature.perFire > 0, 'dungeonConfigRules.signature');
  assert.ok(Array.isArray(rules.wellFed) && rules.wellFed.length === 5, 'dungeonConfigRules.wellFed');
  for (const key of ['sunder', 'blinding', 'drowse', 'culling']) {
    assert.ok(rules.dust[key] > 0 && rules.dust[key] < 1, 'dungeonConfigRules.dust.' + key);
  }
  assert.equal(rules.wardRecovery, 0.1, 'dungeonConfigRules.wardRecovery');
  assert.equal(rules.balmAccuracy, 1.1, 'dungeonConfigRules.balmAccuracy');
  assert.equal(rules.tonicDamageTaken, 0.9, 'dungeonConfigRules.tonicDamageTaken');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const game = await import('data:text/javascript;base64,' + readFileSync(0).toString('base64'));
    validateUpstream(game);
    console.log('PASS');
  } catch (error) {
    // Avoid dumping the full data URL in a stack trace.
    console.error(error.message);
    process.exitCode = 1;
  }
}
