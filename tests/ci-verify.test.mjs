import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTargets } from '../scripts/ci-verify.mjs';
import path from 'node:path';
const exact = 'https://abcdef12.dvi-lab.pages.dev';
test('CI runs smoke on the alias and checks assets only on production exact URL', async () => {
  for (const channel of ['production', 'preview']) {
    const calls = [];
    const result = verifyTargets(channel, exact, async (url, out, options) => {
      calls.push([url, path.basename(out), options.mode]);
      assert.equal(options.analytics, 'exclude');
      assert.deepEqual(options.readiness, { timeoutMs: 60000, intervalMs: 2000 });
      throw Error(options.mode);
    });
    const production = channel === 'production';
    await assert.rejects(result, production ? /exact: assets\nchannel: smoke/ : /^Error: channel: smoke$/);
    assert.deepEqual(calls, [
      ...(production ? [[exact, 'verify-exact', 'assets']] : []),
      [
        production ? 'https://dvi-lab.pages.dev' : 'https://preview.dvi-lab.pages.dev',
        'verify-channel',
        'smoke',
      ],
    ]);
  }
});
test('CI never guesses an origin or channel', async () => {
  await assert.rejects(verifyTargets('unknown', exact, assert.fail), /channel/);
  await assert.rejects(
    verifyTargets('production', 'https://dvi-lab.pages.dev', assert.fail),
    /exact deployment/,
  );
});
