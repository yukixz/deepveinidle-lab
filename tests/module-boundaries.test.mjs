import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { parse } from 'acorn';

test('browser modules resolve locally without reverse page dependencies', () => {
  const files = readdirSync('src', { recursive: true }).filter((file) => file.endsWith('.js'));
  for (const file of files) {
    if (['upstream.js', 'dungeon-observed-worker.js', 'character-import.user.js'].includes(file)) continue;
    const source = readFileSync(join('src', file), 'utf8');
    const module = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
    const [layer, page] = normalize(file).split(/[\\/]/);
    for (const statement of module.body) {
      const specifier = statement.source?.value;
      if (!specifier) continue;
      const path = join(dirname(file), specifier);
      assert.ok(statSync(join('src', path)).isFile(), file + ' -> ' + path);
      const [target, owner] = path.split(/[\\/]/);
      if (target === 'pages' && file !== 'app.js') {
        assert.ok(layer === 'pages' && page === owner, file + ' -> ' + path);
      }
      if (layer === 'utils') assert.equal(target, 'utils', file + ' -> ' + path);
    }
  }
});
