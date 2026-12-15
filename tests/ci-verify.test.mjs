import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTargets } from '../scripts/ci-verify.mjs';
import path from 'node:path';
const exact = 'https://abcdef12.dvi-lab.pages.dev';
test('CI checks both origins with separate evidence and shared input, even on failure', async () => {
  for (const channel of ['production', 'preview']) {
    const calls = [];
    const result = verifyTargets(channel, exact, async (root, receipt, pkg, url, out, options) => {
      calls.push({ receipt, pkg, url, out, options });
      await Promise.resolve();
      if (url === exact) throw Error('exact failure');
      throw Error('alias failure');
    });
    assert.equal(calls.length, 2);
    await assert.rejects(result, /exact: exact failure\nchannel: alias failure/);
    assert.equal(calls[0].url, exact);
    assert.equal(
      calls[1].url,
      channel === 'production' ? 'https://dvi-lab.pages.dev' : 'https://preview.dvi-lab.pages.dev',
    );
    assert.equal(calls[0].pkg, calls[1].pkg);
    assert.equal(calls[0].receipt, calls[1].receipt);
    assert.deepEqual(
      calls.map((c) => path.basename(c.out)),
      ['verify-exact', 'verify-channel'],
    );
    assert.ok(calls.every((c) => c.options.analytics === 'exclude'));
    for (const { options } of calls)
      assert.deepEqual(options.readiness, { timeoutMs: 60_000, intervalMs: 2000 });
  }
});
test('CI never guesses an origin or channel', async () => {
  await assert.rejects(verifyTargets('unknown', exact, assert.fail), /channel/);
  await assert.rejects(
    verifyTargets('production', 'https://dvi-lab.pages.dev', assert.fail),
    /exact deployment/,
  );
});
