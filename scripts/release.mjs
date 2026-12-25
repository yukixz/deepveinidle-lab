import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { analyticsMode } from './release-analytics.mjs';
import { distributionFiles, json, readJson } from './release-common.mjs';
import { verifyHttp, verifyUsageRoute, verifyUsageStatsRoute, verifySupportRoutes } from './release-http.mjs';
import { verifyBrowser } from './release-browser.mjs';

export async function verify(
  url,
  directory,
  { dist = 'dist', analytics = 'live', readiness, mode = 'full' } = {},
) {
  analyticsMode(analytics);
  assert.ok(url, '--url is required');
  assert.ok(['full', 'assets', 'smoke'].includes(mode), 'Unknown verification mode');
  const result = { url, mode, status: 'failed', retries: [] };
  await fs.mkdir(directory, { recursive: true });
  try {
    if (readiness)
      readiness = {
        ...readiness,
        started: performance.now(),
        onRetry(entry) {
          result.retries.push(entry);
          console.log(url, entry);
        },
      };
    const files = mode === 'smoke' ? [] : await distributionFiles(dist);
    result.http = await verifyHttp(url, dist, files, readiness);
    if (mode !== 'assets') {
      result.http.usageRoute = await verifyUsageRoute(url, readiness);
      result.http.snapshotRoute = await verifyUsageRoute(url, readiness, '/api/snapshot');
      result.http.usageStatsRoute = await verifyUsageStatsRoute(url, readiness);
      result.http.support = await verifySupportRoutes(url, readiness);
      result.browser = await verifyBrowser(url, (await readJson('package.json')).version, directory, {
        analytics,
        smoke: true,
      });
    }
    result.status = 'passed';
    console.log(JSON.stringify(result));
  } catch (error) {
    result.error = error.message;
    throw error;
  } finally {
    await json(path.join(directory, 'verify.json'), result);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { url: { type: 'string' }, analytics: { type: 'string' } } });
  await verify(values.url, '.test-artifacts/manual', { analytics: values.analytics });
}
