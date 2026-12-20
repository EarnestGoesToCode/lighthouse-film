import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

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