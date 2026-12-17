// Colour codes against black and white ones through the colour camera simulation.
// Run with: npm run bench:color (takes a few minutes). Options: --count N, --only 0,4,6,
// --reuse (read the pictures of the last run again, for example after changing the reader).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { toSvg, read, capacity } from '../src/index.js';

const { values: args } = parseArgs({ options: {
  count: { type: 'string', default: '100' }, only: { type: 'string', default: '' }, reuse: { type: 'boolean', default: false },
} });
const DIR = 'test/out/color', COUNT = +args.count;
const KINDS = {                                   // name: [level, mode], each filled to the brim
  mono: ['M', 'mono'],
  color: ['M', 'color'],
  colorH: ['H', 'color'],
};

let messages = {};
if (args.reuse) {
  for (const [kind, list] of Object.entries(JSON.parse(fs.readFileSync(`${DIR}/messages.json`, 'utf8'))))
    messages[kind] = list.map(hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16)));
} else {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(`${DIR}/src`, { recursive: true });
  for (const [kind, [level, mode]] of Object.entries(KINDS)) {
    messages[kind] = [];
    for (let i = 0; i < COUNT; i++) {
      const message = crypto.getRandomValues(new Uint8Array(capacity(level, mode)));
      messages[kind].push(message);
      await sharp(Buffer.from(toSvg(message, { level, mode, size: 1000 }))).png().toFile(`${DIR}/src/${kind}_${i}.png`);
    }
  }
  const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  fs.writeFileSync(`${DIR}/messages.json`, JSON.stringify(Object.fromEntries(Object.entries(messages).map(([k, l]) => [k, l.map(hex)]))));
  execFileSync('python3', ['test/degrade.py', '--color', '--dir', DIR, '--kinds', Object.keys(KINDS).join(','),
    '--count', String(COUNT), ...(args.only ? ['--only', args.only] : [])], { stdio: 'inherit' });
}

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const dirs = fs.readdirSync(DIR).filter(d => /^c\d+$/.test(d)).sort((a, b) => a.slice(1) - b.slice(1));
console.log(`condition | ${Object.entries(KINDS).map(([k, [l, m]]) => `${k} (${capacity(l, m)} B)`).join(' | ')} | wrong`);
for (const d of dirs) {
  const [count, name] = fs.readFileSync(`${DIR}/${d}/name`, 'utf8').split('\t');
  const cells = [];
  let wrong = 0;
  for (const kind of Object.keys(KINDS)) {
    let ok = 0;
    for (let i = 0; i < +count; i++) {
      const { data, info } = await sharp(`${DIR}/${d}/${kind}_${i}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const found = read({ data: new Uint8ClampedArray(data), width: info.width, height: info.height });
      if (!found) continue;
      if (same(found.bytes, messages[kind][i])) ok++; else wrong++;
    }
    cells.push(`${ok}/${count}`);
  }
  console.log(`${name} | ${cells.join(' | ')} | ${wrong}`);
}
