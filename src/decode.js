import { rsDecode } from './rs.js';
import { CELLS, TARGET_OFFSET, LEVELS, LEVEL_ORDER, REFERENCE, COLOR_CELLS, COLOR_LEVELS } from './layout.js';
import { parseData } from './data.js';

// Parity bytes that are never erased, so the error check can still catch a bad read.
const KEEP_CHECKED = 16;
// Window size (fraction of the short side) and darkness ratio for each attempt.
const PASSES = [[16, 0.85], [8, 0.8], [30, 0.9]];
// Light-on-dark codes start with the large window, which copes best with blur, and stop early
// when it finds fewer than two targets, so a frame with no code costs about a quarter more.
const INVERTED_PASSES = [PASSES[1], PASSES[2], PASSES[0]];
// Each cell is sampled at its centre and at four nearby points; the majority wins.
const SAMPLES = [[0, 0], [5, 0], [-5, 0], [0, 0.22], [0, -0.22]];

function integral(gray, w, h) {
  const W = w + 1, sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  return sum;
}

// Average brightness of the square of radius half around (x, y).
function localMean({ sum, w, h, half }, x, y) {
  const W = w + 1, x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
  const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1);
  return (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
}

// Black = clearly darker than the neighbourhood, so uneven lighting is tolerated.
function binarize(img) {
  const { gray, w, h, ratio } = img, out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) out[y * w + x] = gray[y * w + x] < localMean(img, x, y) * ratio ? 1 : 0;
  return out;
}

function components(bin, w, h) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), list = [];
  for (let start = 0; start < w * h; start++) {
    if (!bin[start] || seen[start]) continue;
    let top = 0, n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const p = stack[--top], x = p % w, y = (p / w) | 0;
      n++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const push = q => { if (bin[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; } };
      if (x > 0) push(p - 1); if (x < w - 1) push(p + 1);
      if (y > 0) push(p - w); if (y < h - 1) push(p + w);
    }
    if (n >= 8) {
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      list.push({ n, x: sx / n, y: sy / n, bw, bh, bx: (x0 + x1) / 2, by: (y0 + y1) / 2, fill: n / (bw * bh) });
    }
  }
  return list;
}

// A target is a solid dot inside a ring that shares its centre.
function findTargets(comps) {
  const rings = comps.filter(c => c.fill > 0.15 && c.fill < 0.62 && c.n >= 24);
  const found = [];
  for (const d of comps) {
    if (d.fill < 0.45 || d.bw / d.bh > 2.2 || d.bh / d.bw > 2.2) continue;
    for (const r of rings) {
      const rw = r.bw / d.bw, rh = r.bh / d.bh, ra = r.n / d.n;
      if (rw < 1.7 || rw > 3.5 || rh < 1.7 || rh > 3.5 || ra < 1.6 || ra > 5.5) continue;
      if (Math.hypot(r.bx - d.bx, r.by - d.by) > 0.25 * Math.min(d.bw, d.bh) + 1) continue;
      found.push({ x: (d.x + r.x) / 2, y: (d.y + r.y) / 2, size: d.n });
      break;
    }
  }
  return found.sort((a, b) => b.size - a.size);
}

// Perspective transform that maps the four canonical target centres onto the image.
function homography(src, dst) {
  const A = [];
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-9) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => row[8] / row[i]);
}

const T = TARGET_OFFSET / 1000;
const CANON = [[T, T], [-T, T], [-T, -T], [T, -T]];       // clockwise on screen

// Reads every cell through the perspective map H. bit 1 = dark.
// trust says how clearly each cell was dark or light: 0 when part of it is outside the picture.
function sampleCells(img, H) {
  const { gray, w, h, ratio } = img, bits = new Uint8Array(CELLS.length), trust = new Float32Array(CELLS.length);
  for (let i = 0; i < CELLS.length; i++) {
    const { r, a0, a1 } = CELLS[i], mid = (a0 + a1) / 2, span = a1 - a0;
    let votes = 0, soft = 0, seen = true;
    for (const [dr, da] of SAMPLES) {
      const rr = (r + dr) / 1000, a = mid + da * span, x = rr * Math.cos(a), y = rr * Math.sin(a);
      const z = H[6] * x + H[7] * y + 1;
      const u = Math.round((H[0] * x + H[1] * y + H[2]) / z), v = Math.round((H[3] * x + H[4] * y + H[5]) / z);
      if (u < 0 || v < 0 || u >= w || v >= h) { seen = false; continue; }
      const mean = localMean(img, u, v), diff = mean * ratio - gray[v * w + u];
      if (diff > 0) votes++;
      soft += Math.max(-1, Math.min(1, diff / (0.25 * mean + 4)));
    }
    bits[i] = votes >= 3 ? 1 : 0;
    trust[i] = seen ? Math.abs(soft) : 0;
  }
  return { bits, trust };
}

