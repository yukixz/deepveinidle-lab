import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { verifyCache } from './cache-policy.mjs';
import { combatAliases, combatRedirectStatus, routes, sha256 } from './release-common.mjs';

export const notFoundPaths = [
  '/release-unknown-page',
  '/release-unknown-page/nested/',
  '/release-unknown-page?unused=1',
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

// All routes on one deployment share the same deadline, including in-flight retries.
async function retryPending(readiness, pending, requestTimeout, check) {
  const { started, timeoutMs, intervalMs, onRetry } = readiness;
  const deadline = started + timeoutMs;
  const elapsedMs = Math.round(performance.now() - started);
  for (const entry of pending) await onRetry({ ...entry, elapsedMs });
  const delay = Math.min(intervalMs, deadline - performance.now());
  if (delay > 0) await sleep(Math.ceil(delay));
  const remaining = Math.floor(deadline - performance.now());
  const details = pending.map(({ route, reason }) => `${route}: ${reason}`).join(', ');
  const timeout = `${details}, deployment readiness timed out after ${timeoutMs} ms`;
  if (remaining <= 0) throw Error(timeout);
  const signal = AbortSignal.timeout(Math.min(requestTimeout, remaining));
  try {
    return await check(signal);
  } catch (error) {
    if (signal.aborted && remaining <= requestTimeout) throw Error(timeout, { cause: error });
    throw error;
  }
}

function appEntry(html) {
  return html.match(
    /<script\b(?=[^>]*\stype=["']module["'])[^>]*\ssrc=["'](\/assets\/app-[\w-]{8,}\.js)["']/i,
  )?.[1];
}

export async function verifyHttp(base, root, manifest, readiness) {
  const url = new URL(base);
  assert.ok(['http:', 'https:'].includes(url.protocol), 'Expected HTTP(S) target');
  assert.equal(url.pathname, '/', 'Target must be an origin URL');
  assert.ok(
    !url.search && !url.hash && !url.username && !url.password,
    'Target must not contain credentials/query/fragment',
  );
  const html = normalizeHostedHtml(await fs.readFile(path.join(root, 'index.html'), 'utf8'));
  const expectedEntry = appEntry(html);
  async function fetchPath(relative, signal = AbortSignal.timeout(30000)) {
    const response = await fetch(new URL(relative, url), {
      redirect: 'manual',
      signal,
      headers: { 'Cache-Control': 'no-cache' },
    });
    assert.equal(response.status, 200, `${relative}: HTTP ${response.status}`);
    assert.equal(new URL(response.url).pathname, relative, `${relative}: route path changed`);
    if (!relative.startsWith('/vendor/')) verifyCache(relative, response.headers.get('cache-control'));
    return response;
  }
  async function batches(items, check) {
    for (let i = 0; i < items.length; i += 6) {
      const results = await Promise.allSettled(items.slice(i, i + 6).map(check));
      for (const result of results) if (result.status === 'rejected') throw result.reason;
    }
  }
  async function checkPages(paths, signal) {
    const pending = [];
    await batches(paths, async (route) => {
      const response = await fetchPath(route, signal);
      assert.match(response.headers.get('content-type') ?? '', /text\/html/);
      const actual = normalizeHostedHtml(await response.text());
      const entry = appEntry(actual);
      if (readiness && expectedEntry && entry && entry !== expectedEntry)
        pending.push({ route, reason: `received ${entry}, expected ${expectedEntry}` });
      else assert.equal(actual, html, `${route}: unexpected HTML content`);
    });
    return pending;
  }
  let pending = await checkPages(routes);
  while (pending.length) {
    const paths = pending.map(({ route }) => route);
    pending = await retryPending(readiness, pending, 30000, (signal) => checkPages(paths, signal));
  }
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
  await batches(notFoundPaths, async (route) => {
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
    notFound: notFoundPaths.length,
  };
}

async function fetchFunction(base, route, readiness) {
  const request = (signal) =>
    fetch(new URL(route, base), {
      redirect: 'manual',
      signal,
      headers: readiness ? { 'Cache-Control': 'no-cache' } : undefined,
    });
  let response = await request(AbortSignal.timeout(10000));
  while (readiness && response.status === 404) {
    await response.body?.cancel();
    response = await retryPending(readiness, [{ route, reason: 'HTTP 404' }], 10000, request);
  }
  return response;
}

export async function verifyUsageRoute(base, readiness, route = '/api/usage') {
  const response = await fetchFunction(base, route, readiness);
  assert.equal(response.status, 405, route + ' must be served by the Pages Function');
  assert.equal(response.headers.get('allow'), 'POST');
  return response.status;
}

export async function verifyUsageStatsRoute(base, readiness) {
  const response = await fetchFunction(base, '/api/usage-stats', readiness);
  assert.equal(response.status, 401, '/api/usage-stats must reject queries without a key');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.status;
}

export async function verifySupportRoutes(base, readiness) {
  const admin = await fetchFunction(base, '/api/admin/support', readiness);
  assert.equal(admin.status, 401, 'Support management requires an admin key');
  assert.equal(admin.headers.get('cache-control'), 'no-store');
  const leaderboard = await fetchFunction(base, '/api/support', readiness);
  assert.equal(leaderboard.status, 200, 'Support leaderboard unavailable');
  const { rows } = await leaderboard.json();
  assert.ok(
    Array.isArray(rows) &&
      rows.every(
        (row) =>
          Object.keys(row).length === 2 &&
          typeof row.nickname === 'string' &&
          Number.isSafeInteger(row.cents) &&
          row.cents > 0,
      ),
    'Unexpected public leaderboard fields',
  );
  return { admin: admin.status, public: leaderboard.status };
}
