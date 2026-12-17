// Reed-Solomon over GF(256). Corrects e wrong bytes and f erased bytes when 2e + f <= nsym.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a, b) => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);

// Polynomials below are lowest degree first.
function polyMul(p, q) {
  const out = new Array(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) out[i + j] ^= mul(p[i] || 0, q[j] || 0);
  return out;
}
const evalPoly = (p, x) => p.reduceRight((v, c) => mul(v, x) ^ (c || 0), 0);

export function rsEncode(data, nsym) {
  let gen = [1];                                   // highest degree first
  for (let i = 0; i < nsym; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const out = new Uint8Array(data.length + nsym);
  out.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = out[i];
    if (coef) for (let j = 1; j < gen.length; j++) out[i + j] ^= mul(gen[j], coef);
  }
  out.set(data);
  return out;
}

function syndromes(msg, nsym) {
  const s = new Uint8Array(nsym);
  for (let i = 0; i < nsym; i++) {
    let v = 0;
    for (const c of msg) v = mul(v, EXP[i]) ^ c;
    s[i] = v;
  }
  return s;
}

// Berlekamp-Massey: shortest recurrence that produces seq. Returns [locator, its degree].
function berlekampMassey(seq) {
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let i = 0; i < seq.length; i++) {
    let d = seq[i];
    for (let j = 1; j <= L; j++) d ^= mul(C[j] || 0, seq[i - j]);
    if (d === 0) { m++; continue; }
    const T = C.slice(), f = div(d, b);
    for (let j = 0; j < B.length; j++) C[j + m] = (C[j + m] || 0) ^ mul(f, B[j] || 0);
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  return [C, L];
}

// received: data followed by nsym parity bytes. erasures: positions known to be unreliable.
// Returns the corrected data bytes, or null when there is too much damage.
export function rsDecode(received, nsym, erasures = []) {
  const msg = Uint8Array.from(received), n = msg.length;
  const S = syndromes(msg, nsym);
  if (S.every(v => v === 0)) return msg.slice(0, n - nsym);

  const erased = [...new Set(erasures)].filter(p => p >= 0 && p < n);
  if (erased.length > nsym) return null;
  const power = p => (n - 1 - p) % 255;              // position p holds the coefficient of x^power
  let gamma = [1];                                    // erasure locator
  for (const p of erased) gamma = polyMul(gamma, [1, EXP[power(p)]]);

  // Forney syndromes hide the erasures, so Berlekamp-Massey only has to find the errors.
  const forney = polyMul(Array.from(S), gamma).slice(0, nsym).slice(erased.length);
  const [sigma, L] = berlekampMassey(forney);
  if (2 * L > nsym - erased.length) return null;
  const lambda = polyMul(sigma, gamma);               // errors and erasures together

  const positions = [];
  for (let p = 0; p < n; p++) if (evalPoly(lambda, EXP[255 - power(p)]) === 0) positions.push(p);
  if (positions.length !== L + erased.length) return null;

  // Forney
  const omega = polyMul(Array.from(S), lambda).slice(0, nsym);
  const deriv = lambda.slice(1).map((c, i) => (i % 2 === 0 ? c || 0 : 0));
  for (const p of positions) {
    const X = EXP[power(p)], xInv = EXP[255 - power(p)];
    const den = evalPoly(deriv, xInv);
    if (!den) return null;
    msg[p] ^= mul(X, div(evalPoly(omega, xInv), den));
  }
  return syndromes(msg, nsym).every(v => v === 0) ? msg.slice(0, n - nsym) : null;
}
