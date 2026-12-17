import fs from 'node:fs';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { encodeSvg } from '../src/encode.js';
import { buildPayload, newStudentKeys } from '../src/payload.js';
fs.mkdirSync('test/out/src', { recursive: true });
const list = [];
for (let i = 0; i < 500; i++) {
  const keys = await newStudentKeys(), studentNo = 202600001 + i;
  const bytes = await buildPayload({ studentNo, eventId: 7, time: 1800000000 }, keys.privateKey);
  list.push({ studentNo, payload: Buffer.from(bytes).toString('base64'), key: await crypto.subtle.exportKey('jwk', keys.publicKey) });
  await sharp(Buffer.from(encodeSvg(bytes, 1000))).grayscale().png().toFile(`test/out/src/circle_${i}.png`);
  await QRCode.toFile(`test/out/src/qr_${i}.png`, [{ data: Buffer.from(bytes), mode: 'byte' }], { errorCorrectionLevel: 'M', margin: 4, width: 1000 });
}
fs.writeFileSync('test/out/list.json', JSON.stringify(list));
console.log('made', list.length, 'signed codes of each type');
