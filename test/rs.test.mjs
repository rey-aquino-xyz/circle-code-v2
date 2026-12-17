import assert from 'node:assert';
import { rsEncode, rsDecode } from '../src/rs.js';
const rnd = n => Math.floor(Math.random() * n);

// Random damage within and beyond the limit 2 * errors + erasures <= nsym.
function trial(k, nsym, withErasures) {
  const data = Uint8Array.from({ length: k }, () => rnd(256)), code = rsEncode(data, nsym);
  const n = code.length, erasures = withErasures ? rnd(nsym + 4) : 0, errors = rnd((nsym - Math.min(erasures, nsym)) / 2 + 6);
  const order = [...Array(n).keys()].sort(() => Math.random() - 0.5);
  const erased = order.slice(0, erasures), wrong = order.slice(erasures, erasures + errors);
  for (const p of erased) if (Math.random() < 0.7) code[p] ^= 1 + rnd(255);   // an erased byte may still be right
  for (const p of wrong) code[p] ^= 1 + rnd(255);
  const out = rsDecode(code, nsym, erased), within = 2 * errors + erasures <= nsym;
  if (!out) return within ? 'missed' : 'refused';
  if (out.every((v, i) => v === data[i])) return 'fixed';
  return nsym - erasures >= 16 ? 'wrong' : 'wrongFewChecks';  // the reader always keeps 16 parity bytes unerased
}

for (const [k, nsym] of [[75, 43], [102, 16], [40, 78], [148, 84]]) {
  for (const withErasures of [false, true]) {
    const tally = { fixed: 0, refused: 0, missed: 0, wrong: 0, wrongFewChecks: 0 };
    for (let t = 0; t < 1500; t++) tally[trial(k, nsym, withErasures)]++;
    console.log(`RS(${k + nsym},${k}) ${withErasures ? 'errors + erasures' : 'errors only'}:`, tally);
    assert.equal(tally.missed, 0, 'damage within the limit must always be repaired');
    assert.equal(tally.wrong, 0, 'with 16 parity bytes left unerased, damage must never pass as data');
  }
}
