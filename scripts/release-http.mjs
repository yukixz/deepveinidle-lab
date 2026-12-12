import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { verifyCache } from './cache-policy.mjs';
import { combatAliases, combatRedirectStatus, routes, sha256 } from './release-common.mjs';

export const notFoundPaths = [
  '/release-unknown-page',
  '/release-unknown-page/nested/',
  '/release-unknown-page?unused=1',
  '/collection',
  '/collection/',
  '/src/release-missing.js',
  '/assets/release-missing.js',
  '/vendor/release-missing.js',
];

export function normalizeHostedHtml(html) {
  // Cloudflare's analytics loader is the only permitted hosting modification.
  return html
    .replace(
      /<script\b(?=[^>]*\bsrc=["']https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js(?:\/[^"']*)?["'])[^>]*>\s*<\/script>/gi,
      '',
    )
    .replace(/<!--\s*Cloudflare (?:Web|Pages) Analytics\s*-->/gi, '')
    .replace(/<!--\s*End Cloudflare (?:Web|Pages) Analytics\s*-->/gi, '')
    .replace(/>\s+</g, '><')
    .trim();
}
export async function verifyHttp(base, root, manifest) {
  const url = new URL(base);
  assert.ok(['http:', 'https:'].includes(url.protocol), 'Expected HTTP(S) target');
  assert.equal(url.pathname, '/', 'Target must be an origin URL');
  assert.ok(
    !url.search && !url.hash && !url.username && !url.password,
    'Target must not contain credentials/query/fragment',
  );
  const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  const built = manifest.some((file) => file.path.startsWith('assets/'));
  async function fetchPath(relative) {
    const response = await fetch(new URL(relative, url), {
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
      headers: { 'Cache-Control': 'no-cache' },
    });
    assert.equal(response.status, 200, `${relative}: HTTP ${response.status}`);
    assert.equal(new URL(response.url).pathname, relative, `${relative}: route path changed`);
    if (built && !relative.startsWith('/vendor/'))
      verifyCache(relative, response.headers.get('cache-control'));
    return response;
  }
  async function batches(items, check) {
    for (let i = 0; i < items.length; i += 6) {
      const results = await Promise.allSettled(items.slice(i, i + 6).map(check));
      for (const result of results) if (result.status === 'rejected') throw result.reason;
    }
  }
  await batches(routes, async (route) => {
    const response = await fetchPath(route);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(
      normalizeHostedHtml(await response.text()),
      normalizeHostedHtml(html),
      `${route}: unexpected HTML content`,
    );
  });
  const redirects = [...combatAliases, '/?unused=1'];
  await batches(redirects, async (route) => {
    const response = await fetch(new URL(route, url), {
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, combatRedirectStatus, `${route}: expected combat redirect`);
    assert.equal(
      new URL(response.headers.get('location'), url).href,
      new URL('/combat' + new URL(route, url).search, url).href,
      `${route}: unexpected redirect target`,
    );
    await response.arrayBuffer();
  });
  const notFoundHtml = normalizeHostedHtml(await fs.readFile(path.join(root, '404.html'), 'utf8'));
  const missing = built
    ? [
        ...notFoundPaths,
        '/src/app.js',
        '/src/dungeon-observed-worker.js',
        '/src/assets/lab.svg',
        '/vendor/game-original.js',
      ]
    : notFoundPaths;
  await batches(missing, async (route) => {
    const response = await fetch(new URL(route, url), {
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, 404, `${route}: expected HTTP 404`);
    assert.equal(response.headers.get('location'), null, `${route}: unexpected redirect`);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(normalizeHostedHtml(await response.text()), notFoundHtml, `${route}: unexpected 404 page`);
  });
  const assets = manifest.filter(
    (f) => !['index.html', '404.html', '_redirects', '_routes.json', '_headers'].includes(f.path),
  );
  // Limited batches avoid flooding the production origin; all resources are verified.
  await batches(assets, async (file) => {
    const response = await fetchPath('/' + file.path);
    const data = Buffer.from(await response.arrayBuffer());
    assert.equal(data.length, file.bytes, `${file.path}: byte length mismatch`);
    assert.equal(sha256(data), file.sha256, `${file.path}: SHA-256 mismatch`);
  });
  return {
    base: url.origin,
    routes: routes.length,
    assets: assets.length,
    html: 'exact except Cloudflare analytics loader',
    redirects: redirects.length,
    notFound: missing.length,
  };
}

export async function verifyUsageRoute(base) {
  const response = await fetch(new URL('/api/usage', base), {
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 405, '/api/usage must be served by the Pages Function');
  assert.equal(response.headers.get('allow'), 'POST');
  return response.status;
}

export async function verifyUsageStatsRoute(base) {
  const response = await fetch(new URL('/api/usage-stats', base), {
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 401, '/api/usage-stats must reject queries without a key');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.status;
}
