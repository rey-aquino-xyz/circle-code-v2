import { rsDecode } from './rs.js';
import { CELLS, CENTER, TARGET_OFFSET, TOTAL_BYTES, PARITY_BYTES, MASK } from './layout.js';

// Black = clearly darker than the neighbourhood, so uneven lighting is tolerated.
function binarize(gray, w, h, half, ratio) {
  const W = w + 1, sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = gray[y * w + x] < mean * ratio ? 1 : 0;
    }
  }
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

function readCode(bin, w, h, quad) {
  const cx = quad.reduce((s, p) => s + p.x, 0) / 4, cy = quad.reduce((s, p) => s + p.y, 0) / 4;
  const pts = [...quad].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  for (let turn = 0; turn < 4; turn++) {                  // any of the 4 targets may be first
    const H = homography(CANON, pts.map((_, i) => [pts[(i + turn) % 4].x, pts[(i + turn) % 4].y]));
    if (!H) continue;
    const at = (x, y) => {
      const z = H[6] * x + H[7] * y + 1;
      const u = Math.round((H[0] * x + H[1] * y + H[2]) / z), v = Math.round((H[3] * x + H[4] * y + H[5]) / z);
      return u >= 0 && v >= 0 && u < w && v < h ? bin[v * w + u] : 0;
    };
    const bytes = new Uint8Array(TOTAL_BYTES);
    for (let i = 0; i < TOTAL_BYTES * 8; i++) {
      const { r, a0, a1 } = CELLS[i], mid = (a0 + a1) / 2, span = a1 - a0;
      let votes = 0;
      for (const [dr, da] of [[0, 0], [5, 0], [-5, 0], [0, 0.22], [0, -0.22]]) {
        const rr = (r + dr) / 1000, a = mid + da * span;
        votes += at(rr * Math.cos(a), rr * Math.sin(a));
      }
      bytes[i >> 3] |= ((votes >= 3 ? 1 : 0) ^ MASK[i]) << (7 - (i & 7));
    }
    const data = rsDecode(bytes, PARITY_BYTES);
    if (data && data[0] === 1) return data;               // byte 0 is the format version
  }
  return null;
}

// gray: Uint8Array of w*h brightness values. Returns the 75 data bytes, or null.
export function decode(gray, w, h) {
  const short = Math.min(w, h);
  for (const [div, ratio] of [[16, 0.85], [8, 0.8], [30, 0.9]]) {
    const bin = binarize(gray, w, h, Math.max(6, Math.round(short / div)), ratio);
    const targets = findTargets(components(bin, w, h)).slice(0, 8);
    const n = targets.length;
    for (let a = 0; a < n - 3; a++) for (let b = a + 1; b < n - 2; b++)
      for (let c = b + 1; c < n - 1; c++) for (let d = c + 1; d < n; d++) {
        const quad = [targets[a], targets[b], targets[c], targets[d]];
        if (quad[0].size > quad[3].size * 4) continue;    // the four should be similar in size
        const data = readCode(bin, w, h, quad);
        if (data) return data;
      }
  }
  return null;
}
