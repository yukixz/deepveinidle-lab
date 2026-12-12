import test from 'node:test';
import assert from 'node:assert/strict';
import { masteryStorageKey, masteryDefaults } from '../src/shared/mastery/mastery.js';

test('mastery controls import and apply plans atomically, preserving valid settings on failure', async () => {
  const original = {
    document: globalThis.document,
    localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
    CustomEvent: globalThis.CustomEvent,
  };
  const elements = new Map(),
    storage = new Map([['dvi-simulator-v1', 'combat sentinel']]);
  let failStorage = false;
  const initial = masteryDefaults();
  initial.mode = 'unlimited';
  initial.budget = 500;
  initial.target.xp = 8;
  storage.set(masteryStorageKey, JSON.stringify(initial));
  class Element {
    setAttribute() {}
    removeAttribute() {}
    scrollIntoView() {}
    innerHTML = '';
    textContent = '';
    open = false;
    disabled = false;
    value = '';
    hidden = false;
    dataset = {};
    children = new Map();
    querySelector(selector) {
      if (!this.children.has(selector)) this.children.set(selector, new Element());
      return this.children.get(selector);
    }
    querySelectorAll(selector) {
      return selector === 'details[id]' ? [this.querySelector('#mastery-optimizer')] : [];
    }
  }
  class Document extends EventTarget {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    }
    querySelectorAll() {
      return [];
    }
  }
  const document = new Document();
  globalThis.document = document;
  globalThis.CustomEvent = class extends Event {
    constructor(type, args) {
      super(type);
      this.detail = args.detail;
    }
  };
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => {
      if (failStorage) throw Error('quota');
      storage.set(key, value);
    },
  };
  let snapshot = {
    version: 2,
    capturedAt: Date.now(),
    player: {
      masteries: { xp: 7, enhance: 3, offline: 2 },
      collections: { 64: 1 },
      forgeLog: { 29: 1073741823 },
      bank: { 64: 99 },
    },
  };
  let reads = 0;
  document.addEventListener('dvi-character-request', (event) => {
    const request = JSON.parse(event.detail);
    if (request.action === 'read') reads++;
    document.dispatchEvent(
      new CustomEvent('dvi-character-response', {
        detail: JSON.stringify({ source: 'dvi-character-script', id: request.id, version: '2.4', snapshot }),
      }),
    );
  });
  try {
    const { renderMastery, applyMasteryRecommendation } = await import(
      '../src/pages/mastery/mastery-controls.js'
    );
    renderMastery('zh');
    const { setCharacterImportPage } = await import('../src/shared/character/import-controls.js');
    setCharacterImportPage('mastery');
    const host = document.getElementById('mastery-content'),
      get = (selector) => host.querySelector(selector);
    get('#mastery-optimizer').id = 'mastery-optimizer';
    get('#mastery-optimizer').open = true;
    const optimizer = document.getElementById('mastery-optimizer');
    assert.match(optimizer.innerHTML, /<summary id="mastery-optimizer-title">计算最优分配方案<\/summary>/);
    assert.match(host.innerHTML, /<aside\b[^>]*\bid="mastery-character-panel"/);
    assert.match(host.innerHTML, /class="character-build-heading"/);
    assert.match(host.innerHTML, /导入游戏角色/);
    assert.match(
      host.innerHTML,
      /class="mastery-rank-controls"><input[^>]+data-mastery-field="target"[^>]*><button data-mastery-action="plus"[^>]*>\+1<\/button><button data-mastery-action="minus"[^>]*>−1<\/button><button data-mastery-action="max"[^>]*>MAX<\/button>/,
    );
    await get('#mastery-import').onclick();
    assert.equal(reads, 1);
    const saved = JSON.parse(storage.get(masteryStorageKey));
    assert.equal(saved.current.xp, 7);
    assert.equal(saved.current.enhance, 3);
    assert.equal(saved.current.offline, 2);
    assert.equal(saved.current.rare, 0);
    assert.equal(saved.target.xp, 8);
    assert.equal(saved.target.enhance, 0);
    assert.equal(saved.planned, true);
    assert.equal(saved.mode, 'unlimited');
    assert.match(host.innerHTML, /id="mastery-total" type="number"[^>]+value="5337"/);
    assert.match(host.innerHTML, /<option value="unlimited" selected>/);
    assert.equal(saved.totalPoints, 5337);
    assert.equal(saved.budget, undefined);
    assert.match(get('#mastery-summary').innerHTML, />376<\/strong>/);
    assert.equal(saved.bank, undefined);
    assert.equal(saved.capturedAt, undefined);
    assert.equal(storage.get('dvi-simulator-v1'), 'combat sentinel');
    assert.match(get('#mastery-import-status').textContent, /已导入/);
    assert.equal(get('#mastery-optimizer').open, true);
    const previous = storage.get(masteryStorageKey);
    snapshot.player.masteries.xp = -1;
    await get('#mastery-import').onclick();
    assert.equal(storage.get(masteryStorageKey), previous);
    assert.match(get('#mastery-import-status').textContent, /已有配置保留/);
    snapshot = null;
    await get('#mastery-import').onclick();
    assert.match(get('#mastery-import-status').textContent, /没有角色数据/);
    renderMastery('en');
    assert.match(get('#mastery-import-status').textContent, /No character data/);
    assert.equal(get('#mastery-optimizer').open, true);
    assert.match(
      optimizer.innerHTML,
      /<summary id="mastery-optimizer-title">Calculate optimal allocation<\/summary>/,
    );
    snapshot = {
      version: 2,
      capturedAt: Date.now(),
      player: { masteries: { xp: 9 }, collections: {}, forgeLog: { 29: 1073741823 } },
    };
    failStorage = true;
    await get('#mastery-import').onclick();
    assert.equal(storage.get(masteryStorageKey), previous);
    assert.match(get('#mastery-save-note').textContent, /cannot be saved/);
    assert.match(get('#mastery-import-status').textContent, /Imported/);
    assert.match(host.innerHTML, /data-mastery-current="xp">9</);
    assert.match(get('#mastery-summary').innerHTML, />5,336<\/strong>/);
    assert.match(get('#mastery-summary').innerHTML, />376<\/strong>/);
    assert.match(get('#mastery-summary').innerHTML, />-4,960<\/strong>/);

    failStorage = false;
    host.onclick({ target: { closest: (selector) => (selector === '#mastery-reset' ? {} : null) } });
    assert.ok(host.innerHTML.indexOf('id="mastery-mode"') < host.innerHTML.indexOf('id="mastery-total"'));
    assert.doesNotMatch(
      host.innerHTML,
      /id="mastery-budget"|mastery-table|可用点数自动按|当前等级为已有精通/,
    );
    assert.match(host.innerHTML, /<label class="number-field" id="mastery-total-field">/);
    assert.doesNotMatch(host.innerHTML, /readonly/);
    assert.equal((host.innerHTML.match(/class="panel mastery-card"/g) || []).length, 10);
    const input = (id, value) => host.oninput({ target: { id, value, dataset: {} } });
    input('mastery-total', '120');
    let updated = JSON.parse(storage.get(masteryStorageKey));
    assert.equal(updated.totalPoints, 120);
    assert.equal(updated.budget, undefined);
    assert.match(get('#mastery-summary').innerHTML, />120<\/strong>/);
    input('mastery-total', '');
    assert.match(get('#mastery-issue').textContent, /cannot be blank/);
    assert.equal(JSON.parse(storage.get(masteryStorageKey)).totalPoints, 120);
    input('mastery-total', '240');
    assert.match(get('#mastery-summary').innerHTML, />240<\/strong>/);
    host.oninput({ target: { value: '2', dataset: { masteryField: 'current', masteryId: 'xp' } } });
    assert.match(get('#mastery-summary').innerHTML, />240<\/strong>/);
    assert.equal(JSON.parse(storage.get(masteryStorageKey)).current.xp, 0);
    assert.doesNotMatch(host.innerHTML, /data-mastery-field="current"/);
    assert.match(host.innerHTML, /data-mastery-current="xp"/);
    get('#mastery-mode').onchange({ target: { value: 'unlimited' } });
    host.onclick({ target: { closest: (selector) => (selector === '#mastery-zero-ranks' ? {} : null) } });
    updated = JSON.parse(storage.get(masteryStorageKey));
    assert.equal(updated.mode, 'unlimited');
    assert.equal(updated.totalPoints, 240);
    assert.ok(Object.values(updated.current).every((n) => n === 0));
    assert.ok(Object.values(updated.target).every((n) => n === 0));
    get('#mastery-mode').onchange({ target: { value: 'limited' } });
    input('mastery-total', '20');
    host.oninput({ target: { value: '1', dataset: { masteryField: 'target', masteryId: 'xp' } } });
    assert.match(get('#mastery-issue').textContent, /Over budget by 20/);
    await get('#mastery-import').onclick();
    updated = JSON.parse(storage.get(masteryStorageKey));
    assert.equal(updated.mode, 'limited');
    assert.equal(updated.totalPoints, 5336);
    assert.equal(updated.budget, undefined);

    const beforeApply = storage.get(masteryStorageKey),
      ranks = masteryDefaults().current;
    for (const bad of [{ ...ranks, xp: 201 }, { ...ranks, xp: -1 }, { ...ranks, unknown: 0 }, {}]) {
      assert.throws(() => applyMasteryRecommendation({ ranks: bad }));
      assert.equal(storage.get(masteryStorageKey), beforeApply);
    }
    assert.equal(
      applyMasteryRecommendation({ allocationMode: 'remaining', ranks: { ...ranks, xp: 8 } }).saveOK,
      true,
    );
    assert.equal(applyMasteryRecommendation({ ranks: { ...ranks, xp: 200 } }).saveOK, true);
    assert.equal(JSON.parse(storage.get(masteryStorageKey)).target.xp, 200);
    assert.match(get('#mastery-issue').textContent, /Over budget by 42,464/);
    assert.equal(applyMasteryRecommendation({ ranks }).saveOK, true);
    assert.equal(
      applyMasteryRecommendation({ allocationMode: 'remaining', ranks: { ...ranks, xp: 10 } }).saveOK,
      true,
    );
    updated = JSON.parse(storage.get(masteryStorageKey));
    assert.equal(updated.current.xp, 9);
    assert.equal(updated.target.xp, 10);
    assert.equal(updated.totalPoints, 5336);
    assert.equal(updated.mode, 'limited');
    applyMasteryRecommendation({ ranks: { ...ranks, xp: 1 } });
    updated = JSON.parse(storage.get(masteryStorageKey));
    assert.deepEqual(updated.current, JSON.parse(beforeApply).current);
    assert.equal(updated.target.xp, 1);
    assert.equal(updated.totalPoints, 5336);
    assert.equal(updated.mode, 'limited');
    const summary = () =>
      [...get('#mastery-summary').innerHTML.matchAll(/<span>(.*?)<\/span><strong>(.*?)<\/strong>/g)].map(
        ([, label, value]) => [label, value],
      );
    renderMastery('zh');
    assert.deepEqual(summary(), [
      ['总点数', '5,336'],
      ['方案已用', '40'],
      ['剩余点数', '5,296'],
    ]);
    get('#mastery-mode').onchange({ target: { value: 'unlimited' } });
    assert.deepEqual(summary(), [
      ['总点数', '5,336'],
      ['方案已分配', '40'],
      ['点数差额', '-5,296'],
    ]);
    input('mastery-total', '40');
    assert.deepEqual(summary(), [
      ['总点数', '40'],
      ['方案已分配', '40'],
      ['点数差额', '0'],
    ]);
    input('mastery-total', '39');
    assert.deepEqual(summary(), [
      ['总点数', '39'],
      ['方案已分配', '40'],
      ['点数差额', '+1'],
    ]);
    renderMastery('en');
    assert.deepEqual(summary(), [
      ['Total points', '39'],
      ['Points allocated by plan', '40'],
      ['Points difference', '+1'],
    ]);
    get('#mastery-mode').onchange({ target: { value: 'limited' } });
    assert.deepEqual(summary(), [
      ['Total points', '39'],
      ['Points used by plan', '40'],
      ['Remaining points', '-1'],
    ]);
    input('mastery-total', '5336');
    const validDraft = storage.get(masteryStorageKey);
    input('mastery-total', '');
    const invalidDraft = applyMasteryRecommendation({ ranks: { ...ranks, xp: 3 } });
    assert.equal(invalidDraft.invalidSettings, true);
    assert.equal(invalidDraft.saveOK, false);
    assert.equal(storage.get(masteryStorageKey), validDraft);
    assert.match(get('#mastery-save-note').textContent, /Enter valid total points/);
    assert.match(host.innerHTML, /data-mastery-id="xp" value="3"/);
    input('mastery-total', '5336');
    assert.equal(JSON.parse(storage.get(masteryStorageKey)).target.xp, 3);
    const savedBeforeFailure = storage.get(masteryStorageKey);
    failStorage = true;
    assert.equal(applyMasteryRecommendation({ ranks: { ...ranks, xp: 2 } }).saveOK, false);
    assert.equal(storage.get(masteryStorageKey), savedBeforeFailure);
    assert.match(get('#mastery-save-note').textContent, /cannot be saved/);
    assert.match(host.innerHTML, /data-mastery-id="xp" value="2"/);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else if (key === 'localStorage') Object.defineProperty(globalThis, key, value);
      else globalThis[key] = value;
    }
  }
});
