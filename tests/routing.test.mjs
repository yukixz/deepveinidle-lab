import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { combatAliases, combatRedirectStatus, routes, checkRedirects } from '../scripts/release-common.mjs';
import { sectionForPath } from '../src/core/routes.js';

const root = new URL('../', import.meta.url);

test('the client recognizes tool URLs and leaves aliases and missing paths to the server', async () => {
  for (const pathname of ['/admin', '/admin/']) assert.equal(sectionForPath(pathname), 'admin');
  for (const pathname of routes) assert.equal(sectionForPath(pathname), pathname.replaceAll('/', ''));
  for (const pathname of [
    ...combatAliases,
    '/collection',
    '/collection/',
    '/missing',
    '/missing/nested/',
    '/COMBAT',
    '/combat//',
    '//gather',
  ]) {
    assert.equal(sectionForPath(pathname), null, pathname);
  }
  await checkRedirects(fileURLToPath(root));
});

test('local HTTP server redirects combat aliases, serves 404s and preserves access restrictions', async (t) => {
  const child = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timed out')), 10000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    let stderr = '';
    child.stderr.on('data', (data) => {
      stderr += data;
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited (${code}): ${stderr}`));
    });
    child.stdout.on('data', (data) => {
      const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
  });
  for (const route of routes) {
    const response = await fetch(base + route, { redirect: 'manual' });
    assert.equal(response.status, 200, route);
    assert.match(response.headers.get('content-type'), /text\/html/);
    await response.arrayBuffer();
  }
  for (const route of [...combatAliases, '/?unused=1']) {
    const response = await fetch(base + route, { redirect: 'manual' });
    assert.equal(response.status, combatRedirectStatus, route);
    assert.equal(response.headers.get('location'), '/combat' + new URL(route, base).search);
    const followed = await fetch(base + route);
    assert.equal(new URL(followed.url).pathname, '/combat');
    assert.equal(followed.status, 200);
    await followed.arrayBuffer();
  }
  const notFound = await fs.readFile(new URL('404.html', root), 'utf8');
  for (const route of [
    '/formulas',
    '/collection',
    '/collection/?unused=1',
    '/missing',
    '/missing/nested/?unused=1',
    '/src/missing.js',
    '/vendor/missing.js',
  ]) {
    const response = await fetch(base + route, { redirect: 'manual' });
    assert.equal(response.status, 404, route);
    assert.equal(response.headers.get('location'), null);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.equal(await response.text(), notFound);
  }
  const asset = await fetch(base + '/src/app.js');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type'), /javascript/);
  await asset.arrayBuffer();
  for (const route of [
    '/AGENTS.md',
    '/docs/shared.md',
    '/reports/README.md',
    '/.git/config',
    '/node_modules/test.js',
  ]) {
    const response = await fetch(base + route, { redirect: 'manual' });
    assert.equal(response.status, 403, route);
    await response.arrayBuffer();
  }
});
