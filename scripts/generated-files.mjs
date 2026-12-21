import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deserialize, serialize } from 'node:v8';

const script = fileURLToPath(import.meta.url);
const pending = '.upstream-write';
const groups = {
  client: ['src/upstream.js', 'src/dungeon-observed-worker.js', 'vendor/manifest.json'],
  icons: ['src/assets/game-icons.png', 'src/core/game-icon-index.js'],
};

function owner(group) {
  return group + '-' + process.pid + '-' + randomUUID();
}

// Moving the whole journal away is the commit point. Cleanup can no longer trigger rollback.
function finish() {
  const trash = '.upstream-tmp-' + randomUUID();
  fs.renameSync(pending, trash);
  try {
    fs.rmSync(trash, { recursive: true });
  } catch (error) {
    console.warn('Upstream transaction finished but cleanup failed:', error.message);
  }
}

function checkParent(file) {
  const parent = path.dirname(file);
  assert.equal(fs.realpathSync(parent), path.resolve(parent), 'Linked output directory: ' + parent);
}

function rollback(group, dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  assert.ok(
    files.every((f) => f.isFile() && /^\d+\.(old|new|absent)$/.test(f.name)),
    'Invalid upstream backups',
  );
  const entries = new Set(files.map((f) => f.name));
  for (const [i, file] of groups[group].entries()) {
    // A staged file disappears only when its replacement has succeeded.
    if (entries.has(i + '.new')) continue;
    if (entries.has(i + '.old')) {
      checkParent(file);
      fs.renameSync(path.join(dir, i + '.old'), file);
    } else if (entries.has(i + '.absent')) {
      checkParent(file);
      fs.rmSync(file, { force: true });
    }
  }
  finish();
}

/** Recover only an abandoned writer. Renaming its unique directory claims recovery exclusively. */
export function recoverGenerated() {
  const stat = fs.lstatSync(pending, { throwIfNoEntry: false });
  if (!stat) return;
  assert.ok(stat.isDirectory(), 'Invalid upstream write directory');
  const entries = fs.readdirSync(pending, { withFileTypes: true });
  assert.ok(entries.length === 1 && entries[0].isDirectory(), 'Invalid upstream write journal');
  const name = entries[0].name;
  const match = /^(client|icons)-(\d+)-[a-f0-9-]+$/.exec(name);
  assert.ok(match, 'Unknown upstream write journal');
  const [, group, pid] = match;
  try {
    process.kill(Number(pid), 0);
    throw Error('Upstream write in progress, PID ' + pid);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  const dir = path.join(pending, owner(group));
  fs.renameSync(path.join(pending, name), dir);
  rollback(group, dir);
  console.warn('Recovered interrupted upstream write:', group);
}

function publish(group, files) {
  assert.ok(Object.hasOwn(groups, group), 'Unknown generated file group');
  const paths = groups[group];
  assert.deepEqual(Object.keys(files).sort(), [...paths].sort());
  const name = owner(group);
  const stage = fs.mkdtempSync('.upstream-tmp-');
  const dir = path.join(pending, name);
  try {
    fs.mkdirSync(path.join(stage, name));
    // A non-empty directory cannot replace another non-empty directory.
    fs.renameSync(stage, pending);
  } catch (error) {
    fs.rmSync(stage, { recursive: true });
    throw error;
  }
  try {
    for (const [i, file] of paths.entries()) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      checkParent(file);
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      assert.ok(!stat || stat.isFile(), 'Invalid generated file: ' + file);
      fs.writeFileSync(dir + '/' + i + '.new', files[file], { mode: stat?.mode });
      if (stat) fs.copyFileSync(file, dir + '/' + i + '.old');
      else fs.writeFileSync(dir + '/' + i + '.absent', '');
    }
    for (const [i, file] of paths.entries()) fs.renameSync(dir + '/' + i + '.new', file);
    finish();
  } catch (error) {
    try {
      rollback(group, dir);
    } catch (failure) {
      throw new AggregateError([error, failure], 'Rollback incomplete; preserve ' + pending);
    }
    throw error;
  }
}

/** A detached writer can finish if the generating process receives a terminal signal. */
export function writeGenerated(group, files) {
  const run = spawnSync(process.execPath, [script, group], {
    detached: true,
    input: serialize(files),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (run.status !== 0) {
    recoverGenerated();
    throw run.error ?? Error('Upstream writer failed: ' + (run.signal ?? run.status));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === script) {
  recoverGenerated();
  if (process.argv[2]) publish(process.argv[2], deserialize(fs.readFileSync(0)));
}
