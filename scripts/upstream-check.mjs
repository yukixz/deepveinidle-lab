import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { hash } from './extract-snapshot.mjs';
import { client, dungeonWorker } from './upstream-config.mjs';
import { clientVersion } from './validate-upstream.mjs';

const homepage = new URL('/', client.sourceInfo.sourceUrl).href;

const versionUrl = homepage + 'version.json';

function assetUrl(paths, label) {
  const urls = new Set(paths.map((path) => new URL(path, homepage).href));
  assert.equal(urls.size, 1, `Expected one ${label} URL, found ${urls.size}`);
  const [url] = urls;
  assert.ok(url.startsWith(homepage + 'assets/'), `Unexpected ${label} URL: ${url}`);
  return url;
}

function clientUrl(html) {
  const paths = [];
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    if (!/\stype\s*=\s*["']module["']/i.test(tag)) continue;
    const src = tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (src && /(?:^|\/)assets\/index-[\w-]+\.js$/.test(src)) paths.push(src);
  }
  return assetUrl(paths, 'client');
}

function workerUrl(source) {
  const matches = source.matchAll(
    /new URL\(\s*["'](\/assets\/depthssim\.worker-[\w-]+\.js)["']\s*,\s*import\.meta\.url\s*\)/g,
  );
  return assetUrl(
    Array.from(matches, (m) => m[1]),
    'dungeon Worker',
  );
}

function compare(baseline, sourceUrl, bytes) {
  const sha256 = hash(bytes);
  return {
    url: sourceUrl,
    sha256,
    urlChanged: sourceUrl !== baseline.sourceUrl,
    contentChanged: sha256 !== baseline.sha256,
  };
}

/** Inspect the public client and its paired Worker as data only. */
export async function checkUpstream(request = fetch) {
  async function read(url) {
    try {
      const response = await request(url, {
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(30000),
      });
      assert.equal(response.status, 200, 'HTTP ' + response.status);
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      const expected =
        url === homepage
          ? ['text/html']
          : url === versionUrl
            ? ['application/json']
            : ['text/javascript', 'application/javascript'];
      assert.ok(expected.includes(type), 'Unexpected Content-Type: ' + type);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.ok(bytes.length, 'Empty response');
      return bytes;
    } catch (error) {
      throw Error(`${url}: ${error.cause?.message ?? error.message}`, { cause: error });
    }
  }
  const entryUrl = clientUrl((await read(homepage)).toString());
  const entry = await read(entryUrl);
  const loader = entry.toString();
  const url = assetUrl(
    Array.from(loader.matchAll(/import\("\.\/(main-[\w-]+\.js)"\)/g), (m) => 'assets/' + m[1]),
    'main',
  );
  const zhUrl = assetUrl(
    Array.from(loader.matchAll(/"(assets\/zh-[\w-]+\.js)"/g), (m) => m[1]),
    'zh',
  );
  const bytes = await read(url);
  const source = bytes.toString();
  const worker = workerUrl(source);
  const release = JSON.parse(await read(versionUrl));
  const zhBytes = await read(zhUrl);
  const version = clientVersion(source, release, zhBytes.toString());
  const { chunks } = client.sourceInfo;
  const assets = {
    entry: compare(chunks.entry, entryUrl, entry),
    zh: compare(chunks.zh, zhUrl, zhBytes),
    client: compare(client.sourceInfo, url, bytes),
    dungeonWorker: compare(dungeonWorker, worker, await read(worker)),
  };
  const baselineVersion = client.sourceInfo.changelogVersion;
  const changed =
    version !== baselineVersion || Object.values(assets).some((a) => a.urlChanged || a.contentChanged);
  return { status: changed ? 'changed' : 'unchanged', baselineVersion, version, assets };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { json: { type: 'boolean' } } });
  try {
    const result = await checkUpstream();
    if (values.json) console.log(JSON.stringify(result, null, 2));
    else {
      console.log(
        result.status === 'changed' ? '公开资源有变化' : '公开资源未变化',
        result.baselineVersion,
        '→',
        result.version,
      );
      for (const [name, asset] of Object.entries(result.assets)) {
        console.log(
          name,
          asset.urlChanged ? '地址变化' : '地址相同',
          asset.contentChanged ? '内容变化' : '内容相同',
        );
        console.log(asset.url, asset.sha256);
      }
    }
  } catch (error) {
    console.error('上游检查失败', error.message);
    process.exitCode = 1;
  }
}
