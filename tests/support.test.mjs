import test from 'node:test';
import assert from 'node:assert/strict';
import { supportDatabase } from './helpers/support-db.mjs';

function fixture(t) {
  const { db, handle } = supportDatabase();
  t.after(() => db.close());
  const call = (method, body, token = 'test-admin', path = '/api/admin/support') =>
    handle(
      new Request('https://example.org' + path, {
        method,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  const read = async (publicList = false) => {
    const response = await call(
      'GET',
      undefined,
      publicList ? '' : 'test-admin',
      publicList ? '/api/support' : '/api/admin/support',
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), publicList ? 'public, max-age=300' : 'no-store');
    return (await response.json()).rows;
  };
  return { call, read };
}
const gift = { cents: 1000, at: 1234567890000, isPublic: true, nickname: 'Alice' };
test('statistics and tips share a single administrator key and reject unauthorized writes', async (t) => {
  const { call, read } = fixture(t);
  assert.equal((await call('GET', undefined, 'test-admin', '/api/usage-stats')).status, 200);
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE'])
    for (const key of ['', 'invalid']) {
      const response = await call(method, method === 'GET' ? undefined : gift, key);
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
  for (const patch of [
    { cents: 0 },
    { cents: 1.2 },
    { at: -3 },
    { nickname: ' ' },
    { nickname: 'x'.repeat(49) },
    { isPublic: 'false' },
    { supporterId: 123 },
  ]) {
    assert.equal((await call('POST', { ...gift, ...patch })).status, 400);
  }
  assert.equal((await call('POST', gift, '', '/api/support')).status, 405);
  assert.deepEqual(await read(), []);
});
test('public totals exclude anonymous entries, preserve distinct namesakes and order ties by attainment', async (t) => {
  const { call, read } = fixture(t);
  const add = async (patch) => assert.equal((await call('POST', { ...gift, ...patch })).status, 204);
  await add({ isPublic: false, nickname: 'never expose', cents: 5500 });
  assert.deepEqual(await read(true), []);
  assert.equal((await read())[0].nickname, null);
  await add({});
  const { supporterId } = (await read())[0];
  await add({ nickname: 'Bob', at: gift.at + 1000, cents: 2000 });
  await add({ nickname: 'ignored', at: gift.at + 2000, supporterId });
  await add({ nickname: 'Alice', cents: 15 });
  assert.deepEqual(await read(true), [
    { nickname: 'Bob', cents: 2000 },
    { nickname: 'Alice', cents: 2000 },
    { nickname: 'Alice', cents: 15 },
  ]);
  const other = (await read()).find((row) => row.cents === 15);
  assert.equal(
    (await call('PATCH', { action: 'merge', supporterId: other.supporterId, target: supporterId })).status,
    204,
  );
  assert.equal((await call('PATCH', { action: 'rename', supporterId, nickname: 'A' })).status, 204);
  assert.deepEqual((await read(true))[0], { nickname: 'A', cents: 2015 });
  assert.equal((await call('PATCH', { ...gift, id: other.id, isPublic: false })).status, 204);
  assert.equal((await call('PATCH', { ...gift, id: other.id, supporterId, cents: 501 })).status, 204);
  assert.deepEqual((await read(true))[0], { nickname: 'A', cents: 2501 });
  assert.equal((await call('DELETE', { id: other.id })).status, 204);
  assert.equal((await call('DELETE', { id: other.id })).status, 404);
  assert.equal((await call('POST', { ...gift, supporterId: other.supporterId })).status, 404);
  assert.deepEqual(await read(true), [
    { nickname: 'Bob', cents: 2000 },
    { nickname: 'A', cents: 2000 },
  ]);
});
