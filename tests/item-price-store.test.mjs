import test from 'node:test';
import assert from 'node:assert/strict';
import { priceDefaults, priceStorageKey, setItemPrice } from '../src/shared/prices/item-prices.js';

let sequence = 0;
async function withStore(storage, run) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    await run(await import(`../src/shared/prices/item-price-store.js?test=${++sequence}`));
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  }
}
test('price store restores the baseline format, including a locked zero and the auto-update choice', async () => {
  const values = new Map(),
    storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const state = setItemPrice(priceDefaults(), 1, 0);
  state.prices[1].locked = true;
  state.preferences.autoImport = false;
  await withStore(storage, (store) => store.updatePrices(state));
  await withStore(storage, (store) => assert.deepEqual(store.priceState(), state));
});
test('old, malformed and invalid v8 price data are silently replaced with defaults', async () => {
  const invalid = { ...priceDefaults(), preferences: {} };
  for (const raw of ['{"version":7}', '{', JSON.stringify(invalid)]) {
    const values = new Map([
      [priceStorageKey, raw],
      ['unrelated-setting', 'keep'],
    ]);
    let writes = 0;
    const storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        writes++;
        values.set(key, value);
      },
    };
    for (let load = 0; load < 2; load++) {
      await withStore(storage, (store) => {
        assert.deepEqual(store.priceState(), priceDefaults());
        assert.equal(store.priceSaveError(), null);
      });
    }
    assert.equal(writes, 1);
    assert.deepEqual(
      values,
      new Map([
        [priceStorageKey, JSON.stringify(priceDefaults())],
        ['unrelated-setting', 'keep'],
      ]),
    );
  }
});
test('failed reset exposes a save error and skips automatic import', async () => {
  const raw = '{"version":7}';
  const values = new Map([[priceStorageKey, raw]]);
  await withStore(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: () => {
        throw Error('quota');
      },
    },
    async (store) => {
      await assert.rejects(store.importAutomaticPrices(), /priceSaveFailed/);
      assert.deepEqual(store.priceState(), priceDefaults());
      assert.equal(values.get(priceStorageKey), raw);
    },
  );
});
test('failed save exposes an error while notifying consumers of the usable memory state', async () => {
  await withStore(
    {
      getItem: () => null,
      setItem: () => {
        throw Error('quota');
      },
    },
    (store) => {
      let notifications = 0;
      const unsubscribe = store.subscribePrices(() => notifications++),
        state = setItemPrice(priceDefaults(), 1, 36);
      store.updatePrices(state);
      assert.equal(store.priceState(), state);
      assert.equal(store.priceSaveError(), 'priceSaveFailed');
      assert.equal(notifications, 1);
      unsubscribe();
      store.updatePrices(state);
      assert.equal(notifications, 1);
    },
  );
});
test('market refresh shares requests and applies quotes to the latest locked price state', async () => {
  const oldFetch = globalThis.fetch;
  let respond,
    requests = 0;
  globalThis.fetch = () => {
    requests++;
    return new Promise((resolve) => (respond = resolve));
  };
  try {
    await withStore({ getItem: () => null, setItem: () => {} }, async (store) => {
      const first = store.refreshMarketPrices(),
        second = store.refreshMarketPrices();
      assert.equal(requests, 1);
      const current = setItemPrice(store.priceState(), 1, 77);
      current.prices[1].locked = true;
      store.updatePrices(current);
      respond({
        ok: true,
        json: async () => ({
          game: 'Deep Vein Idle',
          generatedAt: new Date().toISOString(),
          refreshSeconds: 60,
          items: { 1: { lowestSell: 3, highestBuy: 2 } },
        }),
      });
      await Promise.all([first, second]);
      assert.equal(store.priceState().prices[1].price, 77);
      assert.equal(store.priceState().quotes[1].ask.value, 3);
    });
  } finally {
    globalThis.fetch = oldFetch;
  }
});
test('market refresh fails atomically and allows the next request to retry', async () => {
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return requests === 1
      ? { ok: false }
      : {
          ok: true,
          json: async () => ({
            game: 'Deep Vein Idle',
            generatedAt: new Date().toISOString(),
            refreshSeconds: 60,
            items: { 1: { lowestSell: 3, highestBuy: 2 } },
          }),
        };
  };
  try {
    await withStore({ getItem: () => null, setItem: () => {} }, async (store) => {
      const original = store.priceState();
      await assert.rejects(store.refreshMarketPrices(), /marketHttpFailed/);
      assert.equal(store.priceState(), original);
      await store.refreshMarketPrices();
      assert.equal(requests, 2);
      assert.equal(store.priceState().quotes[1].ask.value, 3);
    });
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('market refresh rejects a full snapshot older than current quotes without writing', async () => {
  const oldFetch = globalThis.fetch,
    now = Date.now();
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      game: 'Deep Vein Idle',
      generatedAt: new Date(now - 1000).toISOString(),
      refreshSeconds: 60,
      items: { 1: { lowestSell: 3, highestBuy: 2 } },
    }),
  });
  try {
    await withStore({ getItem: () => null, setItem: () => {} }, async (store) => {
      const current = priceDefaults();
      current.quotes = { 1: { ask: { value: 9, capturedAt: now }, bid: { value: 8, capturedAt: now } } };
      store.updatePrices(current);
      await assert.rejects(store.refreshMarketPrices(), /marketStale/);
      assert.equal(store.priceState(), current);
    });
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('automatic import respects the five-minute boundary across reloads while refreshing quotes and preserving locks', async () => {
  const values = new Map(),
    storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return {
      ok: true,
      json: async () => ({
        game: 'Deep Vein Idle',
        generatedAt: new Date().toISOString(),
        refreshSeconds: 60,
        items: {
          1: { lowestSell: 90, highestBuy: 20, avg7d: 30, avg30d: 25 },
          2: { lowestSell: 80, highestBuy: 10, avg7d: 40, avg30d: 35 },
        },
      }),
    };
  };
  try {
    const at = Date.now();
    await withStore(storage, async (store) => {
      const state = setItemPrice(priceDefaults(), 1, 77);
      state.prices[1].locked = true;
      store.updatePrices(state);
      const first = store.importAutomaticPrices(at),
        duplicate = store.importAutomaticPrices(at);
      assert.equal(await duplicate, null);
      await first;
      assert.equal(requests, 1);
      assert.equal(store.priceState().prices[1].price, 77);
      assert.equal(store.priceState().prices[2], undefined);
      assert.equal(store.priceState().quotes[2].avg7d.value, 40);
    });
    await withStore(storage, async (store) => {
      assert.equal(await store.importAutomaticPrices(at), null);
      assert.equal(requests, 1);
      assert.equal(await store.importAutomaticPrices(at + 299999), null);
      assert.equal(requests, 1);
      await store.importAutomaticPrices(at + 300000);
      assert.equal(requests, 2);
    });
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('automatic import resumes after a reset and throttles failed requests', async () => {
  const values = new Map([[priceStorageKey, '{"version":7}']]),
    storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return { ok: false };
  };
  try {
    await withStore(storage, async (store) => {
      const before = store.priceState();
      await assert.rejects(store.importAutomaticPrices(), /marketHttpFailed/);
      assert.equal(store.priceState(), before);
    });
    await withStore(storage, async (store) => {
      assert.equal(await store.importAutomaticPrices(), null);
      assert.equal(requests, 1);
      await assert.rejects(store.refreshMarketPrices(), /marketHttpFailed/);
      assert.equal(requests, 2);
    });
    await withStore(storage, async (store) => {
      const at = Number(values.get(store.priceAutoImportTimeKey));
      await assert.rejects(store.importAutomaticPrices(at + 300000), /marketHttpFailed/);
      assert.equal(requests, 3);
    });
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('automatic import skips when disabled and reports inaccessible storage', async () => {
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    throw Error('unexpected');
  };
  try {
    const state = priceDefaults();
    state.preferences.autoImport = false;
    const values = new Map([['dvi-item-prices-v1', JSON.stringify(state)]]);
    await withStore(
      { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
      async (store) => assert.equal(await store.importAutomaticPrices(), null),
    );
    let writes = 0;
    await withStore(
      {
        getItem: () => {
          throw Error('denied');
        },
        setItem: () => writes++,
      },
      async (store) => assert.rejects(store.importAutomaticPrices(), /priceReadFailed/),
    );
    await withStore(
      {
        getItem: () => null,
        setItem: () => {
          throw Error('quota');
        },
      },
      async (store) => assert.rejects(store.importAutomaticPrices(), /priceAutoImportStorageFailed/),
    );
    assert.equal(writes, 0);
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('automatic import reports price saving failure after receiving valid quotes', async () => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      game: 'Deep Vein Idle',
      generatedAt: new Date().toISOString(),
      refreshSeconds: 60,
      items: { 1: { lowestSell: 90, highestBuy: 20, avg7d: 30, avg30d: 25 } },
    }),
  });
  try {
    await withStore(
      {
        getItem: () => null,
        setItem: (key) => {
          if (key === 'dvi-item-prices-v1') throw Error('quota');
        },
      },
      async (store) => {
        await assert.rejects(store.importAutomaticPrices(), /priceSaveFailed/);
        assert.equal(store.priceState().prices[1], undefined);
        assert.equal(store.priceState().quotes[1].avg7d.value, 30);
      },
    );
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('disabled automatic import leaves attempt time unset and allows a later visit after enabling', async () => {
  const state = priceDefaults();
  state.preferences.autoImport = false;
  const values = new Map([['dvi-item-prices-v1', JSON.stringify(state)]]);
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return { ok: false };
  };
  try {
    await withStore(
      { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
      async (store) => {
        assert.equal(await store.importAutomaticPrices(), null);
        assert.equal(values.has(store.priceAutoImportTimeKey), false);
        assert.equal(requests, 0);
        store.updatePrices({
          ...store.priceState(),
          preferences: { ...store.priceState().preferences, autoImport: true },
        });
        await assert.rejects(store.importAutomaticPrices(), /marketHttpFailed/);
        assert.equal(requests, 1);
      },
    );
  } finally {
    globalThis.fetch = oldFetch;
  }
});
