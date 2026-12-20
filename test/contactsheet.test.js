import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBuffer, clear, setPixel, getPixel } from '../src/buffer.js';
import { downscale, pasteInto } from '../tools/contact-sheet.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolPath = path.join(repoRoot, 'tools', 'contact-sheet.js');

test('downscale by 1 returns the same pixels', () => {
  const buf = createBuffer(3, 2);
  for (let i = 0; i < buf.data.length; i++) buf.data[i] = (i * 37) % 256;
  const out = downscale(buf, 1);
  assert.equal(out.width, 3);
  assert.equal(out.height, 2);
  assert.deepEqual([...out.data], [...buf.data]);
});

test('downscale of a 4x4 buffer by 2 gives the block means', () => {
  // A hand-filled buffer so every block mean is known exactly. Each 2x2 block
  // holds four distinct pixels whose per-channel mean is a round number.
  const buf = createBuffer(4, 4);
  // top-left block, mean [10, 20, 30, 40]
  setPixel(buf, 0, 0, 8, 18, 28, 38);
  setPixel(buf, 1, 0, 10, 20, 30, 40);
  setPixel(buf, 0, 1, 10, 20, 30, 40);
  setPixel(buf, 1, 1, 12, 22, 32, 42);
  // top-right block, mean [50, 60, 70, 80]
  setPixel(buf, 2, 0, 48, 58, 68, 78);
  setPixel(buf, 3, 0, 50, 60, 70, 80);
  setPixel(buf, 2, 1, 50, 60, 70, 80);
  setPixel(buf, 3, 1, 52, 62, 72, 82);
  // bottom-left block, mean [90, 100, 110, 120]
  setPixel(buf, 0, 2, 88, 98, 108, 118);
  setPixel(buf, 1, 2, 90, 100, 110, 120);
  setPixel(buf, 0, 3, 90, 100, 110, 120);
  setPixel(buf, 1, 3, 92, 102, 112, 122);
  // bottom-right block, mean [130, 140, 150, 160]
  setPixel(buf, 2, 2, 128, 138, 148, 158);
  setPixel(buf, 3, 2, 130, 140, 150, 160);
  setPixel(buf, 2, 3, 130, 140, 150, 160);
  setPixel(buf, 3, 3, 132, 142, 152, 162);

  const out = downscale(buf, 2);
  assert.equal(out.width, 2);
  assert.equal(out.height, 2);
  assert.deepEqual(getPixel(out, 0, 0), [10, 20, 30, 40]);
  assert.deepEqual(getPixel(out, 1, 0), [50, 60, 70, 80]);
  assert.deepEqual(getPixel(out, 0, 1), [90, 100, 110, 120]);
  assert.deepEqual(getPixel(out, 1, 1), [130, 140, 150, 160]);
});

test('downscale rounds a block mean of x.5 up rather than truncating', () => {
  // One 2x2 block whose per-channel mean is 2.5: rounds to 3, truncates to 2.
  const buf = createBuffer(2, 2);
  setPixel(buf, 0, 0, 2, 2, 2, 2);
  setPixel(buf, 1, 0, 2, 2, 2, 2);
  setPixel(buf, 0, 1, 3, 3, 3, 3);
  setPixel(buf, 1, 1, 3, 3, 3, 3);
  const out = downscale(buf, 2);
  assert.equal(out.width, 1);
  assert.equal(out.height, 1);
  assert.deepEqual(getPixel(out, 0, 0), [3, 3, 3, 3]);
});

test('downscale throws RangeError for a non-integer or zero factor', () => {
  const buf = createBuffer(4, 4);
  assert.throws(() => downscale(buf, 0), RangeError);
  assert.throws(() => downscale(buf, 1.5), RangeError);
  assert.throws(() => downscale(buf, -1), RangeError);
  assert.throws(() => downscale(buf, NaN), RangeError);
});

test('downscale averages the alpha channel too', () => {
  const buf = createBuffer(2, 2);
  setPixel(buf, 0, 0, 7, 7, 7, 100);
  setPixel(buf, 1, 0, 7, 7, 7, 200);
  setPixel(buf, 0, 1, 7, 7, 7, 100);
  setPixel(buf, 1, 1, 7, 7, 7, 200);
  const out = downscale(buf, 2);
  // rgb mean 7, alpha mean (100+200+100+200)/4 = 150
  assert.deepEqual(getPixel(out, 0, 0), [7, 7, 7, 150]);
});

