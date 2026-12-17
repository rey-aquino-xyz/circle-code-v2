import fs from 'node:fs';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { decode } from '../src/decode.js';
import { verifyPayload } from '../src/payload.js';
const list = JSON.parse(fs.readFileSync('test/out/list.json'));
const keys = new Map();
for (const s of list) keys.set(s.studentNo, await crypto.subtle.importKey('jwk', s.key, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));

const readers = {
  circle: (px, w, h) => decode(px, w, h),
  qr: (px, w, h) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = px[i]; rgba[4 * i + 3] = 255; }
    const res = jsQR(rgba, w, h);
    return res ? Uint8Array.from(res.binaryData) : null;
  },
};
async function run(file, kind) {
  const { data, info } = await sharp(file).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const t = performance.now(), out = readers[kind](data, info.width, info.height);
  return { out, ms: performance.now() - t };
}
const dirs = fs.readdirSync('test/out').filter(d => /^c\d+$/.test(d)).sort((a, b) => a.slice(1) - b.slice(1));
const rows = [['clean upright (all 500)', 'src', 500], ...dirs.map(d => {
  const [n, name] = fs.readFileSync(`test/out/${d}/name`, 'utf8').split('\t'); return [name, d, +n];
})];
console.log('condition | Circle read | QR read | Circle median ms | QR median ms | wrong results (Circle/QR)');
for (const [name, dir, count] of rows) {
  const res = {};
  for (const kind of ['circle', 'qr']) {
    let ok = 0, wrong = 0; const times = [];
    for (let i = 0; i < count; i++) {
      const { out, ms } = await run(`test/out/${dir}/${kind}_${i}.png`, kind);
      times.push(ms);
      if (!out) continue;
      const same = Buffer.from(out).toString('base64') === list[i].payload;
      if (!same) { wrong++; continue; }
      const v = await verifyPayload(out, keys, 7, 1800000000);
      if (v.ok && v.studentNo === list[i].studentNo) ok++; else wrong++;
    }
    times.sort((a, b) => a - b);
    res[kind] = { ok, wrong, ms: Math.round(times[count >> 1]) };
  }
  console.log(`${name} | ${res.circle.ok}/${count} | ${res.qr.ok}/${count} | ${res.circle.ms} | ${res.qr.ms} | ${res.circle.wrong}/${res.qr.wrong}`);
}
