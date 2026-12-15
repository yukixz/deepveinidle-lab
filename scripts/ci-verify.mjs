import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verify } from './release.mjs';

export async function verifyTargets(channel, exact, run = verify) {
  assert.ok(['preview', 'production'].includes(channel), 'Missing release channel');
  assert.match(exact ?? '', /^https:\/\/[a-f0-9]{8}\.dvi-lab\.pages\.dev$/, 'Missing exact deployment');
  const alias = channel === 'preview' ? 'https://preview.dvi-lab.pages.dev' : 'https://dvi-lab.pages.dev';
  const root = process.cwd(),
    base = path.join(root, '.test-artifacts', 'ci');
  const targets = [
    ['exact', exact],
    ['channel', alias],
  ];
  const results = await Promise.allSettled(
    targets.map(async ([name, url]) =>
      run(
        root,
        path.join(base, 'check'),
        path.join(base, 'package'),
        url,
        path.join(base, 'verify-' + name),
        { analytics: 'exclude', readiness: { timeoutMs: 60_000, intervalMs: 2000 } },
      ),
    ),
  );
  const failures = results.flatMap((r, i) =>
    r.status === 'rejected' ? [targets[i][0] + ': ' + r.reason.message] : [],
  );
  if (failures.length) throw Error(failures.join('\n'));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await verifyTargets(process.argv[2], process.env.DEPLOYMENT_URL);
}
