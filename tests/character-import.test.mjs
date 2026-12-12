import { createCharacterUpdater } from '../src/shared/character/character-auto-import.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { captureHarness } from './helpers/capture-harness.mjs';
import { importCharacter, importWarningText } from '../src/shared/character/character-import.js';
import { workCharacterImportWarnings } from '../src/shared/character/character-import-copy.js';
import { game, defaults, preset, slots, normalize } from '../src/shared/combat/model.js';
const fixture = () => ({
  version: 2,
  worldBuffsVersion: 1,
  capturedAt: Date.now(),
  player: {
    bankLocked: [],
    lastTick: 100,
    skills: {
      melee: game.levelXp(37) + 20,
      ranged: game.levelXp(82),
      magic: 0,
      defence: game.levelXp(42),
      hitpoints: game.levelXp(51),
    },
    equipment: Object.fromEntries(slots.map((k) => [k, null])),
    foodItemId: game.withRarity(64, 2),
    eatAt: 0.75,
    foodMaxTier: 3,
    foodPerTrip: -2,
    brews: { warrior: 200, haste: 100, fed: 200, rooted: 99, blessing: 200 },
    brewTier: { warrior: 2 },
    house: { post: 49, storeroom: 4, target: 50 },
    houseFurniture: { post: { placed: true } },
    masteries: { xp: 9, move: 7 },
    perks: { pockets: 3, meals: 4, rest: 2 },
    guildBonus: 0.12,
    homeBank: null,
    ironman: true,
  },
});
test('nine categories import into existing manual rules, including sparse maps and inactive buffs', () => {
  const old = preset('ranged');
  old.manual.weeklyXp = 17;
  old.manual.simulationHours = 6;
  old.manual.customSimulation = true;
  old.manual.hotSetting = 'off';
  old.manual.enemySelection = `monster-${game.monsters[0].id}`;
  old.manual.vendorValues = true;
  old.manual.valuationMode = 'vendor';
  const snapshot = fixture();
  snapshot.player.homeBank = 2;
  const result = importCharacter(old, snapshot),
    s = result.state;
  assert.equal(result.applied.length, 9);
  assert.equal(s.levels.melee, 37);
  assert.equal(s.levels.ranged, 82);
  assert.equal(s.style, 'melee');
  assert.ok(slots.every((k) => s.gear[k].id === 0));
  assert.deepEqual(s.food, { id: 64, tier: 2 });
  assert.equal(s.eatAt, 75);
  assert.equal(s.manual.foodPerTrip, -2);
  assert.equal(s.brews.warrior, 2);
  assert.equal(s.brews.haste, -1);
  assert.equal(s.fed, true);
  assert.equal(s.rooted, false);
  assert.equal(s.house.post, 49);
  assert.equal(s.house.target, 0);
  assert.ok(!Object.hasOwn(s.house, 'storeroom'));
  assert.equal(s.masteries.xp, 9);
  assert.equal(s.masteries.rare, 0);
  assert.equal(s.meals, 4);
  assert.equal(s.manual.guildXp, 12);
  assert.equal(s.manual.weeklyXp, 0);
  assert.equal(s.manual.blessing, true);
  assert.ok(!Object.hasOwn(s, 'homeBank'));
  assert.ok(!result.warnings.includes('supplies: homeBank'));
  assert.equal(s.manual.ironman, true);
  assert.equal(s.manual.simulationHours, 6);
  assert.equal(s.manual.customSimulation, true);
  assert.equal(s.manual.hotSetting, 'off');
  assert.equal(s.manual.enemySelection, old.manual.enemySelection);
  assert.equal(s.manual.vendorValues, true);
  assert.ok(result.warnings.includes('guild: weeklyXp.reset'));
  assert.equal(old.levels.melee, 85);
});
test('configuration import always covers all categories and rejects incompatible data atomically', () => {
  const old = preset('ranged'),
    r = importCharacter(old, fixture());
  assert.equal(r.applied.length, 9);
  assert.throws(() => importCharacter(old, { ...fixture(), version: 1 }), /invalidSnapshot/);
  assert.throws(
    () => importCharacter(old, { ...fixture(), capturedAt: Date.now() + 90000 }),
    /invalidSnapshot/,
  );
  assert.equal(old.levels.melee, 85);
});
test('encoded gear retains quality and enhancement; incompatible and unsupported gear are omitted', () => {
  const snap = fixture();
  snap.player.equipment.weapon = game.encode(game.withRarity(110, 3), 17);
  const armour = game.equipment.find((g) => g.slot === 'body' && g.style === 'ranged');
  snap.player.equipment.body = armour.itemId;
  snap.player.equipment.mount = game.encode(game.withRarity(328, 4), 8);
  snap.player.equipment.ring = 9999;
  const old = preset('ranged'),
    r = importCharacter(old, snap);
  assert.deepEqual(r.state.gear.weapon, { id: 110, tier: 3, plus: 17 });
  assert.deepEqual(r.state.gear.mount, { id: 328, tier: 4, plus: 8 });
  assert.deepEqual(r.state.gear.body, defaults().gear.body);
  assert.deepEqual(r.state.gear.ring, defaults().gear.ring);
  assert.equal(Object.hasOwn(r.state.manual, 'allGear'), false);
  assert.ok(r.warnings.includes('equipment: equipment.body'));
  assert.ok(r.warnings.includes('equipment: equipment.ring'));
});
test('brew buckets choose current tier rather than highest stored tier; malformed buckets reset config', () => {
  const snap = fixture();
  snap.player.brews.warrior = 150;
  snap.player.brewTier.warrior = 4;
  snap.player.brewBuckets = { warrior: [0, 100, 0, 0, 20] };
  assert.equal(importCharacter(preset('ranged'), snap).state.brews.warrior, 1);
  const old = preset('ranged');
  old.brews.warrior = 3;
  snap.player.brewBuckets.warrior = [1, -1, 0, 0, 2];
  const r = importCharacter(old, snap);
  assert.equal(r.state.brews.warrior, -1);
  assert.ok(r.warnings.includes('potions: brewBuckets.warrior'));
});
test('food priority, fountain-only and missing fields preserve unsupported choices explicitly', () => {
  for (const [id, rule] of [
    [null, 1],
    [-2, 2],
  ]) {
    const snap = fixture();
    snap.player.foodItemId = id;
    const old = preset('ranged');
    assert.deepEqual(importCharacter(old, snap).state.food, old.food);
    assert.equal(importCharacter(old, snap).state.manual.foodRule, rule);
  }
  const snap = fixture();
  snap.player.eatAt = 0;
  assert.equal(importCharacter(preset('ranged'), snap).state.manual.foodRule, 3);
  delete snap.player.masteries;
  const old = preset('ranged');
  old.masteries.xp = 13;
  const r = importCharacter(old, snap);
  assert.equal(r.state.masteries.xp, 0);
  assert.ok(!r.applied.includes('masteries'));
  assert.ok(r.warnings.length);
});

