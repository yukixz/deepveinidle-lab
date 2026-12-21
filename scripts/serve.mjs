import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { combatAliases, combatRedirectStatus, routes } from './release-common.mjs';
import { assetCache, entryCache } from './cache-policy.mjs';
import { recoverGenerated } from './generated-files.mjs';

recoverGenerated();

const root = path.resolve(process.argv[2] ?? process.cwd()),
  port = Number(process.env.PORT || 4173);
const mime = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const notFound = fs.readFileSync(path.join(root, '404.html'));

function send(res, status, type, body, cache = 'no-store') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

const server = http
  .createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (combatAliases.includes(url.pathname)) {
        res.writeHead(combatRedirectStatus, { Location: '/combat' + url.search });
        res.end();
        return;
      }
      const toolPage = routes.includes(url.pathname);
      const relative = toolPage ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
      const file = path.resolve(root, relative);
      const docs = ['DESIGN.md', 'README.md'];
      if (
        !file.startsWith(root + path.sep) ||
        relative.split(/[\\/]/).some((part) => part.startsWith('.')) ||
        relative.startsWith('node_modules') ||
        /^(docs|reports)(\/|$)/.test(relative) ||
        relative === 'AGENTS.md' ||
        (path.extname(file) === '.md' && !docs.includes(relative))
      ) {
        send(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
        return;
      }
      if (
        !toolPage &&
        !docs.includes(relative) &&
        !relative.startsWith('assets/') &&
        !relative.startsWith('src/') &&
        !relative.startsWith('vendor/')
      ) {
        send(res, 404, mime['.html'], notFound);
        return;
      }
      const content = fs.readFileSync(file);
      const cache =
        root === process.cwd() ? 'no-store' : relative.startsWith('assets/') ? assetCache : entryCache;
      send(res, 200, mime[path.extname(file)] || 'application/octet-stream', content, cache);
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) send(res, 404, mime['.html'], notFound);
      else if (error instanceof URIError) send(res, 400, 'text/plain; charset=utf-8', 'Bad request');
      else {
        console.error(error);
        send(res, 500, 'text/plain; charset=utf-8', 'Internal server error');
      }
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`Alice’s Lab: http://127.0.0.1:${server.address().port}`));
