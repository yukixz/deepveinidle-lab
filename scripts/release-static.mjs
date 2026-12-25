import { parse } from 'acorn';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { filesIn, checkDocs, checkRedirects, readJson, json, routes } from './release-common.mjs';
const root = process.cwd();
let count = 0;
const workTime = spawnSync(process.execPath, ['scripts/vendor-work-time.mjs', '--check'], {
  encoding: 'utf8',
});
assert.equal(workTime.status, 0, workTime.error ?? workTime.stdout + workTime.stderr);
for (const args of [
  ['diff', '--check'],
  ['diff', '--cached', '--check'],
]) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  assert.equal(result.status, 0, result.error ?? result.stdout + result.stderr);
}
for (const folder of ['src', 'scripts', 'tests', 'functions'])
  for (const file of await filesIn(root, folder))
    if (/\.(mjs|js)$/.test(file)) {
      try {
        parse(await fs.readFile(file, 'utf8'), { sourceType: 'module', ecmaVersion: 'latest' });
      } catch (error) {
        throw new Error(file + ': ' + error.message, { cause: error });
      }
      count++;
    }
const { version } = await readJson('package.json');
const source = await fs.readFile('src/core/copy.js', 'utf8');
const versions = [...source.matchAll(/\bbeta:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
assert.deepEqual(versions, [version, version], 'Chinese/English UI versions must match package.json');
await checkRedirects(root);
const docs = await checkDocs(root);
assert.deepEqual(
  await readJson('_routes.json'),
  {
    version: 1,
    include: ['/api/usage', '/api/snapshot', '/api/usage-stats', '/api/support', '/api/admin/support'],
    exclude: [],
  },
  'Only usage and support endpoints may invoke Pages Functions',
);
const result = { syntaxFiles: count, ...docs, version, routes: routes.length };
if (process.argv[2]) await json(process.argv[2], result);
console.log(JSON.stringify(result));
