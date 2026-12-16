import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { assetCache } from './cache-policy.mjs';
import { build } from 'vite';
import { distributionFiles, copiedFiles, sha256, json, filesIn } from './release-common.mjs';

// Build all module workers in the same graph, sharing the extracted engine with the app.
function workerEntries(workers) {
  const found = new Set();
  return {
    name: 'lab-worker-entries',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('.js') || !code.includes('-worker.js')) return;
      return code.replace(
        /new URL\(\s*['"]([.\/\w-]+-worker\.js)['"],\s*import\.meta\.url,?\s*\)/g,
        (match, file) => {
          const name = path.basename(file, '.js');
          const entry = path.resolve(path.dirname(id), file);
          found.add(entry);
          if (name === 'dungeon-observed-worker') return match;
          const ref = this.emitFile({ type: 'chunk', id: entry, name });
          return 'import.meta.ROLLUP_FILE_URL_' + ref;
        },
      );
    },
    buildEnd(error) {
      if (!error) assert.deepEqual(found, workers, 'Worker entries must match the source tree');
    },
    transformIndexHtml(_, { bundle }) {
      // Cache the entry alongside its shared imports before a deployment can retire this URL.
      const worker = Object.values(bundle).find(
        (file) => file.type === 'chunk' && file.name === 'mastery-optimizer-worker',
      );
      assert.ok(worker, 'Missing mastery optimizer worker chunk');
      return [
        {
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: true, href: '/' + worker.fileName },
          injectTo: 'head',
        },
      ];
    },
  };
}

assert.equal(
  (await fs.readFile('_headers', 'utf8')).trim().replaceAll('\r\n', '\n'),
  '/assets/*\n  Cache-Control: ' + assetCache,
);
const evidence = process.argv[2];
if (evidence) assert.equal(path.basename(evidence), 'build.json', 'Expected a release build evidence path');
const workers = new Set(
  (await filesIn(process.cwd(), 'src'))
    .filter((file) => file.endsWith('-worker.js'))
    .map((file) => path.resolve(file)),
);
const outDir = path.resolve(evidence ? path.join(path.dirname(evidence), 'dist') : 'dist');
if (evidence) await fs.mkdir(outDir);
else {
  const existing = await fs.lstat(outDir).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) await distributionFiles(outDir, { beforeRebuild: true });
}
await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  plugins: [workerEntries(workers)],
  build: {
    outDir,
    emptyOutDir: !evidence,
    sourcemap: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    rolldownOptions: {
      input: { app: 'index.html', prices: 'src/shared/prices/price-service.js' },
      preserveEntrySignatures: 'strict',
    },
  },
});
for (const file of copiedFiles) {
  const target = path.join(outDir, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(file, target);
}
const files = await distributionFiles(outDir);
for (const file of workers) {
  const prefix = 'assets/' + path.basename(file, '.js') + '-';
  const worker = files.find((asset) => asset.path.startsWith(prefix));
  assert.ok(worker, 'Missing production worker: ' + file);
  if (file.endsWith('dungeon-observed-worker.js'))
    assert.equal(worker.sha256, sha256(await fs.readFile(file)));
}
for (const image of await filesIn(process.cwd(), 'src/assets')) {
  const digest = sha256(await fs.readFile(image));
  assert.ok(
    files.some((asset) => asset.path.startsWith('assets/') && asset.sha256 === digest),
    'Missing production image: ' + image,
  );
}
const result = { files, bytes: files.reduce((total, file) => total + file.bytes, 0) };
if (evidence) await json(evidence, result);
console.log('Built', files.length, 'files,', result.bytes, 'bytes');
