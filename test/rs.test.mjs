import { rsEncode, rsDecode } from '../src/rs.js';
const rnd = n => Math.floor(Math.random() * n);
let fixed = 0, refused = 0, wrong = 0, missed = 0;
for (let t = 0; t < 4000; t++) {
  const data = Uint8Array.from({ length: 75 }, () => rnd(256)), code = rsEncode(data, 43);
  const errors = rnd(40), pos = new Set();
  while (pos.size < errors) pos.add(rnd(code.length));
  for (const p of pos) code[p] ^= 1 + rnd(255);
  const out = rsDecode(code, 43);
  if (!out) { if (errors <= 21) missed++; else refused++; }
  else if (out.every((v, i) => v === data[i])) fixed++; else wrong++;
}
console.log({ fixed, refusedOverLimit: refused, failedWithinLimit: missed, wrongData: wrong });
