import { rsEncode } from './rs.js';
import { CELLS, RING_CELLS, CENTER, RING_WIDTH, TARGET, TARGET_OFFSET, DATA_BYTES, LOGO_RADIUS } from './layout.js';
import { level, packMessage } from './data.js';
import { checkStyle } from './style.js';

// Dark (1) or light (0) for every cell. data must be exactly the level's dataBytes long.
export function encodeCells(data, levelName = 'M') {
  const { nsym, dataBytes, mask } = level(levelName);
  if (data.length !== dataBytes) throw new RangeError(`level ${levelName} needs exactly ${dataBytes} data bytes`);
  const code = rsEncode(data, nsym), cells = new Uint8Array(CELLS.length);
  for (let i = 0; i < cells.length; i++) cells[i] = ((code[i >> 3] >> (7 - (i & 7))) & 1) ^ mask[i];
  return cells;
}

const num = n => +n.toFixed(2);
const pt = (r, a) => `${num(CENTER + r * Math.cos(a))} ${num(CENTER + r * Math.sin(a))}`;
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sector = (rOut, rIn, a0, a1) =>
  `M${pt(rOut, a0)}A${rOut} ${rOut} 0 0 1 ${pt(rOut, a1)}L${pt(rIn, a1)}A${rIn} ${rIn} 0 0 0 ${pt(rIn, a0)}Z`;

// Shapes keep every cell's sample points covered (FORMAT.md, section 5), so they all read the same.
const SHAPE = {
  arc: ({ r, a0, a1 }) => sector(r + RING_WIDTH / 2, r - RING_WIDTH / 2, a0, a1),
  segment: ({ r, a0, a1 }) => sector(r + RING_WIDTH / 2 - 2, r - RING_WIDTH / 2 + 2, a0 + 2 / r, a1 - 2 / r),
  dot: ({ r, a0, a1 }) => {
    const a = (a0 + a1) / 2, x = num(CENTER + r * Math.cos(a) - 9), y = num(CENTER + r * Math.sin(a));
    return `M${x} ${y}a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z`;
  },
};

// Each run of dark cells in a ring becomes one thick arc with round ends.
function roundedRuns(cells, color) {
  const width = 18, cap = width / 2;
  let d = '';
  for (const { r, start, count } of RING_CELLS) {
    const dark = k => cells[start + (k % count)];
    let first = 0;
    while (first < count && dark(first)) first++;
    if (first === count) { d += `M${pt(r, 0)}A${r} ${r} 0 1 1 ${pt(r, Math.PI)}A${r} ${r} 0 1 1 ${pt(r, 0)}`; continue; }
    for (let k = first + 1; k <= first + count; k++) {
      if (!dark(k)) continue;
      let end = k;
      while (end + 1 < first + count && dark(end + 1)) end++;
      const a0 = (2 * Math.PI * k) / count + cap / r, a1 = (2 * Math.PI * (end + 1)) / count - cap / r;
      d += `M${pt(r, a0)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(r, a1)}`;
      k = end;
    }
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
}

// options: size (pixels), color, background, accent (targets), shape, logo (image URL), logoSize (0 to 1).
export function renderSvg(cells, options = {}) {
  if (typeof options === 'number') options = { size: options };
  const { size = 1000, color = '#000', background = '#fff', accent = color, shape = 'arc', logo, logoSize = 0.8 } = options;
  const problems = checkStyle({ color, background, accent, shape, logoSize });
  if (problems.length) throw new RangeError(problems.join('; '));

  let body;
  if (shape === 'rounded') body = roundedRuns(cells, color);
  else {
    let d = '';
    for (let i = 0; i < cells.length; i++) if (cells[i]) d += SHAPE[shape](CELLS[i]);
    body = `<path d="${d}" fill="${color}"/>`;
  }
  let targets = '';
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const at = `cx="${CENTER + sx * TARGET_OFFSET}" cy="${CENTER + sy * TARGET_OFFSET}"`;
    targets += `<circle ${at} r="${TARGET.outer}" fill="${accent}"/><circle ${at} r="${TARGET.gap}" fill="${background}"/><circle ${at} r="${TARGET.dot}" fill="${accent}"/>`;
  }
  let image = '';
  if (logo) {                                       // square inside the free centre, so no corner is cut off
    const half = num((LOGO_RADIUS - 4) * logoSize * Math.SQRT1_2);
    image = `<image href="${attr(logo)}" x="${CENTER - half}" y="${CENTER - half}" width="${2 * half}" height="${2 * half}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="60 60 880 880">` +
    `<rect x="60" y="60" width="880" height="880" fill="${background}"/>${body}${targets}${image}</svg>`;
}

// message: a string or bytes. options: level, plus everything renderSvg takes. Returns an SVG string.
export function toSvg(message, options = {}) {
  const levelName = options.level ?? 'M';
  return renderSvg(encodeCells(packMessage(message, levelName), levelName), options);
}

// Version 1: exactly 75 bytes, first byte 1, drawn at level M. Returns an SVG string.
export function encodeSvg(data, size = 1000) {
  if (data.length !== DATA_BYTES) throw new Error(`data must be ${DATA_BYTES} bytes`);
  return renderSvg(encodeCells(data, 'M'), size);
}
