// Every style reads back after rotating, blurring and losing contrast, and bad styles are refused.
import assert from 'node:assert';
import sharp from 'sharp';
import { toSvg, read, checkStyle } from '../src/index.js';

const svgUri = svg => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const LOGOS = {
  disc: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#111"/></svg>'),
  bullseye: svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#000"/><circle cx="5" cy="5" r="3.5" fill="#fff"/><circle cx="5" cy="5" r="2" fill="#000"/></svg>'),
};
const STYLES = {
  'arc (default)': {},
  segment: { shape: 'segment' },
  dot: { shape: 'dot' },
  rounded: { shape: 'rounded' },
  'navy on cream': { color: '#1a3c8f', background: '#fdf6e3', shape: 'rounded' },
  'red on white': { color: '#c62828', shape: 'dot' },
  'red targets': { accent: '#c62828' },
  'white on black': { color: '#ffffff', background: '#000000' },
  'white on navy, dots': { color: '#ffffff', background: '#102a5c', shape: 'dot' },
  'dark logo': { logo: LOGOS.disc, logoSize: 1 },
  'bullseye logo': { logo: LOGOS.bullseye, shape: 'rounded' },
};
// Camera-like damage done with sharp: size, rotation, blur, contrast.
const DAMAGE = {
  clean: img => img,
  'rotated 23 degrees': img => img.rotate(23, { background: '#777' }),
  'blurred': img => img.blur(1.6),
  'half contrast': img => img.linear(0.5, 64),
  'small (200 px)': img => img.resize(200, 200),
};

async function photo(svg, damage) {
  const base = await sharp(Buffer.from(svg)).resize(420, 420).png().toBuffer();
  const { data, info } = await damage(sharp(base)).flatten({ background: '#777' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };       // RGBA, like a canvas ImageData
}

const message = 'Circle Code style test';
let failures = 0;
for (const [name, style] of Object.entries(STYLES)) {
  const svg = toSvg(message, { level: 'M', ...style });
  const results = [];
  for (const [label, damage] of Object.entries(DAMAGE)) {
    const found = read(await photo(svg, damage));
    const ok = found && new TextDecoder().decode(found.bytes) === message;
    if (!ok) failures++;
    results.push(ok ? 'ok' : `FAILED ${label}`);
  }
  console.log(name.padEnd(22), results.every(r => r === 'ok') ? 'all ok' : results.filter(r => r !== 'ok').join(', '));
}
assert.equal(failures, 0, 'every style must read under every kind of damage');

// Styles the reader cannot cope with are refused before drawing.
assert.match(checkStyle({ color: '#999999' }).join(), /too close in brightness/);
assert.match(checkStyle({ color: '#000', accent: '#fff', background: '#777' }).join(), /both be darker, or both lighter/);
assert.match(checkStyle({ color: 'red' }).join(), /hex colour/);
assert.match(checkStyle({ shape: 'star' }).join(), /shape must be/);
assert.throws(() => toSvg('x', { color: '#aaaaaa' }), /too close in brightness/);
assert.deepEqual(checkStyle({ color: '#fff', background: '#000' }), []);
console.log('style checks passed: every shape, colour scheme and logo reads; weak styles are refused');