test('pasteInto copies src at (x, y) and leaves the rest of dst alone', () => {
  const dst = createBuffer(4, 4);
  clear(dst, 0, 0, 0, 255);
  const src = createBuffer(2, 2);
  setPixel(src, 0, 0, 11, 12, 13, 14);
  setPixel(src, 1, 0, 21, 22, 23, 24);
  setPixel(src, 0, 1, 31, 32, 33, 34);
  setPixel(src, 1, 1, 41, 42, 43, 44);

  pasteInto(dst, src, 1, 2);

  assert.deepEqual(getPixel(dst, 1, 2), [11, 12, 13, 14]);
  assert.deepEqual(getPixel(dst, 2, 2), [21, 22, 23, 24]);
  assert.deepEqual(getPixel(dst, 1, 3), [31, 32, 33, 34]);
  assert.deepEqual(getPixel(dst, 2, 3), [41, 42, 43, 44]);
  // untouched areas keep the destination colour
  assert.deepEqual(getPixel(dst, 0, 0), [0, 0, 0, 255]);
  assert.deepEqual(getPixel(dst, 0, 2), [0, 0, 0, 255]);
  assert.deepEqual(getPixel(dst, 3, 3), [0, 0, 0, 255]);
});

test('pasteInto writes only the part that fits off the right and bottom', () => {
  const dst = createBuffer(4, 4);
  clear(dst, 0, 0, 0, 255);
  const src = createBuffer(2, 2);
  setPixel(src, 0, 0, 1, 1, 1, 1);
  setPixel(src, 1, 0, 2, 2, 2, 2);
  setPixel(src, 0, 1, 3, 3, 3, 3);
  setPixel(src, 1, 1, 4, 4, 4, 4);

  // partly off the right edge: only src column 0 lands in the 4-wide dst
  pasteInto(dst, src, 3, 0);
  assert.deepEqual(getPixel(dst, 3, 0), [1, 1, 1, 1]);
  assert.deepEqual(getPixel(dst, 3, 1), [3, 3, 3, 3]);
  // nothing wrapped into the next row
  assert.deepEqual(getPixel(dst, 0, 1), [0, 0, 0, 255]);

  // partly off the bottom edge: only src row 0 lands in the 4-tall dst
  pasteInto(dst, src, 0, 3);
  assert.deepEqual(getPixel(dst, 0, 3), [1, 1, 1, 1]);
  assert.deepEqual(getPixel(dst, 1, 3), [2, 2, 2, 2]);
  // the earlier paste is untouched and nothing was written below
  assert.deepEqual(getPixel(dst, 3, 0), [1, 1, 1, 1]);
  assert.equal(dst.width, 4);
  assert.equal(dst.height, 4);
});

test('pasteInto at a negative x or y writes only the visible part', () => {
  const src = createBuffer(2, 2);
  setPixel(src, 0, 0, 1, 1, 1, 1);
  setPixel(src, 1, 0, 2, 2, 2, 2);
  setPixel(src, 0, 1, 3, 3, 3, 3);
  setPixel(src, 1, 1, 4, 4, 4, 4);

  // negative x: src column 0 falls off the left, column 1 lands at x = 0
  const dstX = createBuffer(4, 4);
  clear(dstX, 0, 0, 0, 255);
  pasteInto(dstX, src, -1, 0);
  assert.deepEqual(getPixel(dstX, 0, 0), [2, 2, 2, 2]);
  assert.deepEqual(getPixel(dstX, 0, 1), [4, 4, 4, 4]);
  assert.deepEqual(getPixel(dstX, 1, 0), [0, 0, 0, 255]);

  // negative y: src row 0 falls off the top, row 1 lands at y = 0
  const dstY = createBuffer(4, 4);
  clear(dstY, 0, 0, 0, 255);
  pasteInto(dstY, src, 0, -1);
  assert.deepEqual(getPixel(dstY, 0, 0), [3, 3, 3, 3]);
  assert.deepEqual(getPixel(dstY, 1, 0), [4, 4, 4, 4]);
  assert.deepEqual(getPixel(dstY, 0, 1), [0, 0, 0, 255]);
});

test('importing the module writes no file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lh-cs-'));
  const res = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `import ${JSON.stringify(toolPath)};`],
    { cwd: dir, encoding: 'utf8' },
  );
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(readdirSync(dir), [], 'importing the module wrote a file');
});
