import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { serialize } from 'node:v8';
import { pathToFileURL } from 'node:url';

const writer = path.resolve('scripts/generated-files.mjs');
const client = ['src/upstream.js', 'src/dungeon-observed-worker.js', 'vendor/manifest.json'];
const icons = ['src/assets/game-icons.png', 'src/core/game-icon-index.js'];

function fixture(t, paths = client) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dvi-publish-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const file = (name) => path.join(cwd, name);
  const data = Object.fromEntries(paths.map((name) => [name, Buffer.from('new ' + name)]));
  function seed() {
    for (const name of paths) {
      fs.mkdirSync(path.dirname(file(name)), { recursive: true });
      fs.writeFileSync(file(name), 'old ' + name);
    }
  }
  function check(version) {
    for (const name of paths) {
      if (version) assert.equal(fs.readFileSync(file(name), 'utf8'), version + ' ' + name);
      else assert.ok(!fs.existsSync(file(name)));
    }
    assert.ok(!fs.existsSync(file('.upstream-write')));
  }
  // Inject faults only into the isolated child, without test switches in production.
  fs.writeFileSync(
    file('fault.cjs'),
    `
    const fs=require('node:fs');
    const rename=fs.renameSync;
    fs.renameSync=(from,to)=>{
      if(from.endsWith(process.env.FAIL_AT))throw Error('injected rename failure');
      rename(from,to);
      if(from.endsWith(process.env.KILL_AT))process.kill(process.pid,'SIGKILL');
    };
  `,
  );
  function run({ recover = false, supervised = false, fail, kill } = {}) {
    const group = paths === icons ? 'icons' : 'client';
    const args = supervised
      ? [
          '--input-type=module',
          '-e',
          `
      import {writeGenerated} from '${pathToFileURL(writer).href}';
      import {deserialize} from 'node:v8';
      import {readFileSync} from 'node:fs';
      writeGenerated('${group}',deserialize(readFileSync(0)));
    `,
        ]
      : [writer, ...(recover ? [] : [group])];
    const result = spawnSync(process.execPath, args, {
      cwd,
      input: recover ? undefined : serialize(data),
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, NODE_OPTIONS: '--require ./fault.cjs', FAIL_AT: fail, KILL_AT: kill },
    });
    if (result.error) throw result.error;
    return result;
  }
  return { file, seed, check, run };
}

test('publishes complete client and binary icon groups on creation and replacement', (t) => {
  for (const paths of [client, icons]) {
    const { run, seed, check } = fixture(t, paths);
    let r = run();
    assert.equal(r.status, 0, r.stderr);
    check('new');
    seed();
    r = run();
    assert.equal(r.status, 0, r.stderr);
    check('new');
  }
});

test('a failed second replacement restores old files or removes first-time outputs', (t) => {
  const { run, seed, check } = fixture(t);
  for (const version of [null, 'old']) {
    if (version) seed();
    const r = run({ fail: '1.new' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /injected rename failure/);
    check(version);
  }
});

test('the surviving generator rolls back a killed writer immediately', (t) => {
  const { run, seed, check } = fixture(t, icons);
  seed();
  const result = run({ supervised: true, kill: '0.new' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Recovered interrupted upstream write: icons/);
  check('old');
});

test('interruption past the commit point keeps the complete new group', (t) => {
  const { run, seed, check } = fixture(t);
  seed();
  assert.notEqual(run({ kill: '.upstream-write' }).status, 0);
  assert.equal(run({ recover: true }).status, 0);
  check('new');
});

test('SIGKILL during replacement and again during recovery is recoverable', (t) => {
  function assertKilled({ status, signal, stderr }) {
    if (process.platform === 'win32') {
      // Windows reports self-termination as an exit code instead of a signal.
      assert.equal(signal, null);
      assert.equal(status, 1, stderr);
      assert.equal(stderr, '');
    } else {
      assert.equal(signal, 'SIGKILL');
    }
  }

  const { file, run, seed, check } = fixture(t);
  seed();
  assertKilled(run({ kill: '1.new' }));
  assert.equal(fs.readFileSync(file(client[0]), 'utf8'), 'new ' + client[0]);
  assertKilled(run({ recover: true, kill: '0.old' }));
  const r = run({ recover: true });
  assert.equal(r.status, 0, r.stderr);
  check('old');
});

test('refuses to recover a live writer or replace a non-file', (t) => {
  const { file, run, seed } = fixture(t);
  seed();
  fs.renameSync(file(client[2]), file('saved'));
  fs.mkdirSync(file(client[2]));
  assert.match(run().stderr, /Invalid generated file/);
  assert.equal(fs.readFileSync(file(client[0]), 'utf8'), 'old ' + client[0]);
  const active = file('.upstream-write/client-' + process.pid + '-abc');
  fs.mkdirSync(active, { recursive: true });
  assert.match(run().stderr, /write in progress/);
  assert.ok(fs.existsSync(active));
});
