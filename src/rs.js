// Reed-Solomon over GF(256). Corrects up to floor(nsym/2) wrong bytes.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a, b) => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);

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

// Returns the corrected data bytes, or null when there is too much damage.
export function rsDecode(received, nsym) {
  const msg = Uint8Array.from(received), n = msg.length;
  const S = syndromes(msg, nsym);
  if (S.every(v => v === 0)) return msg.slice(0, n - nsym);

  // Berlekamp-Massey (polynomials lowest degree first)
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let i = 0; i < nsym; i++) {
    let d = S[i];
    for (let j = 1; j <= L; j++) d ^= mul(C[j] || 0, S[i - j]);
    if (d === 0) { m++; continue; }
    const T = C.slice(), f = div(d, b);
    for (let j = 0; j < B.length; j++) C[j + m] = (C[j + m] || 0) ^ mul(f, B[j]);
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (2 * L > nsym) return null;

  const evalPoly = (p, x) => p.reduceRight((v, c) => mul(v, x) ^ (c || 0), 0);
  const positions = [];
  for (let p = 0; p < n; p++) {
    const xInv = EXP[(255 - (n - 1 - p)) % 255];
    if (evalPoly(C, xInv) === 0) positions.push(p);
  }
  if (positions.length !== L) return null;

  // Forney
  const omega = new Array(nsym).fill(0);
  for (let i = 0; i < nsym; i++)
    for (let j = 0; j <= i && j < C.length; j++) omega[i] ^= mul(C[j] || 0, S[i - j]);
  const deriv = C.slice(1).map((c, i) => (i % 2 === 0 ? c || 0 : 0));
  for (const p of positions) {
    const X = EXP[(n - 1 - p) % 255], xInv = EXP[(255 - (n - 1 - p)) % 255];
    const den = evalPoly(deriv, xInv);
    if (!den) return null;
    msg[p] ^= mul(X, div(evalPoly(omega, xInv), den));
  }
  return syndromes(msg, nsym).every(v => v === 0) ? msg.slice(0, n - nsym) : null;
}