test('malformed sparse ranks reset to defaults with explicit warnings', () => {
  const old = preset('ranged');
  old.masteries.xp = 7;
  old.meals = 4;
  old.house.post = 18;
  const snap = fixture();
  snap.player.masteries.xp = null;
  snap.player.perks.meals = -1;
  snap.player.house.post = '90';
  const r = importCharacter(old, snap);
  assert.equal(r.state.masteries.xp, 0);
  assert.equal(r.state.meals, 0);
  assert.equal(r.state.house.post, 0);
  assert.ok(r.warnings.includes('masteries: masteries.xp'));
  assert.ok(r.warnings.includes('perks: perks.meals'));
  assert.ok(r.warnings.includes('home: house.post'));
});

const script = fs.readFileSync(new URL('../src/character-import.user.js', import.meta.url), 'utf8');
function gameScript(save) {
  const h = captureHarness((key, value) => (key === 'dvi-character-snapshot-v2' ? save?.() : undefined)),
    stored = [];
  const original = h.context.GM_setValue;
  h.context.GM_setValue = (key, value) => {
    if (key === 'dvi-character-snapshot-v2') stored.push(structuredClone(value));
    return original(key, value);
  };
  const frame = (socket, you, t = 'snapshot', extra = {}, tick = 100) =>
    socket.receive([{ t, you, chat: ['private'], ...extra }], tick);
  return {
    ...h,
    stored,
    frame,
    doc: h.context.document,
    hasHideTimer: () =>
      /captured/i.test(h.badge()?.textContent ?? '') && [...h.timers.values()].some((t) => t.ms === 5000),
  };
}
test('userscript captures complete you without other message data', async () => {
  const { page, stored, frame } = gameScript(),
    socket = new page.WebSocket('wss://deepveinidle.com/ws?c=secret');
  const p = { ...fixture().player, password: 'secret', token: 'secret', bank: { 64: 100 }, name: 'Alice' };
  frame(socket, p, 'enter');
  assert.equal(stored.length, 0);
  frame(socket, p, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].prediction, undefined);
  assert.equal(stored[0].player.skills.melee, p.skills.melee);
  assert.equal(stored[0].player.password, p.password);
  assert.deepEqual(JSON.parse(JSON.stringify(stored[0].player.bank)), { 64: 100 });
  assert.equal(stored[0].player.name, p.name);
  assert.deepEqual(stored[0].player, p);
  assert.equal(JSON.stringify(stored).includes('private'), false);
  assert.equal(importCharacter(preset('ranged'), structuredClone(stored[0])).applied.length, 9);
});
test('new connections and characters replace snapshots rather than merging previous data', async () => {
  const { page, stored, frame } = gameScript(),
    first = new page.WebSocket('wss://deepveinidle.com/ws');
  frame(first, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  const second = new page.WebSocket('wss://deepveinidle.com/ws');
  frame(first, fixture().player);
  assert.equal(stored.length, 1);
  frame(second, { lastTick: 101, skills: { melee: 0 }, equipment: { weapon: null } }, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stored.length, 2);
  assert.equal(stored[1].player.masteries, undefined);
});
class DomEvent extends Event {
  constructor(type, { detail }) {
    super(type);
    this.detail = detail;
  }
}
const controls = fs
  .readFileSync(new URL('../src/shared/character/import-controls.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replaceAll('export function', 'function');
function labWorld(document, timers = { setTimeout, clearTimeout, setInterval, clearInterval }) {
  document.querySelectorAll ??= () => [];
  const context = vm.createContext({
    document,
    window: { world: 'page' },
    CustomEvent: DomEvent,
    sidebarIcon: () => '',
    Date,
    console,
    ...timers,
  });
  vm.runInContext(controls, context);
  return context;
}
function userscriptWorld(document, getValue) {
  const context = vm.createContext({
    document,
    window: { world: 'sandbox' },
    location: { origin: 'http://127.0.0.1:4173' },
    CustomEvent: DomEvent,
    GM_getValue: getValue,
  });
  vm.runInContext(script, context);
  return context;
}
test('shared DOM bridge works across different windows and awaits asynchronous script storage', async () => {
  const doc = new EventTarget(),
    page = labWorld(doc),
    sandbox = userscriptWorld(doc, async () => fixture());
  assert.notEqual(page.window, sandbox.window);
  const response = await page.requestCharacter('read');
  assert.equal(response.snapshot.version, 2);
  assert.equal(response.version, '2.4');
});
test('userscript adds the independent dungeon bridge without changing ordinary reads', async () => {
  const doc = new EventTarget(),
    page = labWorld(doc),
    keys = [];
  const party = {
    version: 1,
    group: { value: { future: { nested: [1] } } },
    cards: { value: [{ future: true }] },
  };
  userscriptWorld(doc, async (key) => {
    keys.push(key);
    return key === 'dvi-dungeon-party-v1' ? party : fixture();
  });
  const probe = await page.requestCharacter('probe');
  assert.equal(probe.version, '2.4');
  assert.equal(probe.dungeonPartyVersion, 1);
  const result = await page.requestCharacter('readDungeonParty');
  assert.deepEqual(JSON.parse(JSON.stringify(result.party)), party);
  assert.equal((await page.requestCharacter('read')).snapshot.version, 2);
  assert.deepEqual(keys, ['dvi-dungeon-party-v1', 'dvi-character-snapshot-v2']);
});
test('bridge ignores malformed requests and reports asynchronous storage rejection', async () => {
  const doc = new EventTarget(),
    page = labWorld(doc);
  let reads = 0;
  userscriptWorld(doc, async () => {
    reads++;
    throw new Error('storage blocked');
  });
  for (const detail of ['invalid JSON', JSON.stringify({ source: 'other', action: 'read', id: '1' })])
    doc.dispatchEvent(new DomEvent('dvi-character-request', { detail }));
  assert.equal(reads, 0);
  await assert.rejects(page.requestCharacter('read'), /scriptReadFailed/);
  assert.match(page.scriptConnectionButton('en'), /data-connection-state="warning".*Read failed/);
});
test('a script starting after the first probe is detected on retry, with timers stopped after success', async () => {
  const doc = new EventTarget();
  let retry,
    clearedRetry = 0,
    clearedTimeout = 0;
  const page = labWorld(doc, {
    setInterval: (fn) => ((retry = fn), 1),
    setTimeout: () => 2,
    clearInterval: () => clearedRetry++,
    clearTimeout: () => clearedTimeout++,
  });
  const response = page.requestCharacter('probe');
  userscriptWorld(doc, () => null);
  retry();
  assert.equal((await response).ready, true);
  assert.equal(clearedRetry, 1);
  assert.equal(clearedTimeout, 1);
});
test('unanswered requests fail after the bounded deadline and stop retries', async () => {
  const doc = new EventTarget();
  let timeout,
    cleared = 0;
  const page = labWorld(doc, {
    setInterval: () => 1,
    setTimeout: (fn) => ((timeout = fn), 2),
    clearInterval: () => cleared++,
    clearTimeout() {},
  });
  const response = page.requestCharacter('read');
  timeout();
  await assert.rejects(response, /scriptMissing/);
  assert.equal(cleared, 1);
  assert.match(page.scriptConnectionButton('zh'), /data-connection-state="error".*未连接/);
  assert.equal(
    page.characterImportFeedbackText('zh', { error: 'scriptMissing' }, false),
    '导入失败，请查看菜单中的「导入脚本」。',
  );
});
test('capture badge displays success after storage and is not rebuilt after removal', async () => {
  let finish;
  const stored = new Promise((resolve) => (finish = resolve));
  const g = gameScript(() => stored),
    socket = new g.page.WebSocket('wss://deepveinidle.com/ws');
  assert.ok(g.badge());
  g.frame(socket, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.badge().textContent, '等待游戏数据 / Waiting for game data');
  assert.equal(g.hasHideTimer(), false);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.badge().textContent, '角色配置已读取 / Character captured');
  g.removeBadge();
  assert.equal(g.badge(), null);
});
test('localized script names retain the original installation identity', () => {
  assert.match(script, /^\/\/ @name\s+Deep Vein Idle · 角色配置导入 \/ Character import$/m);
  assert.match(script, /^\/\/ @namespace\s+https:\/\/dvi-lab\.pages\.dev\/$/m);
  assert.match(script, /^\/\/ @name:en\s+Deep Vein Idle · Alice's Lab Assistant$/m);
  for (const locale of ['zh', 'zh-CN'])
    assert.ok(
      script
        .split('\n')
        .some(
          (line) =>
            line.trim().replace(/\s+/g, ' ') === `// @name:${locale} Deep Vein Idle · Alice's 实验室助手`,
        ),
    );
});

test('success badge hides after five seconds without reappearing on redraws or later snapshots', async () => {
  const g = gameScript(),
    socket = new g.page.WebSocket('wss://deepveinidle.com/ws');
  g.frame(socket, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(g.badge().textContent, /角色配置已读取/);
  g.hideBadge();
  assert.equal(g.badge(), null);
  g.removeBadge();
  assert.equal(g.badge(), null);
  g.frame(socket, fixture().player);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.stored.length, 2);
  assert.equal(g.badge(), null);
  new g.page.WebSocket('wss://deepveinidle.com/ws');
  assert.equal(g.badge().textContent, '等待游戏数据 / Waiting for game data');
  assert.match(script, /^\/\/ @version\s+2\.11\.0$/m);
});

const weeklyWindow = (label = 'Weekly goal: gathered', fromTick = 100, toTick = 200, xpMult = 1.1) => ({
  label,
  fromTick,
  toTick,
  xpMult,
});
test('weekly goals use inclusive server tick boundaries and additive combat XP', () => {
  const snap = fixture();
  snap.worldTick = 100;
  snap.worldBuffs = [
    weeklyWindow(),
    weeklyWindow('Weekly goal: felled', 0, 100),
    weeklyWindow('Weekly goal: gathered', 101),
    weeklyWindow('Weekly goal: felled', 0, 99),
  ];
  const old = preset('ranged');
  old.manual.weeklyXp = 17;
  const r = importCharacter(old, snap);
  assert.equal(r.state.manual.weeklyXp, 20);
  assert.ok(!r.warnings.includes('guild: weeklyXp.reset'));
  assert.equal(importCharacter(old, snap).state.manual.weeklyXp, 20);
  for (const windows of [[], [weeklyWindow('Weekly goal: gathered', 101)]]) {
    snap.worldBuffs = windows;
    assert.equal(importCharacter(old, snap).state.manual.weeklyXp, 0);
  }
});
test('missing or invalid world data resets weekly XP with an explicit warning', () => {
  const old = preset('ranged');
  old.manual.weeklyXp = 17;
  for (const [tick, windows] of [
    [undefined, []],
    [100, undefined],
    [-1, []],
    [100, [weeklyWindow(undefined, 200, 100)]],
    [100, [weeklyWindow(undefined, 0, 200, NaN)]],
  ]) {
    const snap = { ...fixture(), worldTick: tick, worldBuffs: windows },
      r = importCharacter(old, snap);
    assert.equal(r.state.manual.weeklyXp, 0);
    assert.ok(r.warnings.includes('guild: weeklyXp.reset'));
  }
});
test('userscript captures complete world windows and refreshes standalone windows', async () => {
  const g = gameScript(),
    socket = new g.page.WebSocket('wss://deepveinidle.com/ws');
  g.frame(socket, fixture().player, 'welcome', {
    seed: 42,
    windows: [weeklyWindow(), weeklyWindow('Event', 0, 200, 2)],
  });
  await new Promise((resolve) => setImmediate(resolve));
  let snap = structuredClone(g.stored.at(-1));
  assert.equal(snap.worldBuffs.length, 2);
  assert.equal(snap.worldTick, 100);
  assert.equal(importCharacter(preset('ranged'), snap).state.manual.weeklyXp, 110);
  g.frame(
    socket,
    undefined,
    'windows',
    { windows: [weeklyWindow(), weeklyWindow('Weekly goal: felled')] },
    200,
  );
  await new Promise((resolve) => setImmediate(resolve));
  snap = structuredClone(g.stored.at(-1));
  assert.equal(importCharacter(preset('ranged'), snap).state.manual.weeklyXp, 20);
  g.frame(socket, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.stored.at(-1).worldBuffs, undefined);
});

test('waiting badge persists before game data and storage', async () => {
  let finish;
  const g = gameScript(() => new Promise((resolve) => (finish = resolve)));
  assert.equal(g.badge().textContent, '等待游戏数据 / Waiting for game data');
  assert.equal(g.hasHideTimer(), false);
  const socket = new g.page.WebSocket('wss://deepveinidle.com/ws');
  g.frame(socket, fixture().player, 'enter');
  assert.equal(g.badge().textContent, '等待游戏数据 / Waiting for game data');
  assert.equal(g.hasHideTimer(), false);
  g.frame(socket, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.badge().textContent, '等待游戏数据 / Waiting for game data');
  assert.equal(g.hasHideTimer(), false);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(g.badge().textContent, /角色配置已读取/);
  g.hideBadge();
  assert.equal(g.badge(), null);
});
test('an old connection completing storage cannot dismiss the new connection waiting badge', async () => {
  let finish;
  const g = gameScript(() => new Promise((resolve) => (finish = resolve)));
  const first = new g.page.WebSocket('wss://deepveinidle.com/ws');
  g.frame(first, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  new g.page.WebSocket('wss://deepveinidle.com/ws');
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.badge().textContent, '等待游戏数据 / Waiting for game data');
  assert.equal(g.hasHideTimer(), false);
});

test('capture storage is serialized so a late old connection cannot overwrite a new character', async () => {
  let release;
  const g = gameScript(() => new Promise((resolve) => (release = resolve)));
  const first = new g.page.WebSocket('wss://deepveinidle.com/ws');
  g.frame(first, fixture().player, 'welcome');
  await new Promise((resolve) => setImmediate(resolve));
  const second = new g.page.WebSocket('wss://deepveinidle.com/ws');
  const next = fixture().player;
  next.skills.melee = 999;
  g.frame(second, next, 'welcome');
  assert.equal(g.stored.length, 1);
  release();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(g.stored.at(-1).player.skills.melee, 999);
  release();
});

test('old bridge replies do not win over the current script and are reported if no update answers', async () => {
  const doc = new EventTarget();
  let timeout;
  const page = labWorld(doc, {
    setInterval: () => 1,
    setTimeout: (fn) => ((timeout = fn), 2),
    clearInterval() {},
    clearTimeout() {},
  });
  doc.addEventListener('dvi-character-request', (event) => {
    const request = JSON.parse(event.detail);
    doc.dispatchEvent(
      new DomEvent('dvi-character-response', {
        detail: JSON.stringify({
          source: 'dvi-character-script',
          id: request.id,
          version: '2.1',
          snapshot: fixture(),
        }),
      }),
    );
  });
  const old = page.requestCharacter('read');
  timeout();
  await assert.rejects(old, /scriptOutdated/);
  assert.match(page.scriptConnectionButton('en'), /data-connection-state="warning".*Update required/);
  userscriptWorld(doc, async () => fixture());
  const current = await page.requestCharacter('read');
  assert.equal(current.version, '2.4');
});

test('the common indicator uses a shared probe and bilingual status messages', async () => {
  const doc = new EventTarget();
  const page = labWorld(doc);
  let probes = 0;
  doc.addEventListener('dvi-character-request', (event) => {
    if (JSON.parse(event.detail).action === 'probe') probes++;
  });
  userscriptWorld(doc, () => null);
  const first = page.probeCharacter(),
    second = page.probeCharacter();
  assert.equal(first, second);
  assert.equal((await first).ready, true);
  assert.equal(probes, 1);
  assert.match(page.scriptConnectionButton('zh'), /data-connection-state="ready".*已连接/);
  assert.match(page.scriptConnectionButton('en'), /data-connection-state="ready".*Connected/);
  for (const language of ['zh', 'en']) {
    assert.equal(page.importStatusText(language, null), '');
    assert.match(
      page.importStatusText(language, { ready: true }),
      language === 'zh' ? /脚本已连接/ : /Script connected/,
    );
    assert.match(
      page.importStatusText(language, { ready: true }, true),
      language === 'zh' ? /正在读取角色配置/ : /Reading character configuration/,
    );
    assert.match(
      page.importStatusText(language, { capturedAt: 1700000000000 }),
      language === 'zh' ? /已导入 · 快照时间：.*秒前/ : /Imported · Snapshot: .*s ago/,
    );
    assert.equal(
      page.importStatusText(language, { capturedAt: undefined }),
      language === 'zh' ? '已导入。' : 'Imported.',
    );
    assert.equal(
      page.importStatusText(language, { error: 'invalidSnapshot' }),
      language === 'zh'
        ? '游戏数据格式不兼容，已有配置保留。'
        : 'Incompatible game data. Existing settings were kept.',
    );
    assert.equal(
      page.characterStorageFailureText(language, { preserved: true }),
      language === 'zh'
        ? '浏览器存储不可用，当前配置已保留。'
        : 'Browser storage is unavailable. Your current configuration was kept.',
    );
    for (const error of [
      'scriptMissing',
      'scriptOutdated',
      'scriptReadFailed',
      'noSnapshot',
      'invalidSnapshot',
      'incompleteSnapshot',
    ])
      assert.notEqual(page.importStatusText(language, { error }), error);
    assert.equal(page.importStatusText(language, { error: 'unexpected detail' }), 'unexpected detail');
  }
});

test('snapshot age rolls over from seconds through days in both languages', () => {
  const page = labWorld(new EventTarget()),
    now = 1700000000000;
  for (const [seconds, zh, en] of [
    [-1, '0秒', '0s'],
    [59, '59秒', '59s'],
    [60, '1分0秒', '1m 0s'],
    [3600, '1时0分0秒', '1h 0m 0s'],
    [86400, '1天0时0分0秒', '1d 0h 0m 0s'],
    [93784, '1天2时3分4秒', '1d 2h 3m 4s'],
  ]) {
    assert.equal(
      page.characterSnapshotText('zh', { capturedAt: now - seconds * 1000 }, now),
      `已导入 · 快照时间：${zh}前`,
    );
    assert.equal(
      page.characterSnapshotText('en', { capturedAt: now - seconds * 1000 }, now),
      `Imported · Snapshot: ${en} ago`,
    );
  }
});

test('success shows the imported mastery page only for recognized page numbers', () => {
  const page = labWorld(new EventTarget()),
    capturedAt = 1700000000000;
  for (const masteryPage of [1, 2, 3]) {
    assert.equal(
      page.characterSnapshotText('zh', { capturedAt, masteryPage }, capturedAt),
      `已导入 · 精通第 ${masteryPage} 页 · 快照时间：0秒前`,
    );
    assert.equal(
      page.characterSnapshotText('en', { capturedAt, masteryPage }, capturedAt),
      `Imported · Mastery page ${masteryPage} · Snapshot: 0s ago`,
    );
  }
  for (const masteryPage of [undefined, 0, 4, '2']) {
    assert.equal(
      page.characterSnapshotText('zh', { capturedAt, masteryPage }, capturedAt),
      '已导入 · 快照时间：0秒前',
    );
  }
  const snapshot = fixture();
  snapshot.player.masteryPage = 2;
  assert.equal(importCharacter(defaults(), snapshot).masteryPage, 2);
  delete snapshot.player.masteries;
  assert.equal(importCharacter(defaults(), snapshot).masteryPage, undefined);
});

test('combat import shows auto-update beside the action and keeps script tools in the sidebar', () => {
  const page = labWorld(new EventTarget());
  vm.runInContext("updaters.set('combat',{options:{config:false}})", page);
  for (const language of ['zh', 'en']) {
    const html = page.characterBuildPanel(language, {
      page: 'combat',
      importId: 'import-character',
      statusId: 'import-status',
      content: '',
    });
    const connection = page.scriptConnectionButton(language);
    assert.ok(html.indexOf('id="import-character"') < html.indexOf('data-character-update="config"'));
    assert.doesNotMatch(html, /character-import-settings|character-import\.user\.js|data-script-indicator/);
    assert.match(html, language === 'zh' ? />导入游戏角色<\// : />Import game character<\//);
    assert.match(connection, language === 'zh' ? />导入脚本</ : />Import script</);
    assert.match(connection, /aria-controls="script-connection-dialog"/);
    assert.match(connection, /data-connection-state="checking"/);
    assert.match(connection, /data-script-indicator/);
    assert.doesNotMatch(html, /import-snapshot|导入快照|Import snapshot/);
  }
  assert.doesNotMatch(script, /auditedBuilds|predictorRead|observePlayer|page.JSON/);
});

test('ordinary character requests ignore former debug responses and keep waiting for the role bridge', async () => {
  const doc = new EventTarget();
  let timeout;
  const page = labWorld(doc, {
    setInterval: () => 1,
    setTimeout: (fn) => ((timeout = fn), 2),
    clearInterval() {},
    clearTimeout() {},
  });
  doc.addEventListener('dvi-character-request', (event) => {
    const request = JSON.parse(event.detail);
    const detail = JSON.stringify({
      source: 'dvi-debug-script',
      id: request.id,
      version: '2.4',
      snapshot: fixture(),
    });
    doc.dispatchEvent(new DomEvent('dvi-character-response', { detail }));
    doc.dispatchEvent(new DomEvent('dvi-debug-response', { detail }));
  });
  const pending = page.requestCharacter('read');
  timeout();
  await assert.rejects(pending, /scriptMissing/);
});

test('hidden guild identity survives save/load, clears old imports and resets malformed identities', () => {
  const guild = { name: 'Deep miners', tag: 'DM', members: [{ name: 'private' }], chat: ['private'] };
  const old = preset('melee'),
    snap = { ...fixture(), guild };
  const imported = importCharacter(old, snap).state;
  assert.deepEqual(imported.guild, { name: guild.name, tag: guild.tag });
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(imported))).guild, imported.guild);
  assert.equal(importCharacter(imported, fixture()).state.guild, null);
  assert.equal(importCharacter(imported, { ...fixture(), guild: null }).state.guild, null);
  for (const guild of [false, [], {}, { name: 'Guild', tag: 4 }]) {
    const result = importCharacter(imported, { ...fixture(), guild });
    assert.equal(result.state.guild, null);
    assert.ok(result.warnings.includes('guild: guild'));
  }
  assert.deepEqual(imported.guild, { name: 'Deep miners', tag: 'DM' });
});
test('userscript captures guild welcome/updates/leave and isolates connections without private guild data', async () => {
  const g = gameScript(),
    first = new g.page.WebSocket('wss://deepveinidle.com/ws');
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  g.frame(first, fixture().player, 'welcome', {
    guild: { name: 'First', tag: 'ONE', members: ['private'], chat: ['private'] },
  });
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(g.stored.at(-1).guild)), { name: 'First', tag: 'ONE' });
  g.frame(first, fixture().player);
  await flush();
  assert.equal(g.stored.at(-1).guild.name, 'First');
  g.frame(first, undefined, 'guild', { info: { name: 'Second', tag: 'TWO', bank: ['private'] } });
  await flush();
  assert.equal(g.stored.at(-1).guild.name, 'Second');
  g.frame(first, undefined, 'guild', { info: null });
  await flush();
  assert.equal(g.stored.at(-1).guild, null);
  const second = new g.page.WebSocket('wss://deepveinidle.com/ws');
  g.frame(second, fixture().player, 'welcome');
  await flush();
  g.frame(first, undefined, 'guild', { info: { name: 'Stale', tag: 'OLD' } });
  await flush();
  assert.equal(g.stored.at(-1).guild, null);
  assert.equal(JSON.stringify(g.stored).includes('private'), false);
});

