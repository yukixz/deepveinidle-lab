import fs from 'node:fs';
import crypto from 'node:crypto';
import { parse } from 'acorn';
import { analyze } from 'eslint-scope';
export const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function extractSnapshot(
  snapshot,
  { sourceInfo, exportsMap, exportGroups = {}, globalThisSymbol, globals = {} },
) {
  const source = fs.readFileSync(snapshot, 'utf8');
  if (hash(source) !== sourceInfo.sha256)
    throw Error(
      'Unreviewed upstream snapshot: review source metadata, export mappings and signatures before extraction',
    );
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
  const declarations = new Map();
  for (const node of ast.body) {
    if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration')
      declarations.set(node.id.name, {
        name: node.id.name,
        start: node.start,
        end: node.end,
        text: source.slice(node.start, node.end),
      });
    if (node.type === 'VariableDeclaration')
      for (const d of node.declarations) {
        // Keep destructuring together, so dependent constants retain original initialization.
        const ids = [];
        const walk = (n) => {
          if (!n) return;
          if (n.type === 'Identifier') ids.push(n.name);
          else if (n.type === 'ObjectPattern') n.properties.forEach((p) => walk(p.value));
          else if (n.type === 'ArrayPattern') n.elements.forEach(walk);
        };
        walk(d.id);
        const entry = {
          name: ids.join(','),
          start: d.start,
          end: d.end,
          text: node.kind + ' ' + source.slice(d.start, d.end) + ';',
        };
        ids.forEach((id) => declarations.set(id, entry));
      }
  }
  const imports = [];
  const chunks = {};
  for (const [key, chunk] of Object.entries(sourceInfo.chunks ?? {})) {
    const part = extractSnapshot(chunk.path, { sourceInfo: chunk, exportsMap: chunk.bindings });
    chunks[key] = JSON.parse(part.manifest).declarations;
    const names = Object.keys(chunk.bindings);
    for (const name of names) {
      if (declarations.has(name)) throw Error('Conflicting import ' + name);
    }
    imports.push(`const {${names}} = (()=>{
${part.body}
return {${Object.entries(chunk.bindings).map(([name, local]) => name + ':' + local)}};})();
`);
  }
  const imported = new Set(
    Object.values(sourceInfo.chunks ?? {}).flatMap((chunk) => Object.keys(chunk.bindings)),
  );
  const selected = new Set();
  const allowed = new Set([
    'WeakSet',
    'WeakMap',
    'Uint8Array',
    'Uint16Array',
    'Uint32Array',
    'Int16Array',
    'Int32Array',
    'Float64Array',
    'Math',
    'Map',
    'Set',
    'Number',
    'Object',
    'Array',
    'String',
    'Error',
    'Date',
    'Boolean',
    'Infinity',
    'NaN',
    'undefined',
    'JSON',
    'encodeURIComponent',
    'RegExp',
    'parseInt',
    'parseFloat',
  ]);
  function collect(name) {
    if (imported.has(name)) return;
    const d = declarations.get(name);
    if (!d) throw Error('Missing declaration ' + name);
    if (selected.has(d)) return;
    selected.add(d);
    const a = parse(d.text, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
    const refs = analyze(a, { ecmaVersion: 2024, sourceType: 'module' }).globalScope.through.map(
      (r) => r.identifier.name,
    );
    for (const dep of new Set(refs))
      if (declarations.has(dep) || imported.has(dep)) collect(dep);
      else if (
        !allowed.has(dep) &&
        !globals[name]?.includes(dep) &&
        !(name === globalThisSymbol && dep === 'globalThis')
      )
        throw Error(`Unexpected external dependency ${dep} in ${name}`);
  }
  Object.values(exportsMap).forEach(collect);
  for (const group of Object.values(exportGroups)) Object.values(group).forEach(collect);
  const ordered = [...selected].sort((a, b) => a.start - b.start);
  const workTimeSource = {
    sourceVersion: sourceInfo.changelogVersion,
    sourceUrl: sourceInfo.sourceUrl,
    sha256: sourceInfo.sha256,
  };
  const groupedCode = Object.entries(exportGroups)
    .map(([name, group]) => {
      const members = Object.entries(group).map(([key, symbol]) => `  ${key}: ${symbol}`);
      if (name === 'bossWorkTimeGame')
        members.push(`  source: Object.freeze(${JSON.stringify(workTimeSource)})`);
      return `export const ${name} = Object.freeze({\n${members.join(',\n')}\n});\n`;
    })
    .join('');
  const body = imports.join('') + ordered.map((d) => d.text).join('\n');
  const moduleCode =
    '// GENERATED from reviewed vendor snapshots. Do not edit.\n' +
    body +
    '\nexport { ' +
    Object.entries(exportsMap)
      .map(([alias, name]) => `${name} as ${alias}`)
      .join(', ') +
    ' };\n' +
    groupedCode;
  const manifest = JSON.stringify(
    {
      ...sourceInfo,
      chunkDeclarations: chunks,
      exports: exportsMap,
      exportGroups,
      declarations: ordered.map(({ name, start, end, text }) => ({ name, start, end, sha256: hash(text) })),
      overrides: [],
    },
    null,
    2,
  );
  return { body, moduleCode, manifest, count: ordered.length };
}
