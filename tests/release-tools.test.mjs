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
  json,
  inputs,
  distributionFiles,
  copiedFiles,
  filesIn,
  checkDocs,
  tapSummary,
  runLogged,
  freshDirectory,
  markdownAnchors,
} from '../scripts/release-common.mjs';
import { check, buildPackage, verify } from '../scripts/release.mjs';
import {
  notFoundPaths,
  verifyHttp,
  verifyUsageRoute,
  normalizeHostedHtml,
} from '../scripts/release-http.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dvi-release-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const dir of [
    'src',
    'vendor',
    'tests',
    'scripts',
    'docs',
    'functions/api',
    'migrations',
    '.github/workflows',
    '.test-artifacts/evidence',
  ])
    await fs.mkdir(path.join(root, dir), { recursive: true });
  for (const [name, text] of Object.entries({
    'index.html':
      '<!doctype html><html><body><div id="app">Loading</div><script type="module" src="/src/app.js"></script></body></html>',
    '404.html': '<!doctype html><html><body>Page not found</body></html>',
    _redirects: [
      ...combatAliases.map((route) => `${route} /combat ${combatRedirectStatus}`),
      ...routes.map((route) => `${route} / 200`),
    ].join('\n'),
    'src/app.js': 'console.log("app");',
    'vendor/game-original.js': '// source',
    'package.json': JSON.stringify({ version: '9.0.0', devDependencies: {} }),
    'pnpm-lock.yaml': 'lock',
    '.gitattributes': 'vendor/game-original.js whitespace=-blank-at-eol',
    '.gitignore': '.test-artifacts/',
    'README.md': '# Readme\n\n[Docs](docs/topic.md#内容)',
    _headers: '/assets/*\n  Cache-Control: public, max-age=31536000, immutable',
    'DESIGN.md': '# Design',
    'AGENTS.md': '# Agents',
    '.prettierignore': '',
    '.prettierrc.json': '{}',
    '.editorconfig': 'root = true',
    'eslint.config.js': 'export default []',
    'docs/topic.md': '# 内容',
  }))
    await fs.writeFile(path.join(root, name), text);
  await json(path.join(root, '_routes.json'), {
    version: 1,
    include: ['/api/usage', '/api/usage-stats', '/api/support', '/api/admin/support'],
    exclude: [],
  });
  await fs.writeFile(path.join(root, 'functions/api/usage.js'), '// server handler');
  await fs.writeFile(path.join(root, 'migrations/0001_usage_sessions.sql'), '-- migration');
  const evidence = path.join(root, '.test-artifacts/evidence'),
    receipt = {
      status: 'passed',
      version: '9.0.0',
      inputs: await inputs(root),
      steps: ['static', 'build', 'tests', 'native', 'extraction', 'local'].map((name) => ({
        name,
        status: 'passed',
      })),
    };
  const dist = path.join(evidence, 'dist');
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
  receipt.steps[1].summary = { files: await distributionFiles(dist) };
  await json(path.join(evidence, 'check.json'), receipt);
  return { root, evidence, receipt };
}
test('release TAP summary rejects failures, skipped/cancelled tests and incomplete output', () => {
  const valid = '# tests 2\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n';
  assert.equal(tapSummary(valid).tests, 2);
  for (const key of ['fail', 'cancelled', 'skipped', 'todo'])
    assert.throws(() => tapSummary(valid.replace('# ' + key + ' 0', '# ' + key + ' 1')));
  assert.throws(() => tapSummary(valid.replace('# tests 2', '# tests 0')));
  assert.throws(() => tapSummary('ok 1 - incomplete'));
});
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
test('package contains only application files, keeps manifest outside and refuses existing output', async (t) => {
  const { root, evidence } = await fixture(t);
  await fs.writeFile(path.join(root, '.test-artifacts', 'private.txt'), 'do not publish');
  const out = path.join(root, '.test-artifacts/package');
  const result = await buildPackage(root, evidence, out);
  assert.deepEqual(await filesIn(out), await filesIn(path.join(evidence, 'dist')));
  assert.ok(!result.files.some((f) => f.path === 'src/app.js' || f.path === 'vendor/game-original.js'));
  assert.equal(result.version, '9.0.0');
  await assert.rejects(buildPackage(root, evidence, out), /EEXIST/);
  assert.equal(await fs.readFile(path.join(out, 'assets/app-12345678.js'), 'utf8'), 'compiled');
  await assert.rejects(freshDirectory(root, root), /Output must|Repository output/);
  await assert.rejects(freshDirectory(root, path.join(root, 'src/out')), /Repository output/);
});
test('only the verified build may be copied, without maps, sources or extra chunks', async (t) => {
  const { root, evidence } = await fixture(t);
  const dist = path.join(evidence, 'dist');
  for (const name of [
    'assets/app-12345678.js.map',
    'src/app.js',
    'vendor/game-original.js',
    'assets/extra-12345678.js',
  ]) {
    const file = path.join(dist, name);
    await fs.writeFile(file, 'unexpected');
    await assert.rejects(
      buildPackage(root, evidence, path.join(root, '.test-artifacts/package')),
      /Not a production file|Package file list/,
    );
    await fs.unlink(file);
  }
  await fs.writeFile(path.join(dist, 'assets/app-12345678.js'), 'changed');
  await assert.rejects(
    buildPackage(root, evidence, path.join(root, '.test-artifacts/package')),
    /Package file list/,
  );
});
test('package evidence is invalidated by app/test/docs/lock changes and rejects incomplete receipts', async (t) => {
  const { root, evidence, receipt } = await fixture(t);
  for (const file of [
    '404.html',
    'src/app.js',
    'tests/changed.test.mjs',
    'docs/topic.md',
    'pnpm-lock.yaml',
    '.gitattributes',
    '.github/workflows/ci.yml',
    '_headers',
    '_routes.json',
    'functions/api/usage.js',
    'migrations/0001_usage_sessions.sql',
  ]) {
    const original = await fs.readFile(path.join(root, file)).catch((e) => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
    await fs.writeFile(path.join(root, file), 'changed');
    await assert.rejects(
      buildPackage(root, evidence, path.join(root, '.test-artifacts/output')),
      /inputs\/environment changed/,
    );
    if (original === null) await fs.unlink(path.join(root, file));
    else await fs.writeFile(path.join(root, file), original);
  }
  await json(path.join(evidence, 'check.json'), { ...receipt, steps: receipt.steps.slice(1) });
  await assert.rejects(
    buildPackage(root, evidence, path.join(root, '.test-artifacts/output')),
    /Incomplete check receipt/,
  );
});
test('extra package files cannot pass verification', async (t) => {
  const { root, evidence } = await fixture(t),
    out = path.join(root, '.test-artifacts/package');
  await buildPackage(root, evidence, out);
  await fs.writeFile(path.join(out, 'secret.txt'), 'secret');
  await assert.rejects(
    verify(root, evidence, out, 'http://127.0.0.1:1', path.join(root, '.test-artifacts/verify')),
    /Unexpected package files/,
  );
});
test('linked application entries cannot be packaged', async (t) => {
  const { root, evidence } = await fixture(t),
    entry = path.join(evidence, 'dist/src/linked.js');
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
  await assert.rejects(distributionFiles(path.join(evidence, 'dist')), /Symbolic link/);
});
test('HTTP checks verify all routes, content and asset hashes and reject route/version-page substitution', async (t) => {
  const { evidence } = await fixture(t);
  const root = path.join(evidence, 'dist');
  let mode = 'valid';
  const server = http.createServer(async (req, res) => {
    if (req.url === '/api/usage') {
      res.writeHead(mode === 'valid' ? 405 : 302, { Allow: 'POST', Location: '/combat' });
      res.end();
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    if (combatAliases.includes(url.pathname)) {
      res.writeHead(combatRedirectStatus, { Location: '/combat' + url.search });
      res.end();
      return;
    }
    if (notFoundPaths.includes(req.url)) {
      res.writeHead(mode === 'unknown-fallback' ? 200 : 404, { 'Content-Type': 'text/html' });
      res.end(await fs.readFile(path.join(root, '404.html')));
      return;
    }
    if (mode === 'redirect' && req.url === '/combat') {
      res.writeHead(302, { Location: '/' });
      res.end();
      return;
    }
    const file = routes.includes(req.url) ? 'index.html' : req.url.slice(1);
    let body = await fs.readFile(path.join(root, file));
    if (mode === 'corrupt' && file === 'assets/app-12345678.js') body = Buffer.from('wrong');
    if (mode === 'html' && file === 'index.html') body = Buffer.from('<html>wrong</html>');
    res.writeHead(200, {
      'Cache-Control': file.startsWith('assets/') && mode !== 'wrong-cache' ? assetCache : entryCache,
      'Content-Type': file === 'index.html' ? 'text/html' : 'text/javascript',
    });
    res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`,
    manifest = await distributionFiles(root);
  const result = await verifyHttp(base, root, manifest);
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
    await assert.rejects(verifyHttp(base, root, manifest), error);
  }
  await assert.rejects(verifyUsageRoute(base), /must be served by the Pages Function/);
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

test('check orchestration persists passed and failed receipts with full step logs', async (t) => {
  const { root } = await fixture(t);
  // Deliberately emit no stdout: durable result files, not console output, are the contract.
  for (const [name, result] of Object.entries({
    'release-static.mjs': { syntaxFiles: 1 },
    'native-audit.mjs': { predictions: 1 },
    'release-extraction.mjs': { unknownHashRejected: true },
    'release-local.mjs': { browser: { cases: 28 } },
  })) {
    const destination = name === 'release-local.mjs' ? 'process.argv[2]+"/local.json"' : 'process.argv[2]';
    await fs.writeFile(
      path.join(root, 'scripts', name),
      `import fs from "node:fs";fs.writeFileSync(${destination},${JSON.stringify(JSON.stringify(result))});`,
    );
  }
  await fs.writeFile(
    path.join(root, 'tests', 'sample.test.mjs'),
    'import test from "node:test";import assert from "node:assert/strict";test("release fixture",()=>assert.equal(2+2,4));',
  );
  await fs.writeFile(
    path.join(root, 'scripts/build.mjs'),
    `
    import fs from 'node:fs';
    import path from 'node:path';
    const evidence='.test-artifacts/evidence';
    fs.cpSync(evidence+'/dist',path.join(path.dirname(process.argv[2]),'dist'),{recursive:true});
    fs.writeFileSync(process.argv[2],JSON.stringify(JSON.parse(fs.readFileSync(evidence+'/check.json')).steps[1].summary));
  `,
  );
  const good = path.join(root, '.test-artifacts/good');
  const receipt = await check(root, good);
  assert.equal(receipt.status, 'passed');
  assert.equal(receipt.steps.length, 6);
  assert.equal(receipt.steps[2].summary.tests, 1);
  assert.equal(await fs.readFile(path.join(good, 'static.log'), 'utf8'), '');
  assert.match(await fs.readFile(path.join(good, 'tests.log'), 'utf8'), /release fixture/);
  await fs.writeFile(
    path.join(root, 'scripts', 'native-audit.mjs'),
    'console.error("native difference sentinel");process.exit(3);',
  );
  const bad = path.join(root, '.test-artifacts/bad');
  await assert.rejects(check(root, bad), /native difference sentinel/);
  const failure = JSON.parse(await fs.readFile(path.join(bad, 'check.json')));
  assert.equal(failure.status, 'failed');
  assert.equal(failure.steps.find((step) => step.status === 'failed').name, 'native');
  assert.equal(failure.steps.find((step) => step.name === 'native').exitCode, 3);
  assert.equal(failure.steps.length, 6);
  await fs.writeFile(
    path.join(root, 'scripts', 'native-audit.mjs'),
    '// exit successfully but omit the required result file',
  );
  const missing = path.join(root, '.test-artifacts/missing');
  await assert.rejects(check(root, missing), /ENOENT/);
  const incomplete = JSON.parse(await fs.readFile(path.join(missing, 'check.json')));
  assert.equal(incomplete.status, 'failed');
  assert.equal(incomplete.steps.find((step) => step.name === 'native').status, 'failed');
});
test('verification refuses modified package bytes before contacting its target', async (t) => {
  const { root, evidence } = await fixture(t),
    out = path.join(root, '.test-artifacts/package');
  await buildPackage(root, evidence, out);
  await fs.writeFile(path.join(out, 'assets/app-12345678.js'), 'changed bytes');
  await assert.rejects(
    verify(root, evidence, out, 'http://127.0.0.1:1', path.join(root, '.test-artifacts/verify')),
    /Package file list or content changed/,
  );
});

test('hidden and unknown production files are refused', async (t) => {
  const { evidence } = await fixture(t);
  const dist = path.join(evidence, 'dist');
  for (const name of ['src/.env', 'src/notes.md']) {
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
  await assert.rejects(inputs(root), /Symbolic directory/);
});

test('local verification reports server startup failure without hanging or claiming success', async (t) => {
  const { root, evidence } = await fixture(t),
    script = path.resolve('scripts/release-local.mjs'),
    log = path.join(root, 'local-failure.log');
  const result = await runLogged(process.execPath, [script, evidence], { cwd: root, log, timeout: 5000 });
  assert.equal(result.timedOut, false);
  assert.notEqual(result.exitCode, 0);
  assert.match(await fs.readFile(log, 'utf8'), /Local server exited/);
  assert.match(await fs.readFile(path.join(evidence, 'server.log'), 'utf8'), /Cannot find module/);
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