test('imported combat XP survives storage and is discarded when the configured level changes', () => {
  const snapshot = fixture();
  const { state } = importCharacter(defaults(), snapshot);
  assert.equal(state.upgradeXp.melee, snapshot.player.skills.melee);
  assert.equal(normalize(JSON.parse(JSON.stringify(state))).upgradeXp.melee, snapshot.player.skills.melee);
  assert.equal(game.levelXp(state.levels.melee) + 20, state.upgradeXp.melee);
  state.levels.melee++;
  assert.equal(normalize(state).upgradeXp.melee, undefined);
  assert.equal(normalize(state).upgradeXp.ranged, snapshot.player.skills.ranged);
});
test('partial imports retain simulation settings and unavailable food fields while resetting other settings', () => {
  const old = preset('magic');
  old.guild = { name: 'SakuraSpring', tag: 'SAKI' };
  old.eatAt = 75;
  old.fed = true;
  old.rooted = true;
  old.manual.foodRule = 2;
  old.manual.foodMaxTier = 2;
  old.manual.foodPerTrip = 10;
  old.manual.enemySelection = `monster-${game.monsters[0].id}`;
  old.manual.simulationHours = 6.5;
  old.manual.customSimulation = true;
  old.manual.hotSetting = 'off';
  old.manual.vendorValues = true;
  old.manual.valuationMode = 'vendor';
  old.manual.allGear = true;
  old.manual.guildXp = 20;
  old.manual.weeklyXp = 17;
  old.manual.blessing = true;
  old.manual.ironman = true;
  old.homeBank = 2;
  old.brews.warrior = 4;
  old.brews.gatherer = 4;
  old.house.post = 90;
  old.house.mine = 50;
  old.masteries.xp = 7;
  old.masteries.gather = 8;
  old.meals = 4;
  old.manual.perks.rest = 3;
  const before = structuredClone(old),
    expected = defaults();
  for (const key of ['food', 'eatAt', 'fed', 'rooted']) expected[key] = structuredClone(old[key]);
  for (const key of [
    'foodRule',
    'foodMaxTier',
    'foodPerTrip',
    'enemySelection',
    'simulationHours',
    'customSimulation',
    'hotSetting',
    'vendorValues',
    'valuationMode',
  ])
    expected.manual[key] = old.manual[key];
  const result = importCharacter(old, { version: 2, capturedAt: Date.now(), player: { lastTick: 100 } });
  assert.deepEqual(result.state, normalize(expected));
  assert.deepEqual(old, before);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(result.state))), result.state);
  assert.ok(result.warnings.includes('skills: skills.melee'));
  assert.ok(result.warnings.includes('equipment: equipment'));
});
test('imports each 1232 food threshold as an integer percentage', () => {
  const old = preset('ranged');
  for (let percent = 20; percent <= 90; percent += 5) {
    const snap = fixture();
    snap.player.eatAt = percent / 100;
    const { state, warnings } = importCharacter(old, snap);
    assert.equal(state.eatAt, percent);
    assert.ok(!warnings.includes('food: eatAt'));
  }
});

