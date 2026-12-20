import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { progressRecord } from '../render.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const renderJs = path.join(repoRoot, 'render.js');

function run(args) {
  return spawnSync(process.execPath, [renderJs, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

// Walks to the IDAT chunk, inflates it and returns the first pixel.
function firstPixel(png) {
  let offset = 8;
  let idat = null;
  while (offset < png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    if (type === 'IDAT') idat = png.subarray(offset + 8, offset + 8 + len);
    offset += 12 + len;
  }
  assert.ok(idat, 'no IDAT chunk found');
  const raw = inflateSync(idat);
  assert.equal(raw[0], 0, 'first scanline filter byte must be 0');
  return [...raw.subarray(1, 5)];
}

test('--frame 450 writes frame-0450.png as a 1280x720 RGBA PNG', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lh-'));
  const res = run(['--frame', '450', '--out', dir]);
  assert.equal(res.status, 0, res.stderr);

  const file = path.join(dir, 'frame-0450.png');
  assert.ok(existsSync(file), `${file} should exist`);

  const png = readFileSync(file);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk right after the signature
  assert.equal(png.readUInt32BE(8), 13);
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(png.readUInt32BE(16), 1280);
  assert.equal(png.readUInt32BE(20), 720);
  assert.equal(png[24], 8); // bit depth
  assert.equal(png[25], 6); // colour type: RGBA

  // The frame is a full scene since T-003; only the alpha is guaranteed.
  assert.equal(firstPixel(png)[3], 255);
});

test('--frame 900 exits with code 1', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lh-'));
  const res = run(['--frame', '900', '--out', dir]);
  assert.equal(res.status, 1);
});

test('no arguments exits with code 1', () => {
  const res = run([]);
  assert.equal(res.status, 1);
});

// --- progressRecord ---------------------------------------------------------

test('progressRecord: 100 of 900 frames in 50 s gives fps 2 and eta 400', () => {
  const startedAt = 1_700_000_000_000;
  const now = startedAt + 50_000;
  const rec = progressRecord({ startedAt, now, total: 900, written: 100 });
  assert.equal(rec.framesPerSecond, 2);
  assert.equal(rec.etaSeconds, 400);
});

test('progressRecord: framesPerSecond rounds to one decimal', () => {
  // 2 frames in 300 ms is 6.666... fps, which must round up to 6.7.
  const rec = progressRecord({ startedAt: 0, now: 300, total: 900, written: 2 });
  assert.equal(rec.framesPerSecond, 6.7);
});

test('progressRecord: written 0 gives fps 0 and eta null', () => {
  const rec = progressRecord({ startedAt: 0, now: 10_000, total: 900, written: 0 });
  assert.equal(rec.framesPerSecond, 0);
  assert.equal(rec.etaSeconds, null);
});

test('progressRecord: now === startedAt gives fps 0 and eta null', () => {
  const t = 1_700_000_000_000;
  const rec = progressRecord({ startedAt: t, now: t, total: 900, written: 100 });
  assert.equal(rec.framesPerSecond, 0);
  assert.equal(rec.etaSeconds, null);
});

test('progressRecord: written === total gives etaSeconds null', () => {
  const rec = progressRecord({ startedAt: 0, now: 10_000, total: 900, written: 900 });
  assert.equal(rec.framesPerSecond, 90);
  assert.equal(rec.etaSeconds, null);
});

test('progressRecord: done and film pass through and default to false', () => {
  const base = { startedAt: 0, now: 10_000, total: 900, written: 100 };
  const on = progressRecord({ ...base, done: true, film: true });
  assert.equal(on.done, true);
  assert.equal(on.film, true);
  const off = progressRecord(base);
  assert.equal(off.done, false);
  assert.equal(off.film, false);
});

test('progressRecord: the two timestamps are ISO strings of the inputs', () => {
  const startedAt = 1_700_000_000_000;
  const now = startedAt + 12_345;
  const rec = progressRecord({ startedAt, now, total: 900, written: 100 });
  assert.equal(typeof rec.startedAt, 'string');
  assert.equal(typeof rec.updatedAt, 'string');
  assert.equal(rec.startedAt, new Date(startedAt).toISOString());
  assert.equal(rec.updatedAt, new Date(now).toISOString());
});

// --- the CLI guard ----------------------------------------------------------

test('importing render.js renders nothing and writes no file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lh-rj-'));
  const res = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `import ${JSON.stringify(renderJs)};`],
    { cwd: dir, encoding: 'utf8' }
  );
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(readdirSync(dir), [], 'importing render.js wrote a file');
});

test('--frame 0 writes the PNG and no progress.json beside it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lh-frame0-'));
  const res = run(['--frame', '0', '--out', dir]);
  assert.equal(res.status, 0, res.stderr);
  assert.ok(existsSync(path.join(dir, 'frame-0000.png')), 'frame PNG should exist');
  assert.ok(!existsSync(path.join(dir, 'progress.json')), 'progress.json must not be written');
});