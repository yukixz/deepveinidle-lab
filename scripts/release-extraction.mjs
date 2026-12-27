import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { json } from './release-common.mjs';
const root = process.cwd(),
  scratch = path.join(root, '.test-artifacts');
await fs.mkdir(scratch, { recursive: true });
assert.ok(
  !(await fs.lstat(scratch)).isSymbolicLink(),
  'Extraction scratch directory must be a regular directory',
);
// Resolve the installed dependencies from the repository while extracting from isolated copies.
const directory = await fs.mkdtemp(path.join(scratch, 'dvi-extraction-'));
try {
  for (const sub of ['scripts', 'vendor', 'src']) await fs.mkdir(path.join(directory, sub));
  for (const file of [
    'scripts/extract.mjs',
    'scripts/generated-files.mjs',
    'scripts/upstream-config.mjs',
    'scripts/validate-upstream.mjs',
    'scripts/extract-snapshot.mjs',
    'scripts/dungeon-observation.mjs',
  ])
    await fs.copyFile(file, path.join(directory, file));
  const snapshot = 'vendor/game-original.js';
  const { dungeonWorker, chunks } = JSON.parse(await fs.readFile('vendor/manifest.json', 'utf8'));
  for (const file of [
    snapshot,
    dungeonWorker.path,
    'vendor/dvi-version.json',
    ...Object.values(chunks).map((c) => c.path),
  ])
    await fs.copyFile(file, path.join(directory, file));
  const outputs = ['src/upstream.js', 'vendor/manifest.json', dungeonWorker.observed.path];
  const execute = () =>
    spawnSync(process.execPath, ['scripts/extract.mjs'], {
      cwd: directory,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 1024 * 1024,
    });
  const first = execute();
  assert.equal(first.status, 0, first.error ?? first.stderr);
  const initial = await Promise.all(outputs.map((p) => fs.readFile(path.join(directory, p))));
  for (let i = 0; i < outputs.length; i++)
    assert.deepEqual(
      initial[i],
      await fs.readFile(path.join(root, outputs[i])),
      `Generated output is stale: ${outputs[i]}`,
    );
  function checkRejected(reason) {
    const run = execute();
    if (run.error) throw run.error;
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, reason);
  }
  async function checkUnchanged(label) {
    for (const [i, file] of outputs.entries())
      assert.deepEqual(await fs.readFile(path.join(directory, file)), initial[i], label + ': ' + file);
  }
  const second = execute();
  assert.equal(second.status, 0, second.error ?? second.stderr);
  await checkUnchanged('Repeated extraction differs');

  await fs.appendFile(path.join(directory, snapshot), '\n');
  checkRejected(/Unreviewed upstream snapshot/);
  await checkUnchanged('Rejected input changed output');
  await fs.copyFile(snapshot, path.join(directory, snapshot));

  await fs.appendFile(path.join(directory, dungeonWorker.path), '\n');
  checkRejected(/Unreviewed dungeon Worker snapshot/);
  await checkUnchanged('Rejected Worker changed output');
  await fs.copyFile(dungeonWorker.path, path.join(directory, dungeonWorker.path));

  for (const chunk of Object.values(chunks)) {
    await fs.appendFile(path.join(directory, chunk.path), '\n');
    checkRejected(/Unreviewed upstream snapshot/);
    await checkUnchanged('Rejected chunk changed output');
    await fs.copyFile(chunk.path, path.join(directory, chunk.path));
  }

  // Both functions exist and accept a number. Only their meaning distinguishes them.
  await fs.appendFile(
    path.join(directory, 'scripts/upstream-config.mjs'),
    '\nclient.exportsMap.levelXp = client.exportsMap.level;\n',
  );
  checkRejected(/Upstream validation failed: levelXp/);
  await checkUnchanged('Rejected mapping changed output');

  const result = {
    repeatExtraction: true,
    currentOutputs: true,
    unknownHashRejected: true,
    unknownWorkerHashRejected: true,
    wrongMappingRejected: true,
    rejectedOutputsPreserved: true,
  };
  if (process.argv[2]) await json(process.argv[2], result);
  console.log(JSON.stringify(result));
} finally {
  await fs.rm(directory, { recursive: true, force: true });
}