test('invalid food fields preserve existing food settings while valid food fields still import', () => {
  const old = preset('ranged');
  old.eatAt = 75;
  old.fed = true;
  old.rooted = true;
  old.manual.foodRule = 2;
  old.manual.foodMaxTier = 2;
  old.manual.foodPerTrip = 10;
  const snap = fixture();
  snap.player.foodItemId = 999999;
  snap.player.eatAt = 0.91;
  snap.player.foodMaxTier = -1;
  snap.player.foodPerTrip = 7;
  snap.player.brews.fed = -1;
  snap.player.brews.rooted = -1;
  const result = importCharacter(old, snap).state;
  for (const key of ['food', 'eatAt', 'fed', 'rooted']) assert.deepEqual(result[key], old[key]);
  for (const key of ['foodRule', 'foodMaxTier', 'foodPerTrip'])
    assert.equal(result.manual[key], old.manual[key]);
  const valid = importCharacter(old, fixture()).state;
  assert.deepEqual(valid.food, { id: 64, tier: 2 });
  assert.equal(valid.eatAt, 75);
  assert.equal(valid.manual.foodRule, 0);
  assert.equal(valid.manual.foodMaxTier, 3);
  assert.equal(valid.manual.foodPerTrip, -2);
  assert.equal(valid.fed, true);
  assert.equal(valid.rooted, false);
});
test('imports ignore the retired gear preference and whole-import failures preserve current settings', () => {
  const old = preset('ranged');
  old.manual.allGear = true;
  old.manual.vendorValues = true;
  old.manual.valuationMode = 'vendor';
  old.manual.simulationHours = 24;
  assert.equal(Object.hasOwn(importCharacter(old, fixture()).state.manual, 'allGear'), false);
  const before = structuredClone(old);
  for (const patch of [{ version: 1 }, { capturedAt: Date.now() + 90000 }, { player: null }])
    assert.throws(() => importCharacter(old, { ...fixture(), ...patch }), /invalidSnapshot/);
  assert.deepEqual(old, before);
});

