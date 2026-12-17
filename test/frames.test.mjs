// Animated codes: a long message split into frames, read back in any order, mixed with another message.
import assert from 'node:assert';
import sharp from 'sharp';
import { toFrames, toAnimatedSvg, read, FrameCollector, frameCount, frameCapacity, maxAnimated, crc32 } from '../src/index.js';
import { packFrames } from '../src/frames.js';

async function photo(svg, angle) {
  const { data, info } = await sharp(await sharp(Buffer.from(svg)).resize(420, 420).png().toBuffer())
    .rotate(angle, { background: '#888' }).flatten({ background: '#888' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
}
const random = n => crypto.getRandomValues(new Uint8Array(n));
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const shuffle = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

// CRC-32 matches the standard check value.
assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

for (const [level, mode, length] of [['M', 'mono', 1000], ['L', 'color', 1500], ['H', 'mono', 30]]) {
  const message = random(length);
  const frames = toFrames(message, { level, mode });
  assert.equal(frames.length, frameCount(length, level, mode));
  const reads = [];
  for (const [i, svg] of frames.entries()) {
    const found = read(await photo(svg, 17 * i));
    assert.ok(found, `frame ${i} of ${level} ${mode} was not read`);
    assert.equal(found.kind, 'frame');
    reads.push(found);
  }
  // Collect in a random order, with most frames twice and a frame of another message mixed in.
  const collector = new FrameCollector();
  let result;
  const other = read(await photo(toFrames(random(300), { level, mode })[0], 0));
  for (const found of shuffle([...reads, ...reads.slice(0, -1), other])) {
    const r = collector.add(found);
    if (r?.message && r.id === reads[0].id) result = r;
  }
  assert.ok(result, `${level} ${mode}: the message was not put back together`);
  assert.ok(same(result.message, message), `${level} ${mode}: the message came back different`);
  console.log(`${mode} ${level}: ${length} bytes in ${frames.length} frames of ${frameCapacity(level, mode)} bytes, read back in a shuffled order`);
}

// Frames that do not belong together are refused instead of returning a wrong message.
const a = packFrames(random(400), 'M', 'mono', 7), b = packFrames(random(400), 'M', 'mono', 7);
const fake = (data, index) => ({ kind: 'frame', mode: 'mono', level: 'M', id: 7, index, count: data[4], bytes: data.slice(5) });
const mixed = new FrameCollector();
let last;
for (const [i, data] of a.entries()) last = mixed.add(fake(i === 0 ? b[0] : data, i));
assert.equal(last.message, null);
assert.match(last.error, /did not fit together/);
assert.equal(mixed.pending.length, 0, 'a failed message is dropped, so it can be collected again');

// Not a frame: ignored.
assert.equal(new FrameCollector().add({ kind: 'message', bytes: new Uint8Array(3) }), null);

// Limits.
assert.throws(() => packFrames(random(maxAnimated('H') + 1), 'H'), /hold at most/);
assert.throws(() => packFrames('x', 'M', 'mono', 70000), /id must be/);

// The animated SVG holds every frame, each shown for 1/fps seconds.
const animated = toAnimatedSvg(random(600), { fps: 4 });
const count = frameCount(600, 'M');
assert.equal((animated.match(/<animate /g) ?? []).length, count);
assert.ok(animated.includes(`dur="${count / 4}s"`));
assert.ok(!toAnimatedSvg('short').includes('<animate'), 'a message that fits one code is not animated');
console.log('frame checks passed: shuffled, repeated and mixed frames, bad frames, limits and the animated SVG');
