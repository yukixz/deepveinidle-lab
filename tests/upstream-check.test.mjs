import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkUpstream } from '../scripts/upstream-check.mjs';
import { client, dungeonWorker } from '../scripts/upstream-config.mjs';

const homepage = new URL('/', client.sourceInfo.sourceUrl).href;
const script = (path) => `<script crossorigin src="${path}" type="module"></script>`;
const page = script(new URL(client.sourceInfo.sourceUrl).pathname);
const snapshot = readFileSync('vendor/game-original.js', 'utf8');
const worker = readFileSync(dungeonWorker.path);
const response = (data, type = 'application/javascript') =>
  new Response(data, { headers: { 'content-type': type + '; charset=utf-8' } });

function simulate({ html = page, source = snapshot, body = worker } = {}) {
  const calls = [];
  const run = () =>
    checkUpstream(async (url, options) => {
      assert.equal(options.redirect, 'error');
      assert.equal(options.cache, 'no-store');
      calls.push(url);
      if (calls.length === 1) return response(html, 'text/html');
      return response(calls.length === 2 ? source : body);
    });
  return { calls, run };
}

test('reads the actual paired snapshots even when both URLs are unchanged', async () => {
  const { calls, run } = simulate();
  const report = await run();
  assert.deepEqual(calls, [homepage, client.sourceInfo.sourceUrl, dungeonWorker.sourceUrl]);
  assert.equal(report.status, 'unchanged');
  assert.equal(report.version, client.sourceInfo.changelogVersion);
  assert.equal(report.assets.client.sha256, client.sourceInfo.sha256);
  assert.equal(report.assets.dungeonWorker.sha256, dungeonWorker.sha256);
});

test('detects same-name content changes independently of version and never runs scripts', async () => {
  for (const key of ['client', 'dungeonWorker']) {
    const trap = '\nthrow Error("do not execute")';
    const { run } = simulate(key === 'client' ? { source: snapshot + trap } : { body: worker + trap });
    const { status, assets, version } = await run();
    assert.equal(status, 'changed');
    assert.equal(version, client.sourceInfo.changelogVersion);
    for (const [name, asset] of Object.entries(assets)) {
      assert.equal(asset.urlChanged, false);
      assert.equal(asset.contentChanged, name === key);
    }
  }
});

test('follows the new client and its Worker, including URL-only changes', async () => {
  const newPage = script('/assets/index-new.js');
  const { run, calls } = simulate({
    html: newPage,
    source:
      '[{version:"2.0.0",date:"2026-12-25",title:"Deep Vein 2.0.0"}];new URL("/assets/depthssim.worker-new.js",import.meta.url)',
  });
  const report = await run();
  assert.deepEqual(calls, [
    homepage,
    homepage + 'assets/index-new.js',
    homepage + 'assets/depthssim.worker-new.js',
  ]);
  assert.equal(report.version, '2.0.0');
  assert.equal(report.assets.dungeonWorker.urlChanged, true);
  assert.equal(report.assets.dungeonWorker.contentChanged, false);
  assert.equal((await simulate({ html: newPage }).run()).status, 'changed');
});

test('fails before following missing, ambiguous or external script URLs', async () => {
  for (const html of [
    '<html></html>',
    page + script('/assets/index-other.js'),
    script('https://other.example/assets/index-x.js'),
  ]) {
    const { calls, run } = simulate({ html });
    await assert.rejects(run, /client URL/);
    assert.deepEqual(calls, [homepage]);
  }
  const { calls, run } = simulate({
    source: snapshot + ';new URL("/assets/depthssim.worker-extra.js",import.meta.url)',
  });
  await assert.rejects(run, /dungeon Worker URL/);
  assert.equal(calls.length, 2);
});

test('network and parsing failures cannot be reported as an unchanged snapshot', async () => {
  await assert.rejects(
    checkUpstream(async () => {
      throw Error('offline');
    }),
    /offline/,
  );
  await assert.rejects(
    checkUpstream(async () => new Response(null, { status: 503 })),
    /HTTP 503/,
  );
  await assert.rejects(
    checkUpstream(async () => response('<html>')),
    /Content-Type/,
  );
  await assert.rejects(simulate({ source: 'not a client' }).run(), /changelog/);
  await assert.rejects(simulate({ body: '' }).run(), /Empty response/);
});
