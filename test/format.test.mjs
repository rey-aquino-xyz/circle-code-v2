// Every level and kind survives drawing to SVG, rendering, rotating and reading back.
import assert from 'node:assert';
import sharp from 'sharp';
import { toSvg, encodeSvg, read, decode, capacity, LEVELS } from '../src/index.js';
import { encodeCells } from '../src/encode.js';
import { packMessage } from '../src/data.js';

async function photo(svg, angle = 0) {
  const { data, info } = await sharp(await sharp(Buffer.from(svg)).resize(480, 480).png().toBuffer())
    .rotate(angle, { background: '#888' }).flatten({ background: '#888' }).extractChannel(0).raw()
    .toBuffer({ resolveWithObject: true });
  return [data, info.width, info.height];
}
const random = n => crypto.getRandomValues(new Uint8Array(n));
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

for (const level of Object.keys(LEVELS)) {
  const message = random(capacity(level));
  for (const angle of [0, 37]) {
    const found = read(...await photo(toSvg(message, { level }), angle));
    assert.ok(found, `level ${level} at ${angle} degrees was not read`);
    assert.equal(found.level, level);
    assert.equal(found.kind, 'message');
    assert.ok(same(found.bytes, message), `level ${level} came back different`);
  }
}
console.log('levels:', Object.values(LEVELS).map(l => `${l.name} holds ${capacity(l.name)} bytes, repairs ${Math.floor(l.nsym / 2)}`).join('; '));

const text = read(...await photo(toSvg('hello, circle', { level: 'Q' }), 200));
assert.equal(new TextDecoder().decode(text.bytes), 'hello, circle');

// Version 1 codes still read, through both the old and the new interface.
const v1 = random(75); v1[0] = 1;
const old = await photo(encodeSvg(v1), 90);
assert.ok(same(decode(...old), v1));
const found = read(...old);
assert.equal(found.kind, 'raw');
assert.equal(found.level, 'M');
assert.ok(same(found.bytes, v1.slice(1)));

// A message longer than the level holds is refused with a clear error.
assert.throws(() => toSvg(random(capacity('H') + 1), { level: 'H' }), /holds at most 38/);
assert.throws(() => toSvg('x', { level: 'Z' }), /level must be/);

// Unknown kinds are never returned, even when the error check passes.
const unknown = packMessage('x', 'M'); unknown[0] = 9;
const svg = (await import('../src/encode.js')).renderSvg(encodeCells(unknown, 'M'));
assert.equal(read(...await photo(svg)), null);
console.log('format checks passed: every level, rotation, text, version 1 codes and bad input');
