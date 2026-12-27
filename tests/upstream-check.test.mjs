import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkUpstream } from '../scripts/upstream-check.mjs';
import { client, dungeonWorker } from '../scripts/upstream-config.mjs';

const homepage = new URL('/', client.sourceInfo.sourceUrl).href;
const script = (path) => `<script crossorigin src="${path}" type="module"></script>`;
const { entry, zh } = client.sourceInfo.chunks;
const page = script(new URL(entry.sourceUrl).pathname);
const loader = readFileSync(entry.path, 'utf8');
const dictionary = readFileSync(zh.path);
const release = JSON.parse(readFileSync('vendor/dvi-version.json'));
const snapshot = readFileSync('vendor/game-original.js', 'utf8');
const worker = readFileSync(dungeonWorker.path);
const response = (data, type = 'application/javascript') =>
  new Response(data, { headers: { 'content-type': type + '; charset=utf-8' } });

function simulate({
  html = page,
  source = snapshot,
  body = worker,
  entrySource = loader,
  locale = dictionary,
  metadata = release,
} = {}) {
  const calls = [];
  const run = () =>
    checkUpstream(async (url, options) => {
      assert.equal(options.redirect, 'error');
      assert.equal(options.cache, 'no-store');
      calls.push(url);
      if (calls.length === 1) return response(html, 'text/html');
      if (calls.length === 2) return response(entrySource);
      if (url.endsWith('/version.json')) return response(JSON.stringify(metadata), 'application/json');
      if (url === zh.sourceUrl) return response(locale);
      return response(calls.length === 3 ? source : body);
    });
  return { calls, run };
}

test('reads the actual paired snapshots even when both URLs are unchanged', async () => {
  const { calls, run } = simulate();
  const report = await run();
  assert.deepEqual(calls, [
    homepage,
    entry.sourceUrl,
    client.sourceInfo.sourceUrl,
    homepage + 'version.json',
    zh.sourceUrl,
    dungeonWorker.sourceUrl,
  ]);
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
    entrySource: loader.replaceAll(
      new URL(client.sourceInfo.sourceUrl).pathname.split('/').at(-1),
      'main-new.js',
    ),
    source: snapshot.replace(dungeonWorker.path.split('/').at(-1), 'depthssim.worker-new.js'),
    metadata: { ...release, branch: 'release-1241', subject: 'Changelog 1.0.1241: test', dirty: false },
  });
  const report = await run();
  assert.deepEqual(calls, [
    homepage,
    homepage + 'assets/index-new.js',
    homepage + 'assets/main-new.js',
    homepage + 'version.json',
    zh.sourceUrl,
    homepage + 'assets/depthssim.worker-new.js',
  ]);
  assert.equal(report.version, '1.0.1241');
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
  assert.equal(calls.length, 3);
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
  await assert.rejects(simulate({ entrySource: 'not a client' }).run(), /main URL/);
  await assert.rejects(simulate({ body: '' }).run(), /Empty response/);
});

test('checks both chunks and rejects mismatched release metadata', async () => {
  for (const [key, changes] of [
    ['entry', { entrySource: loader + ' ' }],
    ['zh', { locale: dictionary + ' ' }],
  ]) {
    const result = await simulate(changes).run();
    assert.equal(result.status, 'changed');
    assert.equal(result.assets[key].contentChanged, true);
  }
  await assert.rejects(simulate({ metadata: { ...release, commit: '000000000' } }).run(), /commit mismatch/);
  await assert.rejects(simulate({ metadata: { ...release, branch: 'release-999' } }).run(), /changelog/);
  await assert.rejects(simulate({ metadata: { ...release, env: 'staging' } }).run(), /changelog/);
  await assert.rejects(
    simulate({
      metadata: { ...release, branch: 'release-1241', subject: 'Changelog 1.0.1241: test', dirty: true },
    }).run(),
    /changelog/,
  );
  await assert.rejects(simulate({ locale: 'const t={};' }).run(), /changelog/);
  await assert.rejects(simulate({ entrySource: loader + ';import("./main-extra.js")' }).run(), /main URL/);
});