test('food buffs import independently when only one value is invalid', () => {
  const old = preset('ranged');
  old.fed = true;
  old.rooted = true;
  const snap = fixture();
  snap.player.brews.fed = -1;
  const result = importCharacter(old, snap);
  assert.equal(result.state.fed, true);
  assert.equal(result.state.rooted, false);
  assert.ok(result.warnings.includes('food: food.fed'));
});

test('partial import warnings share one grouped summary and preserve useful details', () => {
  assert.equal(importWarningText('zh', []), '');
  assert.equal(importWarningText('zh', ['food: foodItemId', 'food: eatAt']), '以下配置未导入，请检查：食物');
  assert.equal(
    importWarningText('zh', [
      'equipment: equipment.ring',
      'skills: skills.magic',
      'equipment: equipment.weapon',
    ]),
    '以下配置未导入，请检查：技能、装备',
  );
  const warnings = [
    'potions: brewBuckets.warrior',
    'food: foodItemId',
    'guild: weeklyXp.reset',
    'potions: brews',
  ];
  assert.equal(
    importWarningText('zh', warnings),
    '以下配置未导入，请检查：食物、药水\n【世界增益】数据缺失或无效，世界增益经验与稀有度已重置为 0%，请手动配置。',
  );
  assert.match(
    importWarningText('en', warnings),
    /^Some settings were not imported\. Check: Food, Potions\n\[World buffs\]/,
  );
  const workWarnings = ['brews.haste', 'brewBuckets.haste', 'equipment.shield', 'weeklyXp.reset'];
  assert.match(
    workCharacterImportWarnings('zh', workWarnings),
    /^以下配置未导入，请检查：药水、工具与装备\n【世界增益】.*经验与稀有度/,
  );
  assert.match(
    workCharacterImportWarnings('en', workWarnings, { rarity: false }),
    /^Some settings were not imported\. Check: Potions, Tools & equipment\n\[World buffs\].*XP was reset/,
  );
});

