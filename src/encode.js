import { rsEncode } from './rs.js';
import { CELLS, CENTER, RING_WIDTH, TARGET, TARGET_OFFSET, DATA_BYTES, PARITY_BYTES, MASK } from './layout.js';

// data: exactly 75 bytes. Returns an SVG string.
export function encodeSvg(data, size = 1000) {
  if (data.length !== DATA_BYTES) throw new Error(`data must be ${DATA_BYTES} bytes`);
  const code = rsEncode(data, PARITY_BYTES);
  const pt = (r, a) => `${(CENTER + r * Math.cos(a)).toFixed(2)} ${(CENTER + r * Math.sin(a)).toFixed(2)}`;
  let path = '';
  for (let i = 0; i < code.length * 8; i++) {
    if (!(((code[i >> 3] >> (7 - (i & 7))) & 1) ^ MASK[i])) continue;
    const { r, a0, a1 } = CELLS[i];
    const out = r + RING_WIDTH / 2, inn = r - RING_WIDTH / 2;
    path += `M${pt(out, a0)}A${out} ${out} 0 0 1 ${pt(out, a1)}L${pt(inn, a1)}A${inn} ${inn} 0 0 0 ${pt(inn, a0)}Z`;
  }
  let targets = '';
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const at = `cx="${CENTER + sx * TARGET_OFFSET}" cy="${CENTER + sy * TARGET_OFFSET}"`;
    targets += `<circle ${at} r="${TARGET.outer}" fill="#000"/><circle ${at} r="${TARGET.gap}" fill="#fff"/><circle ${at} r="${TARGET.dot}" fill="#000"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="60 60 880 880">` +
    `<rect x="60" y="60" width="880" height="880" fill="#fff"/><path d="${path}" fill="#000"/>${targets}</svg>`;
}
