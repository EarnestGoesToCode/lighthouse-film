#!/usr/bin/env node
// Local-only player and dashboard. Serve the assets they need, never a checkout.
import { createServer } from 'node:http';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
export const HOST = '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
};

export function contentType(ext) {
  return TYPES[ext.toLowerCase()] ?? 'application/octet-stream';
}

const pages = new Set(['/index.html', '/dashboard.html', '/out/progress.json',
  '/out/stats.json', '/out/film.mp4', '/out/contact-sheet.png']);

// Decode once without URL normalization, so dot segments cannot be elided.
function asset(url) {
  const name = decodeURIComponent(url.split('?', 1)[0]);
  if (name === '/') return '/index.html';
  if (pages.has(name) || /^\/src\/[a-zA-Z0-9_-]+\.js$/.test(name)) return name;
  return null;
}

// Ignore unsupported range syntax. Return false for unsatisfiable requests.
function movieRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value ?? '');
  if (!match || !(match[1] || match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start > end ? false : { start, end };
}

export function previewHandler(directory = ROOT) {
  const root = path.resolve(directory);
  return async (req, res) => {
    const headers = {
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    };
    function empty(status, extra = {}) {
      res.writeHead(status, { ...headers, ...extra });
      res.end();
    }
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i.test(req.headers.host ?? ''))
      return empty(403);
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return empty(405, { allow: 'GET, HEAD' });

    let name;
    try { name = asset(req.url); } catch { return empty(400); }
    if (!name) return empty(404);
    const file = path.join(root, name);
    let handle;
    try {
      // Also exclude symlinks to hidden files or through a linked directory.
      if (await realpath(file) !== file) return empty(404);
      handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const stat = await handle.stat();
      if (!stat.isFile()) return empty(404);

      const video = name === '/out/film.mp4';
      if (video) headers['accept-ranges'] = 'bytes';
      const range = video && req.method === 'GET' ? movieRange(req.headers.range, stat.size) : null;
      if (range === false) return empty(416, { 'content-range': 'bytes */' + stat.size });
      if (range) headers['content-range'] = 'bytes ' + range.start + '-' + range.end + '/' + stat.size;
      headers['content-type'] = contentType(path.extname(file));
      headers['content-length'] = range ? range.end - range.start + 1 : stat.size;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === 'HEAD' || !stat.size) return res.end();
      await pipeline(handle.createReadStream({ ...range, autoClose: false }), res);
    } catch {
      if (!res.headersSent) return empty(404);
      res.destroy();
    } finally {
      await handle?.close().catch(() => {});
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Expected a port from 1 to 65535');
    process.exit(1);
  }
  createServer(previewHandler()).listen(port, HOST, () => {
    console.log('Lighthouse preview at http://' + HOST + ':' + port + '/');
  });
}
