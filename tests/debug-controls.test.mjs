import test from 'node:test';
import assert from 'node:assert/strict';
import { preset } from '../src/shared/combat/model.js';
import { createScenario } from '../src/shared/combat/simulation.js';

test('debug configuration download preserves captured fields and reports errors', async () => {
  const original = { document: globalThis.document, CustomEvent: globalThis.CustomEvent };
  const originalURL = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  const elements = new Map();
  const host = {
    innerHTML: '',
    querySelector: (id) => {
      if (!elements.has(id)) elements.set(id, {});
      return elements.get(id);
    },
  };
  let blob,
    download,
    clicked = false;
  class Document extends EventTarget {
    getElementById() {
      return host;
    }
    querySelectorAll() {
      return [];
    }
    body = { append() {} };
    createElement() {
      return {
        click() {
          clicked = true;
          download = this.download;
        },
        remove() {},
      };
    }
  }
  globalThis.document = new Document();
  globalThis.CustomEvent = class extends Event {
    constructor(type, args) {
      super(type);
      this.detail = args.detail;
    }
  };
  URL.createObjectURL = (value) => {
    blob = value;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {};
  const player = createScenario(preset('ranged')).player,
    capturedAt = Date.now();
  let source = {
    version: 2,
    capturedAt,
    player,
    worldBuffsVersion: 1,
    worldTick: 100,
    worldBuffs: [{ fromTick: 0, toTick: 200, xpMult: 1.3525, rarityMult: 1.7075 }],
  };
  document.addEventListener('dvi-character-request', (event) => {
    const request = JSON.parse(event.detail);
    document.dispatchEvent(
      new CustomEvent('dvi-character-response', {
        detail: JSON.stringify({
          source: 'dvi-character-script',
          id: request.id,
          version: '2.4',
          snapshot: source,
        }),
      }),
    );
  });
  try {
    const { renderDebug } = await import('../src/pages/debug/debug-controls.js');
    let language = 'zh';
    const callbacks = { refresh: () => renderDebug(language, callbacks) };
    callbacks.refresh();
    assert.doesNotMatch(host.innerHTML, /character-import\.user\.js|type="file"|data-debug-import/);
    await host.querySelector('#debug-export-config').onclick();
    assert.ok(clicked);
    assert.equal(download, `dvi-character-config-${capturedAt}.json`);
    assert.deepEqual(JSON.parse(await blob.text()), JSON.parse(JSON.stringify(source)));
    language = 'en';
    callbacks.refresh();
    assert.match(host.innerHTML, /Export to file/);
    assert.doesNotMatch(host.innerHTML, /type="file"|data-debug-import/);
    source = { version: 2, capturedAt, player: null };
    clicked = false;
    await host.querySelector('#debug-export-config').onclick();
    assert.equal(clicked, false);
    assert.match(host.querySelector('#debug-export-status').textContent, /Incompatible/);
  } finally {
    URL.createObjectURL = originalURL.create;
    URL.revokeObjectURL = originalURL.revoke;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