test('automatic food import follows native warehouse selection and keeps simulation strategy', () => {
  const old = preset('ranged'),
    snap = fixture(),
    normal = 64,
    rare = game.withRarity(64, 2);
  snap.player.bank = { [normal]: 10, [rare]: 20 };
  for (const [strategy, expected, rule] of [
    [null, rare, 1],
    [0, rare, 1],
    [-2, normal, 2],
  ]) {
    snap.player.foodItemId = strategy;
    const result = importCharacter(old, snap);
    assert.deepEqual(result.state.food, { id: 64, tier: game.itemTier(expected) });
    assert.equal(result.state.manual.foodRule, rule);
    assert.equal(
      result.warnings.some((w) => w.startsWith('food:')),
      false,
    );
    assert.deepEqual(normalize(JSON.parse(JSON.stringify(result.state))), result.state);
  }
  snap.player.foodItemId = null;
  snap.player.foodMaxTier = 0;
  assert.deepEqual(importCharacter(old, snap).state.food, { id: 64, tier: 0 });
  assert.deepEqual(old, preset('ranged'));
});

test('automatic food failures retain selection and still import independent fields', () => {
  const old = preset('ranged');
  old.food = { id: 64, tier: 4 };
  for (const [bank, warning] of [
    [undefined, 'food.bankMissing'],
    [{}, 'food.noCandidate'],
    [{ 64: 0 }, 'food.noCandidate'],
    [{ 64: -1 }, 'food.bankInvalid'],
    [{ 999999999: 1 }, 'food.bankInvalid'],
    [{ 64: '2' }, 'food.bankInvalid'],
    [{ [game.withRarity(64, 4)]: 1 }, 'food.noCandidate'],
  ]) {
    const snap = fixture();
    snap.player.foodItemId = null;
    snap.player.bank = bank;
    const result = importCharacter(old, snap);
    assert.deepEqual(result.state.food, old.food);
    assert.equal(result.state.eatAt, 75);
    assert.equal(result.state.manual.foodRule, 1);
    assert.ok(result.warnings.includes(`food: ${warning}`));
    for (const language of ['zh', 'en'])
      assert.ok(!importWarningText(language, result.warnings).includes(warning));
  }
  const snap = fixture();
  snap.player.foodItemId = null;
  snap.player.bank = { 64: 5 };
  snap.player.foodMaxTier = -1;
  assert.deepEqual(importCharacter(old, snap).state.food, old.food);
  assert.ok(importCharacter(old, snap).warnings.includes('food: foodMaxTier'));
});

