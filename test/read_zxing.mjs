import fs from 'node:fs';
import sharp from 'sharp';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';
import { decode } from '../src/decode.js';
const wasm = fs.readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm');
await prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) }, fireImmediately: true });
const list = JSON.parse(fs.readFileSync('test/out/list.json'));
const load = async f => sharp(f).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
const dirs = fs.readdirSync('test/out').filter(d => /^c\d+$/.test(d)).sort((a, b) => a.slice(1) - b.slice(1));
const rows = [['clean upright (all 500)', 'src', 500], ...dirs.map(d => {
  const [n, name] = fs.readFileSync(`test/out/${d}/name`, 'utf8').split('\t'); return [name, d, +n];
})];
for (const [name, dir, count] of rows) {
  let ok = 0, wrong = 0;
  for (let i = 0; i < count; i++) {
    const { data, info } = await load(`test/out/${dir}/qr_${i}.png`);
    const rgba = new Uint8ClampedArray(info.width * info.height * 4).fill(255);
    for (let p = 0; p < data.length; p++) rgba[4 * p] = rgba[4 * p + 1] = rgba[4 * p + 2] = data[p];
    const [r] = await readBarcodes({ data: rgba, width: info.width, height: info.height }, { formats: ['QRCode'], tryHarder: true });
    if (!r?.isValid) continue;
    if (Buffer.from(r.bytes).toString('base64') === list[i].payload) ok++; else wrong++;
  }
  console.log(`${name} | QR (ZXing) ${ok}/${count} | wrong ${wrong}`);
}
// The Circle reader must return nothing for pictures that are not Circle codes.
let false_reads = 0;
for (let i = 0; i < 300; i++) {
  const { data, info } = await load(`test/out/${i % 2 ? 'c0' : 'src'}/qr_${i}.png`);
  if (decode(data, info.width, info.height)) false_reads++;
}
for (let i = 0; i < 50; i++) {
  const noise = crypto.getRandomValues(new Uint8Array(640 * 90)); const img = new Uint8Array(640 * 360);
  for (let p = 0; p < img.length; p++) img[p] = noise[(p >> 2) % noise.length] ^ (p * 7);
  if (decode(img, 640, 360)) false_reads++;
}
console.log('false reads on 350 non-Circle pictures:', false_reads);
