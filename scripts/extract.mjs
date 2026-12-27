import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { checkClientVersion } from './validate-upstream.mjs';
import { hash, extractSnapshot } from './extract-snapshot.mjs';
import { parse } from 'acorn';
import { instrumentDungeonWorker } from './dungeon-observation.mjs';
import { client, dungeonWorker, dungeonConfigSymbols } from './upstream-config.mjs';
import { recoverGenerated, writeGenerated } from './generated-files.mjs';

recoverGenerated();

const workerSource = fs.readFileSync(dungeonWorker.path, 'utf8');
if (hash(workerSource) !== dungeonWorker.sha256) throw Error('Unreviewed dungeon Worker snapshot');
const source = fs.readFileSync('vendor/game-original.js', 'utf8');
if (!source.includes('/assets/' + dungeonWorker.path.split('/').at(-1)))
  throw Error('Dungeon Worker does not match the client snapshot');
const observedWorker = instrumentDungeonWorker(workerSource);
const observed = { path: 'src/dungeon-observed-worker.js', sha256: hash(observedWorker) };
const workerBody = parse(workerSource, { ecmaVersion: 'latest', sourceType: 'module' }).body[0].expression
  .callee.body.body;
const workerVariables = new Map(
  workerBody
    .filter((node) => node.type === 'VariableDeclaration')
    .flatMap((node) => node.declarations.map(({ id, init }) => [id.name, init])),
);
function workerValue(key, symbol) {
  let node = workerVariables.get(symbol);
  if (key === 'wellFed') {
    node = node?.properties?.find((property) => property.key?.name === key)?.value;
  }
  if (!node) throw Error(`Missing dungeon config rule ${key} in ${symbol}`);
  return workerSource.slice(node.start, node.end);
}
const dungeonConfigCode =
  'export const dungeonConfigRules = Object.freeze({\n' +
  Object.entries(dungeonConfigSymbols)
    .map(([key, symbol]) => `  ${key}: ${workerValue(key, symbol)}`)
    .join(',\n') +
  '\n});\n';
const output = extractSnapshot('vendor/game-original.js', client);
const release = JSON.parse(fs.readFileSync('vendor/dvi-version.json', 'utf8'));
if (release.commit !== client.sourceInfo.commit) throw Error('Unreviewed client commit');
checkClientVersion(
  source,
  client.sourceInfo.changelogVersion,
  release,
  fs.readFileSync(client.sourceInfo.chunks.zh.path, 'utf8'),
);
parse(observedWorker, { ecmaVersion: 'latest', sourceType: 'module' });
const candidate = output.moduleCode + dungeonConfigCode;
const validation = spawnSync(process.execPath, ['scripts/validate-upstream.mjs'], {
  input: candidate,
  encoding: 'utf8',
  timeout: 10000,
});
if (validation.error) throw validation.error;
if (validation.status !== 0 || validation.stdout.trim() !== 'PASS')
  throw Error(
    'Upstream validation failed: ' + (validation.stderr.trim() || validation.signal || 'no confirmation'),
  );

writeGenerated('client', {
  'src/upstream.js': candidate,
  [observed.path]: observedWorker,
  'vendor/manifest.json': JSON.stringify(
    { ...JSON.parse(output.manifest), dungeonWorker: { ...dungeonWorker, observed } },
    null,
    2,
  ),
});
console.log(`Extracted ${output.count} original declarations into src/upstream.js.`);
