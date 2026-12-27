import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parse } from 'acorn';
import { analyze } from 'eslint-scope';
import { hash } from './extract-snapshot.mjs';

// Map.groupBy is unavailable on Node 20.
function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

// Number bindings by first use within a declaration. Keep public keys and globals literal.
function fingerprint(node, bindings, moduleScope) {
  const local = new Map(),
    refs = new Map();
  const text = JSON.stringify(node, function (key, value) {
    if (key === 'start' || key === 'end' || key === 'range') return;
    if (key === 'raw' && this.type === 'Literal') return;
    if (typeof value === 'bigint') return ['bigint', String(value)];
    if (value?.type !== 'Identifier') return value;
    if (((key === 'key' || key === 'property') && !this.computed) || key === 'label')
      return ['key', value.name];
    const binding = bindings.get(value);
    if (!binding) return ['global', value.name];
    const top = binding.scope === moduleScope;
    const ids = top ? refs : local;
    if (!ids.has(binding)) ids.set(binding, ids.size);
    return [top ? 'ref' : 'local', ids.get(binding)];
  });
  return { digest: hash(text), refs: [...refs.keys()].map((v) => v.name) };
}

function index(source) {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
  const { scopes } = analyze(ast, { ecmaVersion: 2024, sourceType: 'module' });
  const moduleScope = scopes.find((s) => s.type === 'module');
  const bindings = new WeakMap();
  for (const scope of scopes) {
    for (const variable of scope.variables) {
      for (const id of variable.identifiers) bindings.set(id, variable);
      for (const ref of variable.references) bindings.set(ref.identifier, variable);
    }
  }
  const declarations = new Map();
  const byNode = groupBy(moduleScope.variables, (v) => v.defs[0]?.node);
  function add(node, kind) {
    const { digest, refs } = fingerprint(node, bindings, moduleScope);
    // Destructured names share their initializer but have distinct binding positions.
    for (const [i, variable] of (byNode.get(node) ?? []).entries()) {
      const name = variable.name;
      assert.equal(variable.defs.length, 1, 'Multiple declarations for ' + name);
      declarations.set(name, {
        name,
        range: node.range,
        key: kind + ':' + i + ':' + digest,
        refs,
        callers: [],
      });
    }
  }
  for (const node of ast.body) {
    if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) add(d, node.kind);
    } else if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') add(node, node.type);
  }
  for (const row of declarations.values()) {
    row.refs.forEach((name, i) => {
      if (name !== row.name) declarations.get(name)?.callers.push([row.name, i]);
    });
  }
  return { declarations, groups: groupBy(declarations.values(), (r) => r.key) };
}

// Both sides use old names for already paired neighbors. Never use unmatched spellings as hints.
function neighborhood(row, anchors) {
  const refs = row.refs.map((name) => anchors.get(name));
  const callers = row.callers
    .filter(([name]) => anchors.has(name))
    .map(([name, i]) => [anchors.get(name), i])
    .sort();
  return refs.some(Boolean) || callers.length ? JSON.stringify([refs, callers]) : null;
}

function match(old, next) {
  const pairs = new Map(),
    left = new Map(),
    right = new Map();
  function pair(a, b) {
    pairs.set(a.name, b);
    left.set(a.name, a.name);
    right.set(b.name, a.name);
  }
  const conflicts = [];
  for (const [key, a] of old.groups) {
    const b = next.groups.get(key);
    if (!b) continue;
    if (a.length === 1 && b.length === 1) pair(a[0], b[0]);
    else conflicts.push([a, b]);
  }
  const unmatched = (rows, anchors) =>
    groupBy(
      rows.filter((r) => !anchors.has(r.name)),
      (r) => neighborhood(r, anchors),
    );
  // Apply a round together so source order cannot influence its decisions.
  while (true) {
    const pending = [];
    for (const [a, b] of conflicts) {
      const targets = unmatched(b, right);
      for (const [key, rows] of unmatched(a, left)) {
        const candidates = targets.get(key);
        if (key && rows.length === 1 && candidates?.length === 1) pending.push([rows[0], candidates[0]]);
      }
    }
    if (!pending.length) return pairs;
    for (const [a, b] of pending) pair(a, b);
  }
}

function location({ name, range }) {
  return { name, range };
}

/** Compare local source strings against the reviewed baseline manifest without executing either bundle. */
export function diffUpstream(base, source, manifest) {
  assert.equal(hash(base), manifest.sha256, 'Baseline snapshot does not match manifest');
  assert.ok(Object.keys(manifest.exports).length, 'Empty baseline exports');
  const old = index(base),
    next = index(source);
  const pairs = match(old, next);
  const summary = { matched: 0, review: 0, ambiguous: 0, unresolved: 0 };
  const mappings = [];
  for (const [group, fields] of Object.entries({ exports: manifest.exports, ...manifest.exportGroups })) {
    for (const [alias, name] of Object.entries(fields)) {
      if (Object.values(manifest.chunks ?? {}).some((chunk) => Object.hasOwn(chunk.bindings, name))) continue;
      const row = old.declarations.get(name);
      assert.ok(row, 'Missing baseline declaration: ' + name);
      const target = pairs.get(name);
      const item = { group, alias, old: location(row) };
      if (!target) {
        item.candidates = (next.groups.get(row.key) ?? []).map(location);
        item.status = item.candidates.length ? 'ambiguous' : 'unresolved';
      } else {
        item.candidate = location(target);
        item.dependencies = [];
        row.refs.forEach((ref, i) => {
          const expected = pairs.get(ref)?.name;
          if (expected !== target.refs[i])
            item.dependencies.push({ old: ref, actual: target.refs[i], expected: expected ?? null });
        });
        item.status = item.dependencies.length ? 'review' : 'matched';
      }
      summary[item.status]++;
      mappings.push(item);
    }
  }
  return {
    baseVersion: manifest.changelogVersion,
    baseSha256: manifest.sha256,
    newSha256: hash(source),
    summary,
    mappings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: 'string', default: 'vendor/game-original.js' },
      manifest: { type: 'string', default: 'vendor/manifest.json' },
      json: { type: 'boolean' },
    },
  });
  assert.equal(
    positionals.length,
    1,
    'Usage: pnpm upstream:diff <new-client.js> [--base file] [--manifest file] [--json]',
  );
  const read = (file) => readFileSync(file, 'utf8');
  const report = diffUpstream(read(values.base), read(positionals[0]), JSON.parse(read(values.manifest)));
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('基准版本', report.baseVersion, '新快照 SHA-256', report.newSha256);
    const renamed = report.mappings.filter((m) => m.candidate && m.old.name !== m.candidate.name);
    console.log('映射总数', report.mappings.length, '改名候选', renamed.length, report.summary);
    for (const m of report.mappings) {
      if (m.status === 'matched') continue;
      console.log(
        m.status,
        m.group + '.' + m.alias,
        m.old.name,
        '→',
        m.candidate?.name ?? m.candidates.length + ' 个同结构候选',
      );
    }
  }
}