test('fountain-only import needs no food selection or warehouse; specified food needs no stock', () => {
  const old = preset('ranged'),
    snap = fixture();
  snap.player.eatAt = 0;
  delete snap.player.foodItemId;
  const result = importCharacter(old, snap);
  assert.equal(result.state.manual.foodRule, 3);
  assert.deepEqual(result.state.food, old.food);
  assert.equal(result.state.eatAt, old.eatAt);
  assert.equal(
    result.warnings.some((w) => w.startsWith('food:')),
    false,
  );
  const specified = fixture();
  specified.player.foodMaxTier = 0;
  assert.deepEqual(importCharacter(old, specified).state.food, { id: 64, tier: 2 });
});

test('automatic food ties use item id order and ignore nonfood stock', () => {
  assert.equal(game.item(60).heals, game.item(170).heals);
  for (const strategy of [null, -2]) {
    const snap = fixture();
    snap.player.foodItemId = strategy;
    snap.player.bank = { 170: 5, 60: 1, 110: 10 };
    assert.deepEqual(importCharacter(preset('ranged'), snap).state.food, { id: 60, tier: 0 });
  }
  const warnings = ['food: food.bankMissing', 'food: food.noCandidate'];
  assert.match(importWarningText('zh', warnings), /仓库数据缺失；仓库没有符合策略及稀有度上限的食物/);
  assert.match(importWarningText('en', warnings), /Warehouse data is missing; No warehouse food matches/);
});

