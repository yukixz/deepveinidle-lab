import test from 'node:test';
import { verifyCache, assetCache, entryCache } from '../scripts/cache-policy.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import {
  combatAliases,
  combatRedirectStatus,
  routes,
  distributionFiles,
  copiedFiles,
  filesIn,
  checkDocs,
  runLogged,
  markdownAnchors,
} from '../scripts/release-common.mjs';
import { verify } from '../scripts/release.mjs';
import {
  notFoundPaths,
  verifyHttp,
  verifyUsageRoute,
  normalizeHostedHtml,
} from '../scripts/release-http.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dvi-release-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const dir of ['docs', 'src', '.test-artifacts']) await fs.mkdir(path.join(root, dir));
  for (const [name, text] of Object.entries({
    '404.html': '<!doctype html><html><body>Page not found</body></html>',
    'README.md': '# Readme\n\n[Docs](docs/topic.md#内容)',
    'DESIGN.md': '# Design',
    'AGENTS.md': '# Agents',
    'docs/topic.md': '# 内容',
  }))
    await fs.writeFile(path.join(root, name), text);
  const dist = path.join(root, 'dist');
  for (const file of [...copiedFiles, 'index.html', 'assets/app-12345678.js']) {
    const target = path.join(dist, file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    if (file === 'index.html')
      await fs.writeFile(
        target,
        '<html><body><script type="module" src="/assets/app-12345678.js"></script></body></html>',
      );
    else if (file === '404.html') await fs.copyFile(path.join(root, file), target);
    else await fs.writeFile(target, file === 'assets/app-12345678.js' ? 'compiled' : file);
  }
  return { root };
}
test('logged checks preserve complete output, nonzero exit and bounded timeout', async (t) => {
  const { root } = await fixture(t),
    log = path.join(root, 'process.log');
  const failed = await runLogged(
    process.execPath,
    ['-e', 'console.log("before");console.error("failure detail");process.exit(7)'],
    { cwd: root, log },
  );
  assert.equal(failed.exitCode, 7);
  assert.match(await fs.readFile(log, 'utf8'), /before\nfailure detail/);
  const timed = await runLogged(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {
    cwd: root,
    log,
    timeout: 100,
  });
  assert.equal(timed.timedOut, true);
  assert.notEqual(timed.exitCode, 0);
});
test('documentation checks resolve Chinese/duplicate anchors and reject broken links', async (t) => {
  const { root } = await fixture(t);
  assert.deepEqual(await checkDocs(root), { documents: 4, links: 1 });
  assert.ok(markdownAnchors('# 内容\n# 内容\n<a id="legacy"></a>').has('内容-1'));
  await fs.writeFile(path.join(root, 'README.md'), '[missing](docs/topic.md#不存在)');
  await assert.rejects(checkDocs(root), /Missing document anchor/);
  await fs.writeFile(path.join(root, 'README.md'), '[missing](missing.md)');
  await assert.rejects(checkDocs(root), /ENOENT/);
});
test('linked files cannot be uploaded from dist', async (t) => {
  const { root } = await fixture(t),
    entry = path.join(root, 'dist/src/linked.js');
  try {
    await fs.symlink(path.join(root, 'README.md'), entry, 'file');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    t.diagnostic('Windows denied symlink creation; simulating the linked directory entry.');
    const readdir = fs.readdir;
    t.mock.method(fs, 'readdir', async (directory, options) => {
      const entries = await readdir(directory, options);
      if (directory === path.dirname(entry))
        entries.push({ name: path.basename(entry), isSymbolicLink: () => true });
      return entries;
    });
  }
  await assert.rejects(distributionFiles(path.join(root, 'dist')), /Symbolic link/);
});
async function servePackage(t, root, respond) {
  const server = http.createServer(async (req, res) => {
    if (respond(req.url, res)) return;
    const url = new URL(req.url, 'http://localhost');
    if (combatAliases.includes(url.pathname)) {
      res.writeHead(combatRedirectStatus, { Location: '/combat' + url.search });
      res.end();
      return;
    }
    if (notFoundPaths.includes(req.url)) {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end(await fs.readFile(path.join(root, '404.html')));
      return;
    }
    const file = routes.includes(req.url) ? 'index.html' : req.url.slice(1);
    res.writeHead(200, {
      'Cache-Control': file.startsWith('assets/') ? assetCache : entryCache,
      'Content-Type': file === 'index.html' ? 'text/html' : 'text/javascript',
    });
    res.end(await fs.readFile(path.join(root, file)));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('HTTP checks verify all routes, content and asset hashes and reject route/version-page substitution', async (t) => {
  const { root } = await fixture(t);
  const dist = path.join(root, 'dist');
  let mode = 'valid';
  const base = await servePackage(t, dist, (route, res) => {
    if (route === '/api/usage' || route === '/api/snapshot')
      return res.writeHead(mode === 'valid' ? 405 : 302, { Allow: 'POST', Location: '/combat' }).end();
    if (mode === 'unknown-fallback' && notFoundPaths.includes(route)) return res.end();
    if (mode === 'redirect' && route === '/combat') return res.writeHead(302, { Location: '/' }).end();
    if (mode === 'html' && routes.includes(route))
      return res
        .writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': entryCache })
        .end('<html>wrong</html>');
    if (route === '/assets/app-12345678.js') {
      if (mode === 'wrong-cache') return res.writeHead(200, { 'Cache-Control': entryCache }).end('compiled');
      if (mode === 'corrupt') return res.writeHead(200, { 'Cache-Control': assetCache }).end('wrong');
    }
  });
  const manifest = await distributionFiles(dist);
  const result = await verifyHttp(base, dist, manifest);
  assert.equal(result.routes, routes.length);
  assert.equal(result.assets, 3);
  assert.equal(result.notFound, notFoundPaths.length);
  assert.equal(await verifyUsageRoute(base), 405);
  for (const [value, error] of [
    ['redirect', /HTTP 302/],
    ['unknown-fallback', /expected HTTP 404/],
    ['wrong-cache', /unexpected Cache-Control/],
    ['corrupt', /byte length mismatch|SHA-256 mismatch/],
    ['html', /unexpected HTML content/],
  ]) {
    mode = value;
    await assert.rejects(verifyHttp(base, dist, manifest), error);
  }
  await assert.rejects(verifyUsageRoute(base), /must be served by the Pages Function/);
});

test('exact origin checks assets without Functions, smoke checks Functions without downloading all assets', async (t) => {
  const { root } = await fixture(t);
  const dist = path.join(root, 'dist');
  const out = path.join(root, 'verify');
  const paths = [];
  const base = await servePackage(t, dist, (route, res) => {
    paths.push(route);
    if (route.startsWith('/api/')) return res.writeHead(500).end();
  });
  await verify(base, out, { dist, mode: 'assets' });
  assert.ok(paths.includes('/assets/app-12345678.js'));
  assert.ok(!paths.some((route) => route.startsWith('/api/')));
  paths.length = 0;
  await assert.rejects(verify(base, out, { dist, mode: 'smoke' }), /must be served by the Pages Function/);
  assert.ok(paths.includes('/api/usage'));
  assert.ok(!paths.includes('/assets/app-12345678.js'));
});
test('manual verification requires a target and rejects unknown modes', async () => {
  await assert.rejects(verify(undefined, 'unused'), /--url/);
  await assert.rejects(
    verify('https://example.com', 'unused', { mode: 'unknown' }),
    /Unknown verification mode/,
  );
});

async function serveCandidate(t, respond) {
  const { root } = await fixture(t);
  const dist = path.join(root, 'dist');
  const out = path.join(root, '.test-artifacts/verify');
  const base = await servePackage(t, dist, respond);
  return { out, run: (readiness) => verify(base, out, { dist, readiness }) };
}

test('CI waits for stale entry points and missing Functions, then enforces all normal checks', async (t) => {
  const affected = [
    '/craft/',
    '/api/usage',
    '/api/snapshot',
    '/api/usage-stats',
    '/api/admin/support',
    '/api/support',
  ];
  const pending = new Set(affected);
  const { out, run } = await serveCandidate(t, (route, res) => {
    if (pending.delete(route)) {
      if (route === '/craft/')
        return res
          .writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': entryCache })
          .end('<html><script type="module" crossorigin src="/assets/app-3RFH4Tlb.js"></script></html>');
      return res.writeHead(404).end();
    }
    if (route === '/api/usage' || route === '/api/snapshot')
      return res.writeHead(405, { Allow: 'POST' }).end();
    if (route === '/api/usage-stats' || route === '/api/admin/support')
      return res.writeHead(401, { 'Cache-Control': 'no-store' }).end();
    if (route === '/api/support') return res.writeHead(503).end();
  });
  await assert.rejects(run({ timeoutMs: 5000, intervalMs: 5 }), /Support leaderboard unavailable/);
  const result = JSON.parse(await fs.readFile(path.join(out, 'verify.json'), 'utf8'));
  assert.deepEqual(
    result.retries.map((entry) => entry.route),
    affected,
  );
  assert.match(result.error, /503/);
});
test('CI records the affected route when deployment readiness expires', async (t) => {
  const { out, run } = await serveCandidate(t, (route, res) => {
    if (route === '/api/usage' || route === '/api/snapshot') return res.writeHead(404).end();
  });
  await assert.rejects(run({ timeoutMs: 100, intervalMs: 200 }), /\/api\/usage.*404.*timed out/);
  assert.match(await fs.readFile(path.join(out, 'verify.json'), 'utf8'), /\/api\/usage.*404/);
});
test('a stale entry must not mask a broken page in the same HTTP batch', async (t) => {
  const { run } = await serveCandidate(t, (route, res) => {
    if (route === '/combat')
      return res
        .writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': entryCache })
        .end('<html><script type="module" src="/assets/app-3RFH4Tlb.js"></script></html>');
    if (route === '/gather') return res.writeHead(500).end();
  });
  await assert.rejects(run({ timeoutMs: 100, intervalMs: 200 }), /\/gather: HTTP 500/);
});
test('only known analytics injection and inter-tag whitespace are normalized', () => {
  const base = '<html><body>Content</body></html>';
  const injected =
    '<html>\n<body>Content<script defer src="https://static.cloudflareinsights.com/beacon.min.js/v123" data-cf-beacon="{}"></script></body></html>';
  assert.equal(normalizeHostedHtml(injected), normalizeHostedHtml(base));
  assert.equal(
    normalizeHostedHtml(
      injected
        .replace('<script', '<!-- Cloudflare Pages Analytics --><script')
        .replace('</script>', '</script><!-- Cloudflare Pages Analytics -->'),
    ),
    normalizeHostedHtml(base),
  );
  assert.notEqual(
    normalizeHostedHtml(base.replace('</body>', '<!-- Unknown hosting change --></body>')),
    normalizeHostedHtml(base),
  );
  assert.notEqual(normalizeHostedHtml(base.replace('Content', 'Different')), normalizeHostedHtml(base));
  assert.notEqual(
    normalizeHostedHtml(
      base.replace('</body>', '<script src="https://other.example/evil.js"></script></body>'),
    ),
    normalizeHostedHtml(base),
  );
});

test('hidden and unknown production files are refused', async (t) => {
  const { root } = await fixture(t);
  const dist = path.join(root, 'dist');
  for (const name of ['src/.env', 'src/notes.md', 'assets/app-12345678.js.map', 'src/app.js']) {
    const file = path.join(dist, name);
    await fs.writeFile(file, 'private');
    await assert.rejects(distributionFiles(dist), /Not a production file/);
    await fs.unlink(file);
  }
});
test('symbolic source directories are refused', async (t) => {
  const { root } = await fixture(t),
    source = path.join(root, 'src'),
    target = path.join(root, '.test-artifacts', 'source');
  await fs.rename(source, target);
  try {
    await fs.symlink(target, source, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    t.diagnostic('Windows denied junction creation; simulating the linked source directory.');
    const lstat = fs.lstat;
    t.mock.method(fs, 'lstat', (file, options) =>
      file === source ? { isSymbolicLink: () => true } : lstat(file, options),
    );
  }
  await assert.rejects(filesIn(root, 'src'), /Symbolic directory/);
});

test('local verification reports server startup failure without hanging or claiming success', async (t) => {
  const { root } = await fixture(t),
    script = path.resolve('scripts/release-local.mjs'),
    log = path.join(root, 'local-failure.log');
  const result = await runLogged(process.execPath, [script], { cwd: root, log, timeout: 5000 });
  assert.equal(result.timedOut, false);
  assert.notEqual(result.exitCode, 0);
  assert.match(await fs.readFile(log, 'utf8'), /Local server exited/);
  assert.match(
    await fs.readFile(path.join(root, '.test-artifacts/ci/local/server.log'), 'utf8'),
    /Cannot find module/,
  );
});

test('only hashed assets use immutable caching', () => {
  const worker = '/assets/dungeon-observed-worker-12345678.js';
  verifyCache(worker, 'immutable, public, max-age=31536000');
  for (const route of ['/combat', '/src/character-import.user.js']) {
    verifyCache(route, entryCache);
    assert.throws(() => verifyCache(route, assetCache), /unexpected Cache-Control/);
  }
  for (const header of [null, entryCache, assetCache + ', no-store'])
    assert.throws(() => verifyCache(worker, header), /unexpected Cache-Control/);
});
