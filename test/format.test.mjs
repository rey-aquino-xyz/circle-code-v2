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
// Colour codes: every level, read from RGBA, with the default and a custom palette.
async function colourPhoto(svg, angle = 0) {
  const { data, info } = await sharp(await sharp(Buffer.from(svg)).resize(480, 480).png().toBuffer())
    .rotate(angle, { background: '#888' }).flatten({ background: '#888' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
}
const sizes = {};
for (const level of Object.keys(LEVELS)) {
  sizes[level] = capacity(level, 'color');
  assert.ok(sizes[level] >= 2 * capacity(level) - 2, `colour level ${level} should hold about twice as much`);
  const message = random(sizes[level]);
  for (const angle of [0, 37]) {
    const found = read(await colourPhoto(toSvg(message, { level, mode: 'color', shape: angle ? 'rounded' : 'arc' }), angle));
    assert.ok(found, `colour level ${level} at ${angle} degrees was not read`);
    assert.equal(found.mode, 'color');
    assert.equal(found.level, level);
    assert.ok(same(found.bytes, message), `colour level ${level} came back different`);
  }
}
console.log('colour levels:', Object.entries(sizes).map(([l, n]) => `${l} holds ${n} bytes`).join('; '));
const custom = ['#fffdf5', '#f28c00', '#00a3a3', '#1b1035'];
const tinted = read(await colourPhoto(toSvg('custom palette', { mode: 'color', palette: custom, accent: '#1b1035' }), 120));
assert.equal(new TextDecoder().decode(tinted.bytes), 'custom palette');
assert.equal(read(await colourPhoto(toSvg('black and white'))).mode, 'mono');

// A colour code in a greyscale picture is not read at all, rather than read wrong.
const grey = await photo(toSvg(random(100), { mode: 'color', level: 'M' }));
assert.equal(read(...grey), null);

// Colour mistakes are refused with clear errors.
assert.throws(() => toSvg('x', { mode: 'color', palette: ['#fff', '#eee', '#00f', '#000'] }), /too alike/);
assert.throws(() => toSvg('x', { mode: 'color', color: '#000' }), /take palette/);
assert.throws(() => toSvg('x', { mode: 'colour' }), /mode must be mono or color/);
assert.throws(() => toSvg(random(capacity('H', 'color') + 1), { mode: 'color', level: 'H' }), /colour level H holds at most 76/);
console.log('format checks passed: every level, rotation, text, version 1 codes, colour codes and bad input');
