import { rsEncode } from './rs.js';
import { CELLS, RING_CELLS, CENTER, RING_WIDTH, TARGET, TARGET_OFFSET, DATA_BYTES, LOGO_RADIUS, PALETTE, REFERENCE, COLOR_CELLS } from './layout.js';
import { level, packMessage } from './data.js';
import { packFrames } from './frames.js';
import { checkStyle } from './style.js';

// The value of every cell: dark (1) or light (0), or for colour codes a palette index from 0 to 3.
// data must be exactly the level's dataBytes long.
export function encodeCells(data, levelName = 'M', mode = 'mono') {
  const { nsym, dataBytes, mask } = level(levelName, mode);
  if (data.length !== dataBytes) throw new RangeError(`level ${levelName} needs exactly ${dataBytes} data bytes`);
  const code = rsEncode(data, nsym), bit = i => ((code[i >> 3] >> (7 - (i & 7))) & 1) ^ mask[i];
  const cells = new Uint8Array(CELLS.length);
  if (mode === 'mono') for (let i = 0; i < cells.length; i++) cells[i] = bit(i);
  else {
    for (const { cell, value } of REFERENCE) cells[cell] = value;
    COLOR_CELLS.forEach((cell, j) => { cells[cell] = (bit(2 * j) << 1) | bit(2 * j + 1); });
  }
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

function drawCells(cells, shape, color) {
  if (shape === 'rounded') return roundedRuns(cells, color);
  let d = '';
  for (let i = 0; i < cells.length; i++) if (cells[i]) d += SHAPE[shape](CELLS[i]);
  return `<path d="${d}" fill="${color}"/>`;
}

// The parts of a drawing: the cells (body) change from frame to frame, the rest does not.
function layers(cells, options) {
  const colour = options.mode === 'color' || cells.some(v => v > 1);
  if (colour && (options.color || options.background))
    throw new RangeError('colour codes take palette: [paper, colour, colour, ink], not color and background');
  const palette = colour ? options.palette ?? PALETTE : undefined;
  const { size = 1000, color = colour ? palette[3] : '#000', background = colour ? palette[0] : '#fff', accent = color, shape = 'arc', logo, logoSize = 0.8 } = options;
  const problems = checkStyle(colour ? { palette, accent, shape, logoSize } : { color, background, accent, shape, logoSize });
  if (problems.length) throw new RangeError(problems.join('; '));

  const body = colour
    ? [1, 2, 3].map(value => drawCells(cells.map(v => (v === value ? 1 : 0)), shape, palette[value])).join('')
    : drawCells(cells, shape, color);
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
  return {
    body,
    open: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="60 60 880 880">` +
      `<rect x="60" y="60" width="880" height="880" fill="${background}"/>`,
    close: `${targets}${image}</svg>`,
  };
}

// options: size (pixels), color, background, accent (targets), shape, logo (image URL), logoSize (0 to 1).
// Colour codes (cells from mode 'color') take palette: [paper, colour, colour, ink] instead of color and background.
export function renderSvg(cells, options = {}) {
  if (typeof options === 'number') options = { size: options };
  const { open, body, close } = layers(cells, options);
  return open + body + close;
}

// message: a string or bytes. options: level, mode ('mono' or 'color'), plus everything renderSvg takes.
// Returns an SVG string.
export function toSvg(message, options = {}) {
  const { level: levelName = 'M', mode = 'mono' } = options;
  return renderSvg(encodeCells(packMessage(message, levelName, mode), levelName, mode), { ...options, mode });
}

// Animated codes. The cells of every frame, for a message of any length up to maxAnimated(level, mode).
// options: level, mode, id (0 to 65535, random if not given).
export function encodeFrames(message, options = {}) {
  const { level: levelName = 'M', mode = 'mono', id } = options;
  return packFrames(message, levelName, mode, id).map(data => encodeCells(data, levelName, mode));
}

// One SVG string for each frame. options: as toSvg, plus id.
export function toFrames(message, options = {}) {
  return encodeFrames(message, options).map(cells => renderSvg(cells, { ...options, mode: options.mode ?? 'mono' }));
}

// One SVG that shows the frames in a loop. options: as toFrames, plus fps (frames a second, default 5).
// Browsers play it; to show frames some other way, use toFrames.
export function toAnimatedSvg(message, options = {}) {
  const { fps = 5 } = options;
  if (!(fps > 0 && fps <= 30)) throw new RangeError('fps must be more than 0 and at most 30');
  const frames = encodeFrames(message, options), n = frames.length;
  const all = frames.map(cells => layers(cells, { ...options, mode: options.mode ?? 'mono' }));
  if (n === 1) return all[0].open + all[0].body + all[0].close;
  const dur = num(n / fps), times = frames.map((_, i) => num(i / n)).join(';');
  const groups = all.map(({ body }, i) => {
    const values = frames.map((_, k) => (k === i ? 'visible' : 'hidden')).join(';');
    return `<g visibility="${i ? 'hidden' : 'visible'}"><animate attributeName="visibility" values="${values}" keyTimes="${times}" ` +
      `dur="${dur}s" calcMode="discrete" repeatCount="indefinite"/>${body}</g>`;
  });
  return all[0].open + groups.join('') + all[0].close;
}

// Version 1: exactly 75 bytes, first byte 1, drawn at level M. Returns an SVG string.
export function encodeSvg(data, size = 1000) {
  if (data.length !== DATA_BYTES) throw new Error(`data must be ${DATA_BYTES} bytes`);
  return renderSvg(encodeCells(data, 'M'), size);
}
