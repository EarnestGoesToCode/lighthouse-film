import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOST, previewHandler } from '../tools/serve.js';

function fixture(t) {
  const parent = mkdtempSync(join(realpathSync(tmpdir()), 'lighthouse-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'preview');
  mkdirSync(root);
  return { parent, root, handler: previewHandler(root) };
}

async function request(handler, url, options = {}) {
  const chunks = [];
  const res = new Writable({
    write(chunk, encoding, done) { chunks.push(chunk); done(); },
  });
  res.writeHead = (status, headers) => {
    res.status = status;
    res.headers = headers;
    res.headersSent = true;
  };
  const { method = 'GET', host = '127.0.0.1:8080', range } = options;
  await handler({ url, method, headers: { host, range } }, res);
  return { status: res.status, headers: res.headers, body: Buffer.concat(chunks).toString() };
}

test('loopback only, expected hosts, read methods and player routes', async () => {
  const serve = previewHandler();
  assert.equal(HOST, '127.0.0.1');
  for (const file of ['/', '/index.html', '/dashboard.html', '/src/player.js', '/src/scene.js?reload=1']) {
    const ok = await request(serve, file, { host: 'localhost:8080' });
    assert.equal(ok.status, 200, file);
    assert.ok(ok.body.length > 0);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.equal(ok.headers['cross-origin-resource-policy'], 'same-origin');
    const head = await request(serve, file, { method: 'HEAD' });
    assert.equal(head.body, '');
    assert.equal(head.headers['content-length'], Buffer.byteLength(ok.body));
  }
  assert.equal((await request(serve, '/', { host: 'unrelated.example' })).status, 403);
  const post = await request(serve, '/', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, 'GET, HEAD');
});

test('private paths, traversal, malformed encodings and non-player files are inaccessible', async () => {
  const serve = previewHandler();
  for (const url of ['/.git/config', '/%2ecrew/director.json', '/.worktrees/qwen-1/index.html',
    '/src/../index.html', '/src/%2e%2e%2findex.html', '/src/.secret.js', '/src/a%5cb.js',
    '/src/%00.js', '/out/other.mp4', '/crew/dispatch.mjs', '/package.json', '/tools/serve.js',
    '//other.example/index.html', '/%252e%252e/index.html', '/README.md']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await request(serve, url, { method });
      assert.equal(response.status, 404, url);
      assert.equal(response.body, '');
    }
  }
  assert.equal((await request(serve, '/%GG')).status, 400);
});

test('a symlink cannot expose a private file or replace a public directory', async t => {
  const { root, parent, handler } = fixture(t);
  writeFileSync(join(parent, 'stats.json'), 'private');
  symlinkSync(join(parent, 'stats.json'), join(root, 'index.html'));
  symlinkSync(parent, join(root, 'out'), 'dir');
  for (const url of ['/', '/out/stats.json']) {
    const result = await request(handler, url);
    assert.equal(result.status, 404);
    assert.equal(result.body, '');
  }
});

test('dashboard data and streaming movie seeks work without loading a production file', async t => {
  const { root, handler } = fixture(t);
  mkdirSync(join(root, 'out'));
  for (const name of ['stats.json', 'progress.json', 'contact-sheet.png', 'film.mp4']) {
    writeFileSync(join(root, 'out', name), '0123456789');
    assert.equal((await request(handler, '/out/' + name + '?t=123')).body, '0123456789');
  }
  const movie = '/out/film.mp4';
  for (const [range, expected] of [['bytes=2-4','234'], ['bytes=-3','789'], ['bytes=8-','89']]) {
    const part = await request(handler, movie, { range });
    assert.equal(part.status, 206);
    assert.equal(part.body, expected);
    assert.equal(part.headers['content-length'], expected.length);
  }
  const beyond = await request(handler, movie, { range: 'bytes=10-' });
  assert.equal(beyond.status, 416);
  assert.equal(beyond.headers['content-range'], 'bytes */10');
  assert.equal((await request(handler, movie, { method:'HEAD' })).body, '');
});
