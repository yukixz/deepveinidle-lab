import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as game from '../src/upstream.js';
import { createDungeonObservation } from '../scripts/dungeon-observation.mjs';
import { dungeonDustNote } from '../src/pages/dungeon/dungeon-config-effects.js';
import {
  dungeonChestExpectation,
  dungeonChestValuation,
  dungeonCostCategory,
  dungeonCostEstimate,
  dungeonDailyEstimate,
} from '../src/pages/dungeon/dungeon-economics.js';
import { dungeonObservationMarkup } from '../src/pages/dungeon/dungeon-results.js';
import { gearForStyle, selectStyle, slots } from '../src/shared/combat/model.js';
import {
  campSkillTypes,
  campSlots,
  createDungeonJob,
  dungeonEquipmentIssues,
  dungeonWorkerUrl,
  normalizeDungeon,
  resetDungeonMember,
} from '../src/pages/dungeon/dungeon-model.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../vendor/manifest.json', import.meta.url), 'utf8'));
const original = fs.readFileSync(new URL('../' + manifest.dungeonWorker.path, import.meta.url), 'utf8');
const observed = fs.readFileSync(dungeonWorkerUrl, 'utf8');

function runWorker(input, source, globals = {}) {
  return new Promise((resolve, reject) => {
    const reports = [];
    const self = {
      postMessage(report) {
        reports.push(structuredClone(report));
        if (report.done) resolve(reports);
      },
    };
    vm.runInNewContext(source, { self, setTimeout, Promise, ...globals });
    const capture = self.onmessage;
    try {
      capture({ data: structuredClone(input) });
    } catch (error) {
      reject(error);
    }
  });
}

async function compareWorkers(input) {
  const base = await runWorker(input, original);
  const reports = await runWorker(input, observed);
  assert.deepEqual(
    reports.map(({ observation, ...report }) => report),
    base,
  );
  return reports.at(-1);
}