// Colour codes. Each cell's colour is the average over its sample points. The reference cells
// give a first guess of how each palette colour looks; a few rounds of k-means over all cells
// then settle it. Returns null when the reference cells do not look like four distinct colours,
// which is what a black and white code (or the wrong turn) looks like.
const COLOR_ROUNDS = 3;
function sampleColors(img, H) {
  const { rgba, w, h } = img, n = CELLS.length, rgb = new Float32Array(n * 3), seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const { r, a0, a1 } = CELLS[i], mid = (a0 + a1) / 2, span = a1 - a0;
    let count = 0;
    for (const [dr, da] of SAMPLES) {
      const rr = (r + dr) / 1000, a = mid + da * span, x = rr * Math.cos(a), y = rr * Math.sin(a);
      const z = H[6] * x + H[7] * y + 1;
      const u = Math.round((H[0] * x + H[1] * y + H[2]) / z), v = Math.round((H[3] * x + H[4] * y + H[5]) / z);
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const p = 4 * (v * w + u);
      rgb[3 * i] += rgba[p]; rgb[3 * i + 1] += rgba[p + 1]; rgb[3 * i + 2] += rgba[p + 2]; count++;
    }
    if (count === SAMPLES.length) seen[i] = 1;
    if (count) for (let c = 0; c < 3; c++) rgb[3 * i + c] /= count;
  }
  const dist = (i, m, k) => Math.hypot(rgb[3 * i] - m[3 * k], rgb[3 * i + 1] - m[3 * k + 1], rgb[3 * i + 2] - m[3 * k + 2]);

  // First guess: per colour and channel, the middle two of its four reference cells.
  const means = new Float32Array(12);
  for (let k = 0; k < 4; k++) {
    const refs = REFERENCE.filter(ref => ref.value === k).map(ref => ref.cell);
    if (refs.some(i => !seen[i])) return null;
    for (let c = 0; c < 3; c++) {
      const v = refs.map(i => rgb[3 * i + c]).sort((a, b) => a - b);
      means[3 * k + c] = (v[1] + v[2]) / 2;
    }
  }
  // The median, not the mean, so one reference cell lost under glare or a finger does not sink the code.
  const spread = REFERENCE.map(({ cell, value }) => dist(cell, means, value)).sort((a, b) => a - b)[REFERENCE.length / 2];
  let closest = Infinity;
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++)
    closest = Math.min(closest, Math.hypot(...[0, 1, 2].map(c => means[3 * a + c] - means[3 * b + c])));
  if (closest < 24 || closest < 3 * spread) return null;

  const value = new Uint8Array(n);
  for (let round = 0; round <= COLOR_ROUNDS; round++) {
    const sum = new Float64Array(12), count = new Uint32Array(4);
    for (let i = 0; i < n; i++) {
      if (!seen[i]) continue;
      let best = 0;
      for (let k = 1; k < 4; k++) if (dist(i, means, k) < dist(i, means, best)) best = k;
      value[i] = best; count[best]++;
      for (let c = 0; c < 3; c++) sum[3 * best + c] += rgb[3 * i + c];
    }
    if (round === COLOR_ROUNDS) break;
    for (let k = 0; k < 4; k++) if (count[k]) for (let c = 0; c < 3; c++) means[3 * k + c] = sum[3 * k + c] / count[k];
  }

  const bits = new Uint8Array(COLOR_CELLS.length * 2), trust = new Float32Array(bits.length);
  COLOR_CELLS.forEach((i, j) => {
    let d1 = Infinity, d2 = Infinity;
    for (let k = 0; k < 4; k++) {
      const d = dist(i, means, k);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    bits[2 * j] = value[i] >> 1; bits[2 * j + 1] = value[i] & 1;
    trust[2 * j] = trust[2 * j + 1] = seen[i] ? (d2 - d1) / (d2 + d1 + 1) : 0;
  });
  return { bits, trust };
}

function tryDecode(bytes, nsym, erasures, levelName) {
  const data = rsDecode(bytes, nsym, erasures), found = data && parseData(data);
  return found ? { level: levelName, ...found, data } : null;
}

