import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { hash } from '../scripts/extract-snapshot.mjs';
import { diffUpstream } from '../scripts/upstream-diff.mjs';

function compare(base, source, fields) {
  return diffUpstream(base, source, { sha256: hash(base), exports: fields }).mappings;
}

test('renaming preserves scopes, recursive calls, computed keys and destructured binding positions', () => {
  const base = 'const [a,b]=[2,3]; function f(x){return x?f(x-1):{a:b,[b]:a}}';
  const source = 'function g(n){return n?g(n-1):{a:j,[j]:i}} const [i,j]=[2,3];';
  const rows = compare(base, source, { first: 'a', second: 'b', run: 'f' });
  assert.deepEqual(
    rows.map((r) => r.candidate.name),
    ['i', 'j', 'g'],
  );
  assert.ok(rows.every((r) => r.status === 'matched'));
  assert.equal(source.slice(...rows[2].candidate.range), source.split(' const')[0]);
});

test('changed constants, operators, keys, globals and shadowed variables are not treated as renames', () => {
  const base = 'function f(a){return Math.floor(a.cost * 2)}';
  for (const change of ['floor', 'cost', '*', '2', 'Math']) {
    const source = base.replace(
      change,
      { floor: 'ceil', cost: 'rate', '*': '+', 2: '3', Math: 'other' }[change],
    );
    assert.equal(compare(base, source, { run: 'f' })[0].status, 'unresolved');
  }
  const [row] = compare('const f=x=>y=>x+y', 'const g=x=>x=>x+x', { run: 'f' });
  assert.equal(row.status, 'unresolved');
});

test('matching propagates through multiple layers of identical declarations despite reordered names', () => {
  const base = 'const a=1,b=1,c=()=>a,d=()=>b,e=()=>c()*2,f=()=>d()*3';
  const source = 'const j=1,i=1,l=()=>j,k=()=>i,n=()=>l()*3,m=()=>k()*2';
  const rows = compare(base, source, { one: 'a', two: 'b', first: 'c', second: 'd' });
  assert.deepEqual(
    rows.map((r) => r.candidate.name),
    ['i', 'j', 'k', 'l'],
  );
});

test('one-to-many and many-to-one conflicts never guess, even with unchanged spelling', () => {
  for (const [base, next] of [
    ['const a=1', 'const a=1,b=1'],
    ['const a=1,b=1', 'const a=1'],
  ]) {
    const [row] = compare(base, next, { value: 'a' });
    assert.equal(row.status, 'ambiguous');
    assert.equal(row.candidate, undefined);
    assert.ok(row.candidates.length);
  }
});

test('direct dependency changes and missing matches are visible for every alias', () => {
  const base = 'const a=1,b=2,c=3,f=()=>a+c';
  const source = 'const i=1,j=2,k=4,g=()=>j+k';
  const report = diffUpstream(base, source, {
    sha256: hash(base),
    exports: { run: 'f' },
    exportGroups: { extra: { alias: 'f' } },
  });
  assert.equal(report.summary.review, 2);
  assert.deepEqual(
    report.mappings.map((r) => r.group),
    ['exports', 'extra'],
  );
  for (const row of report.mappings)
    assert.deepEqual(row.dependencies, [
      { old: 'a', actual: 'j', expected: 'i' },
      { old: 'c', actual: 'k', expected: null },
    ]);
});

test('rejects an unreviewed baseline, missing declarations and invalid syntax', () => {
  assert.throws(() => diffUpstream('changed', '', { sha256: hash('original') }), /Baseline snapshot/);
  assert.throws(() => compare('const a=1', '', { value: 'b' }), /Missing baseline declaration/);
  assert.throws(() => compare('const a=1', 'const =', { value: 'a' }), SyntaxError);
});

test('CLI prints machine-readable results without executing client code or creating output files', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'upstream-diff-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const base = 'const a=1';
  const next = 'throw Error("must not run"); const b=1';
  for (const [file, text] of Object.entries({
    'old.js': base,
    'new.js': next,
    'manifest.json': JSON.stringify({ sha256: hash(base), exports: { value: 'a' } }),
  }))
    writeFileSync(path.join(dir, file), text);
  const output = execFileSync(
    process.execPath,
    [
      path.resolve('scripts/upstream-diff.mjs'),
      'new.js',
      '--base',
      'old.js',
      '--manifest',
      'manifest.json',
      '--json',
    ],
    { cwd: dir, encoding: 'utf8' },
  );
  const report = JSON.parse(output);
  assert.equal(report.newSha256, hash(next));
  assert.equal(report.mappings[0].candidate.name, 'b');
  assert.deepEqual(readdirSync(dir).sort(), ['manifest.json', 'new.js', 'old.js']);
});
