// Compares styles through the camera simulation. Run with: npm run bench:styles (takes a few minutes).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { toSvg, read } from '../src/index.js';

const DIR = 'test/out/styles', COUNT = 100;
const STYLES = {
  arc: {},
  segment: { shape: 'segment' },
  dot: { shape: 'dot' },
  rounded: { shape: 'rounded' },
  inverted: { color: '#ffffff', background: '#102a5c', shape: 'dot' },
};
const CONDITIONS = '0,1,4,6,10';           // everyday, tilted 45, small 220 px, blurry sigma 3.5, low contrast

fs.mkdirSync(`${DIR}/src`, { recursive: true });
const messages = [];
for (let i = 0; i < COUNT; i++) {
  messages.push(`https://example.com/t/${crypto.randomUUID()}`);    // 59 bytes, level M
  for (const [name, style] of Object.entries(STYLES))
    await sharp(Buffer.from(toSvg(messages[i], { level: 'M', size: 1000, ...style }))).grayscale().png().toFile(`${DIR}/src/${name}_${i}.png`);
}
execFileSync('python3',
  ['test/degrade.py', '--dir', DIR, '--kinds', Object.keys(STYLES).join(','), '--only', CONDITIONS, '--count', String(COUNT)],
  { stdio: 'inherit' });

const dirs = fs.readdirSync(DIR).filter(d => /^c\d+$/.test(d)).sort((a, b) => a.slice(1) - b.slice(1));
console.log(`condition | ${Object.keys(STYLES).join(' | ')}`);
for (const d of dirs) {
  const [count, name] = fs.readFileSync(`${DIR}/${d}/name`, 'utf8').split('\t');
  const cells = [];
  for (const style of Object.keys(STYLES)) {
    let ok = 0;
    for (let i = 0; i < +count; i++) {
      const { data, info } = await sharp(`${DIR}/${d}/${style}_${i}.png`).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
      const found = read(data, info.width, info.height);
      if (found && new TextDecoder().decode(found.bytes) === messages[i]) ok++;
    }
    cells.push(`${ok}/${count}`);
  }
  console.log(`${name} | ${cells.join(' | ')}`);
}