// Plain decoding at every level, or (careful = true) generalised minimum distance decoding:
// the least trusted bytes are marked as erased, which costs half as much to repair as an error.
function decodeCells({ bits, trust }, careful, levels = LEVELS) {
  const total = bits.length >> 3;
  let order;
  if (careful) {
    const byteTrust = new Float32Array(total).fill(Infinity);
    for (let i = 0; i < total * 8; i++) byteTrust[i >> 3] = Math.min(byteTrust[i >> 3], trust[i]);
    order = [...byteTrust.keys()].sort((a, b) => byteTrust[a] - byteTrust[b]);
  }
  for (const name of LEVEL_ORDER) {
    const { nsym, mask } = levels[name], bytes = new Uint8Array(total);
    for (let i = 0; i < total * 8; i++) bytes[i >> 3] |= (bits[i] ^ mask[i]) << (7 - (i & 7));
    if (!careful) {
      const found = tryDecode(bytes, nsym, [], name);
      if (found) return found;
      continue;
    }
    const most = nsym - KEEP_CHECKED;
    for (const f of new Set([Math.ceil(most / 3), Math.ceil((2 * most) / 3), most])) {
      if (f < 2) continue;
      const found = tryDecode(bytes, nsym, order.slice(0, f), name);
      if (found) return found;
    }
  }
  return null;
}

function readQuad(img, quad) {
  const cx = quad.reduce((s, p) => s + p.x, 0) / 4, cy = quad.reduce((s, p) => s + p.y, 0) / 4;
  const pts = [...quad].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const turns = [];
  for (let turn = 0; turn < 4; turn++) {                  // any of the 4 targets may be first
    const H = homography(CANON, pts.map((_, i) => [pts[(i + turn) % 4].x, pts[(i + turn) % 4].y]));
    if (H) turns.push({ mono: sampleCells(img, H), color: img.rgba && sampleColors(img, H) });
  }
  for (const careful of [false, true])
    for (const { mono, color } of turns) {
      const found = color && decodeCells(color, careful, COLOR_LEVELS);
      if (found) return { ...found, mode: 'color' };
      const plain = decodeCells(mono, careful);
      if (plain) return { ...plain, mode: 'mono' };
    }
  return null;
}

// rgba is kept for colour codes; a greyscale picture can only hold black and white codes.
function toGray(image, width, height) {
  if (width !== undefined) return { gray: image, w: width, h: height };
  const { data, width: w, height: h } = image;                // ImageData or similar (RGBA)
  if (data.length === w * h) return { gray: data, w, h };
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2];
  return { gray, rgba: data, w, h };
}

// Tries each window size and ratio, on gray as it is or inverted (light code on dark).
// Colour codes are always dark targets on light paper, so they are only looked for the right way round.
function search({ gray, rgba, w, h }, inverted) {
  if (inverted) { gray = gray.map(v => 255 - v); rgba = undefined; }
  const sum = integral(gray, w, h), short = Math.min(w, h);
  for (const [pass, [div, ratio]] of (inverted ? INVERTED_PASSES : PASSES).entries()) {
    const img = { gray, rgba, sum, w, h, ratio, half: Math.max(6, Math.round(short / div)) };
    const targets = findTargets(components(binarize(img), w, h)).slice(0, 8);
    const n = targets.length;
    if (inverted && pass === 0 && n < 2) return null;
    for (let a = 0; a < n - 3; a++) for (let b = a + 1; b < n - 2; b++)
      for (let c = b + 1; c < n - 1; c++) for (let d = c + 1; d < n; d++) {
        const quad = [targets[a], targets[b], targets[c], targets[d]];
        if (quad[0].size > quad[3].size * 4) continue;    // the four should be similar in size
        const found = readQuad(img, quad);
        if (found) return { ...found, inverted, targets: quad.map(({ x, y }) => ({ x, y })) };
      }
  }
  return null;
}

// read(imageData) or read(gray, width, height). gray: one brightness value per pixel.
// Returns { level, mode, kind, bytes, data, inverted, targets } (frames also have id, index, count),
// or null if no code is found. mode: 'mono' or 'color'. targets: the four target centres in pixels.
export function read(image, width, height) {
  const picture = toGray(image, width, height);
  return search(picture, false) ?? search(picture, true);
}

// Version 1 interface: returns the data bytes (75 for a version 1 code), or null.
export function decode(gray, w, h) {
  const found = read(gray, w, h);
  return found ? found.data : null;
}
