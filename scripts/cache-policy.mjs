import assert from 'node:assert/strict';

export const assetCache = 'public, max-age=31536000, immutable';
export const entryCache = 'public, max-age=0, must-revalidate';

export function verifyCache(path, header) {
  const expected = path.startsWith('/assets/') ? assetCache : entryCache;
  const directives = (value) =>
    value
      .toLowerCase()
      .split(',')
      .map((part) => part.trim())
      .sort();
  assert.deepEqual(
    directives(header ?? ''),
    directives(expected),
    path + ': unexpected Cache-Control: ' + header,
  );
}