test('five dungeon profiles stay independent and camp skills form a deduplicated union', () => {
  const state = normalizeDungeon();
  assert.deepEqual(
    state.members.map(({ role, path }) => path ?? role),
    ['front', 'back', 'back', 'quartermaster', 'smith'],
  );
  const chef = state.members[3];
  const rod = game.tools.find(({ slot }) => slot === 'rod').itemId;
  chef.build.gear.rod = { id: rod, tier: 2, plus: 3 };
  chef.build.levels.fishing = 99;
  chef.path = 'herbalist';
  const restored = normalizeDungeon(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(campSkillTypes('herbalist'), ['farming', 'herblore']);
  assert.deepEqual(campSkillTypes('alchemist'), ['alchemy']);
  assert.equal(campSlots('alchemist').filter((slot) => slot === 'flask').length, 1);
  assert.equal(createDungeonJob(restored).members[3].p.equipment.rod, null);
  restored.members[3].path = 'quartermaster';
  const member = createDungeonJob(restored).members[3].p;
  assert.equal(member.equipment.rod, game.encode(game.withRarity(rod, 2), 3));
  assert.equal(member.skills.fishing, game.levelXp(99));
  assert.equal(restored.members[4].build.levels.fishing, 1);
  restored.members[3] = resetDungeonMember('camp', 'quartermaster');
  assert.equal(restored.members[3].build.levels.fishing, 1);
  assert.equal(restored.members[4].path, 'smith');
  restored.members[3].path = 'smith';
  assert.throws(() => createDungeonJob(restored), /duplicateCampPath/);
});

test('dungeon consumable defaults apply to new and reset profiles while saved choices survive', () => {
  const state = normalizeDungeon();
  const fighterSettings = ({ foodMaxTier, build: { fed, rooted } }) => [foodMaxTier, fed, rooted];
  const assertDefaults = ({ members }) => {
    for (const fighter of members.slice(0, 3)) assert.deepEqual(fighterSettings(fighter), [4, true, true]);
    for (const camp of members.slice(3)) assert.equal(camp.build.blessing, true);
  };
  assertDefaults(state);
  const [fighter, , , camp] = state.members;
  fighter.foodMaxTier = 1;
  Object.assign(fighter.build, { fed: false, rooted: false });
  camp.build.blessing = false;
  const saved = normalizeDungeon(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(fighterSettings(saved.members[0]), [1, false, false]);
  assert.equal(saved.members[3].build.blessing, false);
  state.members = state.members.map(({ role, path }) => resetDungeonMember(role, path));
  assertDefaults(normalizeDungeon(state));
});

test('dungeon run counts default to 100 and accept any integer from 1 through 10000', () => {
  assert.equal(normalizeDungeon().runs, 100);
  for (const runs of [1, 10, 25, 50, 73, 100, 10000]) assert.equal(createDungeonJob({ runs }).runs, runs);
  for (const runs of [0, -1, 10001, 1.5, NaN, '50']) assert.equal(normalizeDungeon({ runs }).runs, 100);
});

test('shared dungeon world rarity uses the native camp rarity calculation for both members', async () => {
  const state = normalizeDungeon({ runs: 1, worldRarity: 50.25 });
  for (const member of state.members.slice(3)) member.build.blessing = false;
  const input = createDungeonJob(JSON.parse(JSON.stringify(state)));
  const neutral = createDungeonJob({ ...state, worldRarity: 0 });
  assert.deepEqual(neutral.windows, []);
  const [window] = input.windows;
  assert.equal(window.fromTick, input.tick);
  assert.equal(window.rarityMult, 1.5025);
  assert.equal(window.xpMult, 1);

  const nativeContext = 'pH(e.members,wH,e.level';
  const nativeEntry = 'BD(l,r,o,s),l.run.seed=kH(i);';
  const observedEntry = 'l.run.seed=batchSeed===0?nativeSeed:Z(nativeSeed,batchSeed,gH);';
  assert.ok(
    original.includes(nativeContext) && original.includes(nativeEntry) && observed.includes(observedEntry),
  );
  const nativeWithWindow = original
    .replace(nativeContext, 'pH(e.members,{...wH,windows:e.windows},e.level')
    .replace(nativeEntry, nativeEntry + 'checkCamp(l.members);');
  const observedWithCheck = observed.replace(observedEntry, observedEntry + 'checkCamp(l.members);');
  const campStats = [];
  const globals = {
    checkCamp(members) {
      campStats.push(Array.from(members.slice(3), ({ camp: { every, lift } }) => ({ every, lift })));
    },
  };
  await runWorker(neutral, nativeWithWindow, globals);
  const expected = await runWorker(input, nativeWithWindow, globals);
  const actual = await runWorker(input, observedWithCheck, globals);
  assert.deepEqual(
    actual.map(({ observation, ...report }) => report),
    expected,
  );
  assert.equal(campStats.length, 3);
  assert.deepEqual(campStats[2], campStats[1]);
  assert.deepEqual(
    campStats[1],
    campStats[0].map(({ every }) => ({ every, lift: window.rarityMult })),
  );
});

test('native Worker receives five valid seats and reports deterministic wipes and full clears', async () => {
  const state = normalizeDungeon({ runs: 10 });
  for (const member of state.members.slice(0, 3)) {
    member.foodMaxTier = 1;
    Object.assign(member.build, { fed: false, rooted: false });
  }
  for (const member of state.members.slice(3)) member.build.blessing = false;
  const input = createDungeonJob(state);
  const { tally: initial, observation } = await compareWorkers(input);
  assert.equal(
    observation.failures.reduce((count, row) => count + row.count, 0),
    10,
  );
  assert.equal(observation.failures.length, 1);
  assert.ok(observation.failures.every((row) => row.reason === 'allFightersDown' && row.level === 1));
  assert.ok(
    observation.failures.every(
      ({ firstDownCounts, count }) => Object.values(firstDownCounts).reduce((sum, n) => sum + n, 0) === count,
    ),
  );
  assert.ok(Object.values(observation.members).some((member) => member.taken > 0));
  assert.ok(observation.elapsedTicks >= observation.fightTicks);
  assert.ok(Object.values(observation.members).some(({ attempts, hits }) => attempts > hits && hits > 0));
  assert.ok(
    Object.values(observation.members).every(
      (member) => member.entryFee === game.dungeonZones[0].fee * initial.runs,
    ),
  );
  const memberTotals = {};
  for (const { consumables } of Object.values(observation.members)) {
    for (const [id, qty] of Object.entries(consumables)) memberTotals[id] = (memberTotals[id] ?? 0) + qty;
  }
  assert.deepEqual(memberTotals, observation.consumables);
  assert.equal(observation.relics, 0);
  assert.deepEqual(initial, {
    runs: 10,
    cleared: 0,
    wipes: { 1: 10 },
    chests: 0,
    seats: 50,
    clearTicks: 0,
    cycleTicks: 2406,
  });
  assert.deepEqual(game.summarizeDungeon(initial), {
    runs: 10,
    pct: 0,
    plus: 28,
    wipeLevel: 1,
    chestsPer: 0,
    clearTicks: null,
    chestsPerHour: 0,
  });

  for (const [i, style] of ['melee', 'ranged', 'magic'].entries()) {
    const member = state.members[i],
      build = (member.build = selectStyle(member.build, style));
    for (const skill of Object.keys(build.levels)) build.levels[skill] = game.maxLevel;
    for (const mastery of ['maxhit', 'accuracy', 'hp']) build.masteries[mastery] = game.masteryRankLimit;
    for (const slot of slots) {
      const item = gearForStyle(slot, style)
        .filter((x) => !game.unfinishedGear(x.itemId))
        .sort((a, b) => b.levelReq - a.levelReq || (b.strength ?? 0) - (a.strength ?? 0))[0];
      if (item) build.gear[slot] = { id: item.itemId, tier: 4, plus: game.itemEnhancementLimit(item.itemId) };
    }
    member.food = { id: 67, tier: 4 };
    member.supply[1] = 4;
    member.zonePotion[1] = true;
    member.dust = ['sunder', 'blinding', 'drowse'][i];
    for (const kind of game.dungeonBrewKinds) build.brews[kind] = 4;
  }
  for (const member of state.members.slice(3)) {
    for (const skill of Object.keys(member.build.levels)) member.build.levels[skill] = 120;
    member.food = { id: 67, tier: 4 };
  }
  const full = createDungeonJob(state);
  assert.deepEqual(
    full.members.map(({ p }) => p.id),
    [1, 2, 3, 4, 5],
  );
  assert.equal(full.members[0].p.bank[game.dungeonZones[0].potion], 10000);
  assert.equal(full.members[0].p.depths.supplies.length, 1);
  assert.equal(dungeonCostCategory(full.members[0].p.depths.supplies[0]), 'supply');
  for (const { potion } of game.dungeonZones) assert.equal(dungeonCostCategory(potion), 'supply');
  for (const dust of Object.values(game.dungeonDust)) assert.equal(dungeonCostCategory(dust), 'supply');
  assert.equal(dungeonCostCategory(game.withRarity(221, 2)), 'potion');
  assert.equal(dungeonCostCategory(game.withRarity(67, 4)), 'food');
  assert.equal(full.members[0].p.depths.dust, 'sunder');
  assert.ok(full.members[3].p.bank[game.withRarity(67, 4)] > 0);
  const completed = await compareWorkers(full);
  for (const { itemId, kind } of game.potions.filter(({ kind }) => game.dungeonBrewKinds.includes(kind))) {
    const id = game.withRarity(itemId, 4);
    assert.ok(completed.observation.consumables[id] >= 30, kind);
    for (const member of [1, 2, 3]) {
      assert.equal(
        completed.observation.members[member].brewTicks[id],
        completed.observation.elapsedTicks,
        kind,
      );
    }
  }
  assert.equal(completed.observation.consumables[game.dungeonZones[0].potion], 30);
  assert.equal(completed.observation.consumables[game.dungeonDust.sunder], 100);
  const fighters = full.members.slice(0, 3);
  for (const { p } of fighters) {
    const { attempts, hits } = completed.observation.members[p.id];
    assert.ok(attempts >= hits && hits > 0);
  }
  assert.ok(fighters.some(({ p }) => completed.observation.members[p.id].supplyTriggers > 0));
  for (const { p } of fighters) {
    const { supplyTriggers, supplyUsed } = completed.observation.members[p.id];
    assert.equal(supplyUsed, supplyTriggers);
    assert.equal(supplyUsed, completed.observation.consumables[p.depths.supplies[0]] ?? 0);
  }

  const forceSaving = (source) =>
    source.replace('c>0&&ie(sy^e.id^(e.run?.start??0),t.id,l.landed)<c', 'true');
  assert.notEqual(forceSaving(observed), observed);
  const saved = await runWorker(full, forceSaving(observed));
  assert.deepEqual(
    saved.map(({ observation, ...report }) => report),
    await runWorker(full, forceSaving(original)),
  );
  const savedStats = saved.at(-1).observation;
  assert.ok(fighters.some(({ p }) => savedStats.members[p.id].supplyTriggers > 0));
  for (const { p } of fighters) {
    assert.equal(savedStats.members[p.id].supplyUsed, 0);
    assert.equal(savedStats.consumables[p.depths.supplies[0]], undefined);
  }
  assert.ok(completed.observation.consumables[game.withRarity(67, 4)] > 0);
  assert.deepEqual(completed.observation.failures, []);
  assert.equal(completed.observation.relics, 10 * 5 * 12);
  const stopAfterFirstLevel = 'Kb(l,n),e.foeHp=0;';
  assert.ok(observed.includes(stopAfterFirstLevel));
  const [partial] = await runWorker(
    { ...full, runs: 1 },
    observed.replace(stopAfterFirstLevel, stopAfterFirstLevel + 'rl(e,n,o,!1);return;'),
  );
  assert.deepEqual(partial.tally.wipes, { 2: 1 });
  assert.equal(partial.observation.relics, 5);
  assert.deepEqual(partial.observation.levelTicks, []);
  const { levelTicks } = completed.observation;
  assert.equal(levelTicks.length, 10);
  assert.ok(levelTicks.every((value) => value > 0));
  assert.equal(
    levelTicks.reduce((a, b) => a + b),
    completed.tally.clearTicks,
  );
  const markup = dungeonObservationMarkup(
    completed.observation,
    [],
    'zh',
    game.dungeonZones[0],
    completed.tally,
  );
  assert.match(markup, /分层耗时.*平均通关时间.*耗时占比.*%/s);
  assert.match(
    dungeonObservationMarkup(partial.observation, [], 'en', game.dungeonZones[0], partial.tally),
    /No clears/,
  );
  assert.ok(Object.values(completed.observation.members).some((member) => member.dealt > 0));
  const culling = normalizeDungeon(JSON.parse(JSON.stringify(state)));
  culling.runs = 1;
  culling.members[3].dust = 'culling';
  const { observation: cullingUse } = await compareWorkers(createDungeonJob(culling));
  assert.equal(cullingUse.members[4].consumables[game.dungeonDust.culling], 10);
  assert.match(dungeonDustNote('culling', 'zh'), /≤ 8(?:\.0)?% 时斩杀/);
  assert.match(dungeonDustNote('blinding', 'en'), /25(?:\.0)?%.*stacks with Thief/);
  for (const id of [4, 5]) {
    const { effective, activeTicks } = completed.observation.members[id];
    assert.ok(effective > 0);
    assert.ok(activeTicks > 0 && activeTicks <= completed.observation.fightTicks);
  }
  const summary = game.summarizeDungeon(completed.tally);
  assert.deepEqual(
    { ...summary, chestsPer: Number(summary.chestsPer.toFixed(2)) },
    {
      runs: 10,
      pct: 100,
      plus: 28,
      wipeLevel: null,
      chestsPer: 2.62,
      clearTicks: 809.6,
      chestsPerHour:
        (summary.chestsPer * summary.runs) / ((completed.tally.cycleTicks * game.tickMs) / 3600000),
    },
  );
});

test('original dungeon entry drinks all selected qualities and applies camp buffs and food rules', async () => {
  const entry = 'BD(l,r,o,s),l.run.seed=kH(i);';
  assert.ok(original.includes(entry));
  const instrumented = original.replace(
    entry,
    entry + 'checkEntry(l,{campLift:Ja,save:UD,topUp:ry,countFood:$D,foodContext:Ht});',
  );
  const reported = new Set();
  for (let tier = 0; tier <= 4; tier++) {
    const state = normalizeDungeon({ runs: 1 });
    const [fighter, , , skiller, secondSkiller] = state.members;
    fighter.food = { id: 67, tier: 0 };
    fighter.foodMaxTier = tier;
    fighter.foodKeepFree = 4;
    fighter.zonePotion = { 1: true, 2: true, 3: true };
    for (const kind of game.dungeonBrewKinds) fighter.build.brews[kind] = tier;
    skiller.food = { id: 67, tier: 4 };
    skiller.foodKeepFree = 2;
    skiller.dust = 'sunder';
    secondSkiller.dust = tier === 4 ? 'culling' : 'sunder';
    skiller.build.gear.earring = { id: game.earringIds.warden, tier: 0, plus: 5 };
    skiller.build.brews.hunter = 4;
    skiller.build.blessing = true;
    await runWorker(createDungeonJob(state), instrumented, {
      checkEntry(party, api) {
        reported.add(tier);
        const [front, , , camp, secondCamp] = party.members;
        for (const kind of game.dungeonBrewKinds) {
          assert.ok(front.p.brews[kind] > front.p.lastTick);
          assert.equal(front.p.brewTier[kind], tier);
        }
        assert.equal(front.potions, 7);
        assert.ok(api.save(party) > 0);
        const dust = game.dungeonDust.sunder;
        assert.equal(camp.p.bank[dust], camp.bank0[dust] - 1);
        assert.ok(party.dusts.on.includes('sunder'));
        const secondDust = game.dungeonDust[secondSkiller.dust];
        assert.equal(secondCamp.p.bank[secondDust], secondCamp.bank0[secondDust] - (tier === 4 ? 1 : 0));
        assert.equal(party.dusts.on.includes('culling'), tier === 4);
        const context = { ...game.createContext(game.world, 0), hypothetical: true },
          tick = game.predictionStartTick;
        const unbuffed = api.campLift({ ...camp.p, brews: {} }, context, tick, 'fishing');
        const withoutBlessing = api.campLift(
          { ...camp.p, brews: { hunter: camp.p.brews.hunter } },
          context,
          tick,
          'fishing',
        );
        assert.ok(withoutBlessing > unbuffed && camp.camp.lift > withoutBlessing);
        assert.equal(front.p.pack.length, game.packCapacity(front.p) - 4);
        assert.equal(camp.p.pack.length, game.packCapacity(camp.p) - 2);
        front.p.pack.splice(0);
        api.foodContext(front.p, () => {
          api.topUp(party, front, []);
          assert.equal(api.countFood(front.p), tier === 4 ? 10 : 0);
        });
      },
    });
  }
  assert.equal(reported.size, 5);
});

test('dungeon food buffs start independently and use original party effects', async () => {
  const state = normalizeDungeon({ runs: 1 });
  const [crop, fish, noFood] = state.members;
  crop.food = { id: 170, tier: 2 };
  Object.assign(crop.build, { fed: true, rooted: true });
  fish.food = { id: 64, tier: 3 };
  Object.assign(fish.build, { fed: false, rooted: false });
  noFood.food = null;
  Object.assign(noFood.build, { fed: true, rooted: false });
  const job = createDungeonJob(normalizeDungeon(JSON.parse(JSON.stringify(state))));
  assert.deepEqual(
    job.members.slice(0, 3).map(({ p }) => Object.keys(p.brews)),
    [['fed', 'rooted'], [], ['fed']],
  );
  const entry = 'BD(l,r,o,s),l.run.seed=kH(i);';
  assert.ok(original.includes(entry));
  let effects;
  await runWorker(job, original.replace(entry, entry + 'readFoodBuffs(l,o,Xv,eS,$.wellFed);'), {
    readFoodBuffs(party, tick, root, fed, multipliers) {
      effects = Array.from(party.members.slice(0, 3), ({ p, fed: tier }) => [
        fed(p, tick, multipliers[tier]),
        root(p, tick),
        fed(p, tick + 2e6, multipliers[tier]),
        root(p, tick + 2e6),
      ]);
    },
  });
  assert.deepEqual(effects, [
    [0.2, 0.2, 0.2, 0.2],
    [0.25, 0, 0, 0],
    [0.15, 0, 0.15, 0],
  ]);
});

test('the current Worker derives the Quartermaster earring effect from synthetic camp equipment', async () => {
  const state = normalizeDungeon({ runs: 1 });
  state.members[3].build.gear.earring = { id: game.earringIds.quartermaster, tier: 4, plus: 25 };
  const equipped = createDungeonJob(state);
  state.members[3].build.gear.earring = { id: 0, tier: 0, plus: 0 };
  const bare = createDungeonJob(state);
  const entry = 'BD(l,r,o,s),l.run.seed=kH(i);',
    seen = [];
  assert.ok(original.includes(entry));
  const inspect = original.replace(entry, entry + 'readEar(l.members[3].camp);');
  const globals = {
    readEar(camp) {
      seen.push(camp.ear);
    },
  };
  await runWorker(bare, inspect, globals);
  await runWorker(equipped, inspect, globals);
  assert.equal(seen[0], undefined);
  assert.ok(seen[1] > 1);
  await compareWorkers(equipped);
});

test('dungeon entry rejects equipment requiring higher levels for fighters and current camp skills', () => {
  const state = normalizeDungeon();
  const fighter = state.members[0],
    smith = state.members[4];
  fighter.build.gear.body = { id: 919, tier: 0, plus: 0, relics: 1 };
  smith.build.gear.shield = { id: 721, tier: 0, plus: 0 };
  assert.deepEqual(dungeonEquipmentIssues(state), [
    { index: 0, id: 919, skill: 'melee', level: 99 },
    { index: 4, id: 721, skill: 'smithing', level: 85 },
  ]);
  assert.throws(() => createDungeonJob(state), /dungeonEquipmentLevel/);
  fighter.build.levels.melee = 99;
  smith.build.levels.smithing = 85;
  assert.equal(createDungeonJob(state).members.length, 5);
});

test('a dungeon seed reproduces a batch and changing it changes the simulated events', async () => {
  const state = normalizeDungeon({ runs: 10 });
  const baseline = await runWorker(createDungeonJob(state, { seed: 0 }), observed);
  const seeded = await runWorker(createDungeonJob(state, { seed: 125425 }), observed);
  const again = await runWorker(createDungeonJob(state, { job: 2, seed: 125425 }), observed);
  assert.deepEqual(
    again.map(({ job, ...report }) => report),
    seeded.map(({ job, ...report }) => report),
  );
  assert.notDeepEqual(seeded.at(-1).observation, baseline.at(-1).observation);
  assert.throws(() => createDungeonJob(state, { seed: 4294967296 }), /Invalid simulation seed/);
});

test('dungeon results show cumulative hit rates, damage per second and consumption differences', () => {
  const members = [
    { label: 'A', role: 'front' },
    { label: 'B', role: 'back' },
  ];
  const report = createDungeonObservation([{ p: { id: 1, depths: {} } }, { p: { id: 2, depths: {} } }]);
  report.begin();
  report.food(
    1,
    [
      { kind: 'ate', itemId: 64 },
      { kind: 'ate', itemId: 64, kept: true },
    ],
    0,
  );
  report.signatureSupply(1, 100, 0);
  report.food(2, [{ kind: 'ate', itemId: 64 }], 0);
  assert.ok(
    dungeonObservationMarkup(report.result(), members, 'zh').includes(
      '<td>后排</td><td>—</td><td>—</td><td>—</td>',
    ),
  );
  report.swing(1, 0);
  report.swing(2, 0);
  report.finish({}, 0, 0);
  report.begin();
  report.swing(1, 50);
  report.swing(1, 50);
  report.finish(
    { tally: { dealt: { 1: 100 }, taken: { 1: 25 }, fought: 2000 / game.tickMs } },
    2000 / game.tickMs,
    0,
  );
  const observation = report.result();
  const markup = dungeonObservationMarkup(observation, members, 'zh');
  assert.ok(markup.includes('<td>前排</td><td>66.67%</td><td>50</td><td>12.5</td>'));
  assert.ok(markup.includes('<td>后排</td><td>0.00%</td>'));
  assert.match(markup, /<th scope="col">食物消耗<\/th><th scope="col">补给消耗<\/th>/);
  assert.match(markup, /<td>1 \(-1\)<\/td><td>0 \(-1\)<\/td><\/tr>/);
  assert.match(markup, /<td>1<\/td><td>0<\/td><\/tr>/);
  assert.match(
    dungeonObservationMarkup(null, members, 'en'),
    /<th scope="col">Food used<\/th><th scope="col">Supplies used<\/th>/,
  );
});

test('dungeon camp results show effective share and temporary combat coverage', () => {
  const members = [
    { label: 'A', role: 'camp', path: 'smith', route: '铁匠' },
    { label: 'B', role: 'camp', path: 'alchemist', route: '炼金师' },
  ];
  const stats = { rolls: 4, effective: 3, activeTicks: 10, foodGiven: 0 };
  const observation = {
    fightTicks: 20,
    members: { 1: stats, 2: { ...stats, rolls: 0, effective: 0, activeTicks: 0 } },
  };
  const markup = dungeonObservationMarkup(observation, members, 'zh');
  assert.match(
    markup,
    /<th scope="col">有效次数<\/th><th scope="col">加成覆盖率<\/th><th scope="col">转交食物<\/th>/,
  );
  assert.doesNotMatch(markup, /常驻加成|有效次数\/分钟|有效比例/);
  assert.ok(markup.includes(`<td>3 (75%)</td><td>50%</td>`));
  assert.ok(markup.includes('<td>0</td><td>0</td><td>—</td>'));
  assert.ok(
    dungeonObservationMarkup({ ...observation, fightTicks: 0 }, members, 'zh').includes(
      '<td>3 (75%)</td><td>—</td>',
    ),
  );
  assert.match(dungeonObservationMarkup(null, members, 'en'), /<th scope="col">Buff uptime<\/th>/);
});

test('dungeon observations count actual consumption, accepted boosts and each first down on the failed level', () => {
  const job = createDungeonJob(
    normalizeDungeon({ members: [{}, {}, {}, { path: 'alchemist' }, { path: 'smith' }] }),
  );
  const report = createDungeonObservation(job.members);
  report.begin();
  report.food(1, [{ kind: 'ate', itemId: 64 }, { kind: 'hit' }], 0);
  report.events([
    { kind: 'campMade', id: 4, path: 'alchemist', did: 'boost' },
    { kind: 'campMade', id: 4, path: 'alchemist', did: 'wasted' },
    { kind: 'campMade', id: 5, path: 'smith', did: 'start' },
    { kind: 'campMade', id: 5, path: 'smith', did: 'refresh' },
    { kind: 'campMade', id: 5, path: 'smith', did: 'upgrade', r: 2, from: 1 },
    { kind: 'campMade', id: 5, path: 'smith', did: 'queued', r: 1, from: 1 },
    { kind: 'campMade', id: 5, path: 'smith', did: 'wasted' },
  ]);
  report.transferFood(5, 64, 3);
  report.food(1, [{ kind: 'ate', itemId: 64, kept: true }], 0, { 64: 3 });
  report.food(1, [{ kind: 'ate', itemId: 64 }], 0, { 64: 3 });
  report.coverage([{ path: 'smith', left: 1, then: { r: 1, left: 10 } }]);
  report.down(1, 3);
  report.down(2, 2);
  report.down(2, 1);
  report.fail('allFightersDown', 2);
  report.finish({ tally: { dealt: { 1: 90 }, taken: { 1: 10 }, fought: 40 } }, 75, 5);
  const first = structuredClone(report.result());
  assert.equal(first.members[1].meals, 3);
  assert.equal(first.members[1].foodUsed, 2);
  assert.deepEqual(first.members[1].consumables, { 64: 1 });
  assert.deepEqual(first.members[5].consumables, { 64: 3 });
  assert.deepEqual(first.consumables, { 64: 4 });
  assert.equal(first.members[4].rolls, 2);
  assert.equal(first.members[4].effective, 1);
  assert.equal(first.members[5].rolls, 5);
  assert.equal(first.members[5].effective, 4);
  assert.equal(first.members[5].activeTicks, 1);
  assert.equal(first.members[4].activeTicks, 0);
  assert.equal(first.members[5].foodGiven, 3);
  assert.deepEqual(first.failures[0].firstDownCounts, { 2: 1 });
  report.begin();
  report.coverage([{ path: 'smith', left: 10 }]);
  report.down(2, 3);
  report.fail('allFightersDown', 2);
  report.finish({ tally: { dealt: { 1: 10 }, taken: { 1: 12 }, fought: 20 } }, 40, 5);
  const final = report.result();
  assert.equal(final.members[1].dealt, 100);
  assert.equal(final.members[1].taken, 22);
  assert.equal(final.fightTicks, 60);
  assert.equal(final.members[5].activeTicks, 2);
  assert.equal(final.elapsedTicks, 115);
  assert.equal(final.relics, 10);
  assert.deepEqual(final.failures, [
    { reason: 'allFightersDown', level: 2, count: 2, firstDownCounts: { 2: 1, 3: 1 } },
  ]);
  report.begin();
  report.down(2, 2);
  report.fail('allFightersDown', 2);
  report.finish({}, 0, 0);
  report.begin();
  report.down(1, 1);
  report.fail('fightTimeout', 2);
  report.finish({}, 0, 0);
  report.begin();
  report.down(2, 1);
  report.finish({}, 0, 0);
  assert.deepEqual(report.result().failures, [
    { reason: 'allFightersDown', level: 2, count: 3, firstDownCounts: { 2: 2, 3: 1 } },
    { reason: 'fightTimeout', level: 2, count: 1, firstDownCounts: {} },
  ]);
});

test('the Worker charges both camp members for transferred food even when the native tick discards its events', async () => {
  const state = normalizeDungeon({ runs: 1 });
  for (const member of state.members.slice(0, 3)) {
    member.build.levels.hitpoints = 20;
    member.build.eatAt = 90;
    member.food = { id: 64, tier: 0 };
    member.foodKeepFree = 10;
  }
  for (const [index, member] of state.members.slice(3).entries()) member.food = { id: 67, tier: index + 3 };
  const input = createDungeonJob(state);
  const full = await compareWorkers(input);
  // Use the same throwaway event list as passive eating for this transfer-heavy fixture.
  const call = 'ry(e,A,o)';
  assert.ok(observed.includes(call));
  const [report] = await runWorker(input, observed.replace(call, 'ry(e,A,[])'));
  assert.deepEqual(report, full);
  const estimate = dungeonCostEstimate(report.tally, report.observation, state.members, () => ({
    price: 10,
    fallback: false,
  }));
  for (const index of [3, 4]) {
    const { foodGiven, consumables } = report.observation.members[index + 1];
    const id = game.withRarity(67, index);
    assert.ok(foodGiven > 0);
    assert.deepEqual(consumables, { [id]: foodGiven });
    assert.deepEqual(estimate.rows[index].items, [
      { id, quantity: foodGiven, estimated: false, price: 10, amount: foodGiven * 10 },
    ]);
  }
});

test('the original single-fight and total simulation limits report distinct failures', async () => {
  const input = createDungeonJob(normalizeDungeon({ runs: 10 }));
  for (const [from, to, reason] of [
    ['const ja=2400,hu', 'const ja=0,hu', 'fightTimeout'],
    ['u<o+2e6', 'u<o+2', 'simulationLimit'],
  ]) {
    assert.ok(observed.includes(from));
    const end = (await runWorker(input, observed.replace(from, to))).at(-1);
    assert.equal(
      end.observation.failures.reduce((count, row) => count + row.count, 0),
      10,
    );
    assert.ok(end.observation.failures.every((row) => row.reason === reason));
    assert.ok(end.observation.failures.every((row) => Object.keys(row.firstDownCounts).length === 0));
  }
});

test('dungeon team costs fold ordinary brews by duration and keep dungeon potions at full quantity', () => {
  const members = [{}, { campDrink: 221 }];
  const observation = {
    members: {
      1: {
        entryFee: 250000,
        consumables: { 64: 2, 67: 1, 912: 2, 2222: 2 },
        brewTicks: { 2222: game.brewDurationTicks / 4 },
      },
      2: { entryFee: 250000, consumables: { 100: 3 }, elapsedTicks: game.brewDurationTicks / 2 },
    },
  };
  const priceFor = (id) => ({ price: { 64: 10, 221: 20, 912: 100, 2222: 40 }[id] ?? 0, fallback: id === 67 });
  const estimate = dungeonCostEstimate({ runs: 1, cycleTicks: 3000 }, observation, members, priceFor);
  assert.equal(estimate.total, 500240);
  assert.deepEqual(
    estimate.rows.map((row) => row.total),
    [250230, 250010],
  );
  assert.equal(estimate.missing, true);
  assert.equal(estimate.rows[0].items[1].amount, null);
  assert.deepEqual(estimate.rows[0].items[2], {
    id: 912,
    quantity: 2,
    estimated: false,
    price: 100,
    amount: 200,
  });
  assert.deepEqual(estimate.rows[0].items[3], {
    id: 2222,
    quantity: 0.25,
    estimated: true,
    price: 40,
    amount: 10,
  });
  assert.equal(estimate.rows[1].items[0].price, 0);
  assert.deepEqual(estimate.rows[1].items[1], {
    id: 221,
    quantity: 0.5,
    estimated: true,
    price: 20,
    amount: 10,
  });
});

test('chest expectations use the zone jackpot, key odds, capped rolls and full gear quality IDs', () => {
  const [ossuary, tomb, frost] = game.dungeonZones;
  assert.equal(dungeonChestExpectation(ossuary, 0).coins, 18000 + 1000000 / 150);
  assert.equal(dungeonChestExpectation(tomb, 2).coins, 48000);
  assert.equal(dungeonChestExpectation(frost, 4).coins, 68000 + 4300000 / 150);
  for (const [tier, multiplier] of [1, 1.25, 2, 5, 10].entries()) {
    const { items, heartPity } = dungeonChestExpectation(ossuary, tier);
    const quantity = (id) => items.find((item) => item.id === id)?.quantity;
    assert.equal(quantity(850), 1.5);
    assert.equal(quantity(912), Math.min(1, multiplier / 8) * 1.5);
    assert.ok(Math.abs(quantity(915) - ((multiplier / 450) * 599) / 600) < 1e-12);
    assert.deepEqual(heartPity, { id: 915, quantity: 1 / 600 });
    assert.ok(Math.abs(quantity(game.withRarity(980, 4)) - ((multiplier / 200) * 0.005) / 11) < 1e-12);
    assert.ok(Math.abs(quantity(game.withRarity(989, 1)) - (multiplier / 400) * 0.78) < 1e-12);
    assert.equal(quantity(990), multiplier / 40);
    assert.ok(items.every(({ id }) => Number.isInteger(id) && id !== ossuary.pet));
  }
  for (const [index, zone] of game.dungeonZones.entries()) {
    const { items } = dungeonChestExpectation(zone, 0);
    for (const kind of ['scholar', 'harvester']) {
      const drops = items.filter(({ id }) => game.baseItemId(id) === game.earringIds[kind]);
      assert.deepEqual(
        drops.map(({ id }) => game.itemTier(id)),
        [1, 2, 3, 4].slice(0, index + 2),
      );
      assert.ok(Math.abs(drops.reduce((sum, { quantity }) => sum + quantity, 0) - 0.005 / 11) < 1e-12);
    }
    assert.ok(items.every(({ id }) => game.baseItemId(id) !== game.earringIds.steadfast));
  }
});

test('daily dungeon valuation separates clear relics and chest relics, includes keys, and traces missing prices', () => {
  const [zone] = game.dungeonZones;
  const tally = { cycleTicks: 21600000 / game.tickMs, chests: 2.5 },
    observation = { relics: 3 };
  const battle = {
    entryFee: 2000,
    supplies: 1000,
    missing: false,
    rows: [
      { total: 2200, missing: false },
      { total: 800, missing: false },
    ],
  };
  const used = [];
  const priceFor = (id, group) => {
    used.push([id, group]);
    return { price: { 909: 40, 850: 20, 912: 8 }[id] ?? 0, fallback: id === 915 };
  };
  const chest = dungeonChestValuation(zone, 0, priceFor);
  const daily = dungeonDailyEstimate(tally, observation, battle, zone, chest, priceFor);
  assert.equal(daily.chests, 10);
  assert.deepEqual(daily.keys, { id: 909, quantity: 10, price: 40, amount: 400 });
  assert.equal(daily.relics.quantity, 12);
  assert.equal(chest.items.find(({ id }) => id === 850).quantity, 1.5);
  assert.equal(daily.chestIncome, chest.dropIncome * daily.chests);
  assert.ok(chest.items.every(({ id }) => game.canTradeItem(id)));
  assert.equal(daily.cost, 12400);
  assert.ok(Math.abs(daily.income - 247221.6666666667) < 1e-8);
  assert.equal(daily.profit, daily.income - daily.cost);
  assert.equal(daily.incomeMissing, true);
  assert.equal(chest.heartPity.amount, null);
  assert.equal(daily.pityMissing, true);
  assert.deepEqual(
    daily.rows.map((row) => row.dungeonCost),
    [8800, 3200],
  );
  assert.deepEqual(
    daily.rows.map((row) => row.keyCost),
    [200, 200],
  );
  assert.equal(
    daily.rows.reduce((sum, row) => sum + row.dungeonCost + row.keyCost, 0),
    daily.cost,
  );
  for (const key of ['income', 'profit']) {
    assert.ok(Math.abs(daily.rows.reduce((sum, row) => sum + row[key], 0) - daily[key]) < 1e-8);
  }
  assert.equal(daily.costMissing, false);
  assert.deepEqual(
    used.filter(([, group]) => group === 'keys'),
    [[909, 'keys']],
  );
  assert.deepEqual(chest.key, { id: 909, quantity: 1, price: 40, amount: 40 });
  assert.equal(chest.profit, chest.income - 40);
  assert.ok(!used.some(([id]) => id === zone.pet || id === zone.chest));
  const missingKeyChest = dungeonChestValuation(zone, 0, (id, group) => ({
    price: 0,
    fallback: group === 'keys',
  }));
  assert.equal(missingKeyChest.key.amount, null);
  assert.equal(missingKeyChest.profit, missingKeyChest.income);
  assert.equal(
    dungeonDailyEstimate(tally, observation, battle, zone, missingKeyChest, priceFor).costMissing,
    true,
  );
  const zero = dungeonDailyEstimate(
    { ...tally, chests: 0 },
    { relics: 0 },
    battle,
    zone,
    missingKeyChest,
    () => assert.fail('zero daily items need no quotes'),
  );
  assert.equal(zero.keys.amount, 0);
  assert.equal(zero.income, 0);
  assert.equal(zero.heartPityIncome, 0);
  assert.equal(zero.profit, -12000);
  assert.equal(zero.costMissing || zero.incomeMissing, false);
  assert.equal(
    dungeonDailyEstimate({ ...tally, cycleTicks: 0 }, observation, battle, zone, chest, priceFor),
    null,
  );
});

test('chest earrings follow drop prices and missing-price rules with legacy settings', () => {
  const [zone] = game.dungeonZones;
  const tally = { cycleTicks: 86400000 / game.tickMs, chests: 10 };
  const observation = { relics: 1 },
    battle = { entryFee: 10000, supplies: 400, missing: false, rows: [{ total: 10400, missing: false }] };
  const earring = game.withRarity(game.earringIds.warden, 1),
    coat = game.withRarity(game.packmasterCoatId, 1);
  const priceFor = (id) => ({
    price: id === earring ? 900000 : id === coat ? 1000 : 0,
    fallback: id === game.withRarity(game.earringIds.warden, 4),
  });
  const settings = normalizeDungeon({ zone: zone.id, keyTier: 0, zeroEarrings: true });
  assert.equal(Object.hasOwn(settings, 'zeroEarrings'), false);
  const chest = dungeonChestValuation(zone, settings.keyTier, priceFor);
  const pricedEarring = chest.items.find((item) => item.id === earring);
  const missingEarring = chest.items.find((item) => item.id === game.withRarity(game.earringIds.warden, 4));
  assert.equal(pricedEarring.amount, pricedEarring.quantity * 900000);
  assert.ok(pricedEarring.amount > 0);
  assert.equal(missingEarring.amount, null);
  assert.equal(chest.items.find((item) => item.id === coat).price, 1000);
  const daily = dungeonDailyEstimate(tally, observation, battle, zone, chest, priceFor);
  assert.equal(daily.chestIncome, chest.dropIncome * 10);
  assert.equal(daily.profit, daily.income - daily.cost);
  assert.equal(daily.incomeMissing, true);
});

test('guaranteed quarter hearts add separate daily income at the same price as random drops', () => {
  const [zone] = game.dungeonZones;
  const tally = { cycleTicks: 86400000 / game.tickMs, chests: 600 };
  const battle = { entryFee: 1000, supplies: 0, missing: false, rows: [{ total: 1000, missing: false }] };
  const priceFor = (id) => ({ price: id === zone.quarterHeart ? 100000 : 0, fallback: false });
  const chest = dungeonChestValuation(zone, 4, priceFor);
  const daily = dungeonDailyEstimate(tally, { relics: 0 }, battle, zone, chest, priceFor);
  assert.ok(Math.abs(daily.heartPityIncome - 100000) < 1e-8);
  const randomHeart = chest.items.find((item) => item.id === 915);
  assert.ok(Math.abs(randomHeart.quantity * 600 - (599 * 10) / 450) < 1e-12);
  assert.ok(Math.abs(daily.income - daily.chestIncome - 100000) < 1e-8);
  assert.equal(daily.rows[0].income, daily.income);
});
