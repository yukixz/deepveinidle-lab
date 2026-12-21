import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { pages } from '../src/core/routes.js';

export { pages };
export const routes = [
  '/combat',
  ...pages.filter((page) => page !== 'combat').flatMap((page) => ['/' + page, '/' + page + '/']),
];
export const combatAliases = ['/', '/combat/', '/index.html'];
export const combatRedirectStatus = 308;
export const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
export async function json(file, value) {
  await fs.writeFile(file, JSON.stringify(value, null, 2) + '\n');
}
export async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}
export async function filesIn(root, relative = '') {
  assert.ok(
    !(await fs.lstat(path.join(root, relative))).isSymbolicLink(),
    `Symbolic directory is not allowed: ${relative || root}`,
  );
  const entries = await fs.readdir(path.join(root, relative), { withFileTypes: true });
  const files = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const name = relative ? relative + '/' + e.name : e.name;
    assert.ok(!e.isSymbolicLink(), `Symbolic link is not allowed: ${name}`);
    if (e.isDirectory()) files.push(...(await filesIn(root, name)));
    else {
      assert.ok(e.isFile(), `Not a regular file: ${name}`);
      files.push(name);
    }
  }
  return files;
}
async function digestFiles(root, names) {
  const files = [];
  for (const name of names.sort()) {
    assert.ok(
      !(await fs.lstat(path.join(root, name))).isSymbolicLink(),
      `Symbolic link is not allowed: ${name}`,
    );
    const data = await fs.readFile(path.join(root, name));
    files.push({ path: name, bytes: data.length, sha256: sha256(data) });
  }
  return files;
}
export async function browserPath() {
  if (process.env.RELEASE_BROWSER) {
    await fs.access(process.env.RELEASE_BROWSER);
    return path.resolve(process.env.RELEASE_BROWSER);
  }
  const candidates =
    process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : process.platform === 'win32'
        ? [path.join(process.env.PROGRAMFILES ?? 'C:/Program Files', 'Google/Chrome/Application/chrome.exe')]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw Error('Chrome/Chromium not found. Install a browser or set RELEASE_BROWSER to its executable.');
}
export async function runLogged(command, args, { cwd, log, timeout = 600000 }) {
  const handle = await fs.open(log, 'w');
  const start = Date.now();
  let timer,
    killer,
    timedOut = false;
  try {
    const result = await new Promise((resolve, reject) => {
      const taskEnvironment = { ...process.env };
      delete taskEnvironment.NODE_TEST_CONTEXT;
      const child = spawn(command, args, {
        cwd,
        env: taskEnvironment,
        detached: process.platform !== 'win32',
        stdio: ['ignore', handle.fd, handle.fd],
      });
      child.once('error', reject);
      const stop = (signal) => {
        try {
          if (process.platform === 'win32') child.kill(signal);
          else process.kill(-child.pid, signal);
        } catch (error) {
          if (error.code !== 'ESRCH') reject(error);
        }
      };
      timer = setTimeout(() => {
        timedOut = true;
        stop('SIGTERM');
        killer = setTimeout(() => stop('SIGKILL'), 2000);
      }, timeout);
      child.once('close', (code, signal) => resolve({ exitCode: code, signal }));
    });
    return { ...result, timedOut, milliseconds: Date.now() - start, log };
  } finally {
    clearTimeout(timer);
    clearTimeout(killer);
    await handle.close();
  }
}
function slug(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .replace(/ /g, '-');
}
export function markdownAnchors(text) {
  const anchors = new Set([...text.matchAll(/<a id="([^"]+)"/g)].map((m) => m[1])),
    counts = new Map();
  for (const m of text.matchAll(/^#+ (.+)$/gm)) {
    const key = slug(m[1]),
      count = counts.get(key) ?? 0;
    anchors.add(key + (count ? '-' + count : ''));
    counts.set(key, count + 1);
  }
  return anchors;
}
export async function checkDocs(root) {
  const paths = ['README.md', 'DESIGN.md', 'AGENTS.md', ...(await filesIn(root, 'docs'))].filter((p) =>
    p.endsWith('.md'),
  );
  let links = 0;
  const cache = new Map();
  for (const name of paths) {
    const text = await fs.readFile(path.join(root, name), 'utf8');
    for (const m of text.matchAll(/\]\(([^)]+)\)/g)) {
      const target = m[1];
      if (/^[a-z][a-z\d+.-]*:/i.test(target)) continue;
      const [raw, fragment] = target.split('#');
      const file = raw
        ? path.resolve(root, path.dirname(name), decodeURIComponent(raw))
        : path.join(root, name);
      links++;
      assert.ok(
        file === root || file.startsWith(root + path.sep),
        `Document link leaves repository: ${name}: ${target}`,
      );
      assert.ok((await fs.stat(file)).isFile(), `Missing document target: ${name}: ${target}`);
      if (fragment && file.endsWith('.md')) {
        if (!cache.has(file)) cache.set(file, markdownAnchors(await fs.readFile(file, 'utf8')));
        assert.ok(
          cache.get(file).has(decodeURIComponent(fragment)),
          `Missing document anchor: ${name}: ${target}`,
        );
      }
    }
  }
  return { documents: paths.length, links };
}
export async function checkRedirects(root) {
  const lines = (await fs.readFile(path.join(root, '_redirects'), 'utf8'))
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('#'));
  const expected = [
    ...combatAliases.map((route) => `${route} /combat ${combatRedirectStatus}`),
    ...routes.map((route) => `${route} / 200`),
  ];
  assert.deepEqual(
    lines.map((line) => line.trim().split(/\s+/).join(' ')).sort(),
    expected.sort(),
    'Unexpected route rules',
  );
}
export const copiedFiles = [
  '404.html',
  '_routes.json',
  '_headers',
  '_redirects',
  'src/character-import.user.js',
  'vendor/work-time/LICENSE.txt',
];
const previousCopies = [
  'src/dungeon-observed-worker.js',
  'src/assets/lab.svg',
  'src/assets/search.svg',
  'src/assets/appreciation.jpg',
  'src/assets/dviconomy.svg',
];
export async function distributionFiles(root, { beforeRebuild = false } = {}) {
  const names = await filesIn(root);
  const previous =
    beforeRebuild && !names.includes('_headers') && previousCopies.every((file) => names.includes(file));
  const copies = previous
    ? [...copiedFiles.filter((file) => file !== '_headers'), ...previousCopies]
    : copiedFiles;
  for (const name of names)
    assert.ok(
      name === 'index.html' ||
        copies.includes(name) ||
        /^assets\/[\w-]+-[\w-]{8,}\.(js|css|svg|jpg|png)$/.test(name),
      'Not a production file: ' + name,
    );
  for (const name of ['index.html', ...copies])
    assert.ok(names.includes(name), 'Missing production file: ' + name);
  return digestFiles(root, names);
}