test('userscripts match project preview channels and bridge on preview routes', async () => {
  for (const [source, version] of [[script, '2.4']]) {
    const matches = [...source.matchAll(/^\/\/ @match\s+(\S+)$/gm)].map(
      (m) => new RegExp('^' + m[1].replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*') + '$'),
    );
    for (const host of ['deepveinidle.com', 'cn.deepveinidle.com'])
      assert.ok(matches.some((m) => m.test(`https://${host}/`)));
    assert.ok(!matches.some((m) => m.test('https://other.deepveinidle.com/')));
    for (const host of [
      'dvi-lab.pages.dev',
      'preview.dvi-lab.pages.dev',
      'feature-x.dvi-lab.pages.dev',
      'b32d355e.dvi-lab.pages.dev',
    ])
      assert.ok(matches.some((m) => m.test(`https://${host}/gather`)));
    assert.ok(!matches.some((m) => m.test('https://another-project.pages.dev/gather')));
    for (const pathname of ['/gather', '/debug', '/debug/']) {
      const doc = new EventTarget(),
        page = labWorld(doc),
        reads = [],
        snapshot = fixture();
      vm.runInNewContext(source, {
        document: doc,
        location: { origin: 'https://preview.dvi-lab.pages.dev', pathname },
        CustomEvent: DomEvent,
        GM_getValue: async (key) => {
          reads.push(key);
          return snapshot;
        },
      });
      const probe = await page.requestCharacter('probe');
      assert.equal(probe.ready, true);
      assert.equal(probe.version, version);
      assert.equal(reads.length, 0);
      const response = await page.requestCharacter('read');
      assert.equal(response.snapshot.version, 2);
      assert.deepEqual(reads, ['dvi-character-snapshot-v2']);
    }
  }
});

test('shared character importer reads configuration once through the userscript DOM bridge', async () => {
  const doc = new EventTarget(),
    page = labWorld(doc);
  let count = 0,
    configuration,
    busy = false;
  userscriptWorld(doc, async () => {
    count++;
    const s = fixture();
    s.player.bank = { 1: 2 };
    s.player.pack = [{ itemId: 1, qty: 3 }];
    return s;
  });
  const errors = [],
    updater = createCharacterUpdater({
      storage: { getItem: () => null, setItem() {} },
      page: 'craft',
      read: () => page.requestCharacter('read'),
      onBusy: (value) => (busy = value),
      onError: (error) => errors.push(error.message),
      apply: (snapshot) => {
        configuration = importCharacter(defaults(), snapshot).state;
      },
    });
  updater.configure({ config: false });
  updater.setActive(true);
  await updater.read();
  assert.deepEqual(errors, []);
  assert.equal(configuration.levels.melee, 37);
  assert.equal(busy, false);
  assert.equal(count, 1);
});

test('automatic food skips locked stacks and preserves food on legacy or invalid lock data', () => {
  const old = preset('ranged');
  old.food = { id: 64, tier: 4 };
  const snap = fixture(),
    rare = game.withRarity(64, 2);
  snap.player.bank = { 64: 10, [rare]: 10 };
  snap.player.foodItemId = null;
  snap.player.bankLocked = [rare];
  assert.deepEqual(importCharacter(old, snap).state.food, { id: 64, tier: 0 });
  snap.player.bank[783] = 1;
  snap.player.lockedUsable = true;
  const unlocked = importCharacter(old, snap);
  assert.ok(!unlocked.warnings.some((warning) => warning.startsWith('food:')));
  assert.deepEqual(unlocked.state.food, { id: 64, tier: 2 });
  delete snap.player.lockedUsable;
  snap.player.foodItemId = -2;
  snap.player.bankLocked = [64];
  assert.deepEqual(importCharacter(old, snap).state.food, { id: 64, tier: 2 });
  for (const [locks, warning] of [
    [[64, rare], 'food.noCandidate'],
    [undefined, 'food.bankLockedMissing'],
    [null, 'food.bankLockedInvalid'],
    [['64'], 'food.bankLockedInvalid'],
    [[999999999], 'food.bankLockedInvalid'],
  ]) {
    snap.player.bankLocked = locks;
    const actual = importCharacter(old, snap);
    assert.deepEqual(actual.state.food, old.food);
    assert.ok(actual.warnings.includes(`food: ${warning}`));
  }
  assert.match(importWarningText('zh', ['food: food.bankLockedMissing']), /更新角色脚本/);
  assert.match(importWarningText('en', ['food: food.bankLockedMissing']), /update the character script/);
});
