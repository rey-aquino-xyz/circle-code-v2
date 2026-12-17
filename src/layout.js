// Geometry shared by the encoder and the reader. Units are on a 1000 x 1000 canvas. See FORMAT.md.
export const CENTER = 500;
export const RING_WIDTH = 22;
export const FIRST_RING = 95;
export const RINGS = 14;
export const TARGET_OFFSET = 318;                 // targets sit at (+-318, +-318)
export const TARGET = { outer: 40, gap: 28, dot: 16 };
export const LOGO_RADIUS = FIRST_RING - RING_WIDTH / 2;   // the centre inside the first ring holds no data

export const CELLS = [], RING_CELLS = [];         // RING_CELLS: { r, start, count } for each ring
for (let ring = 0; ring < RINGS; ring++) {
  const r = FIRST_RING + ring * RING_WIDTH;
  const count = Math.floor((2 * Math.PI * r) / RING_WIDTH);
  RING_CELLS.push({ r, start: CELLS.length, count });
  for (let k = 0; k < count; k++)
    CELLS.push({ ring, r, a0: (2 * Math.PI * k) / count, a1: (2 * Math.PI * (k + 1)) / count });
}
export const TOTAL_BYTES = Math.floor(CELLS.length / 8);   // 118: data + parity

// Fixed scrambling pattern, so the picture never has large solid areas. Each level has its own,
// so a code read with the wrong level never passes the error check.
export function makeMask(seed, length) {
  const mask = new Uint8Array(length);
  for (let i = 0, s = seed; i < length; i++) {
    const bit = (s ^ (s >> 2) ^ (s >> 3) ^ (s >> 5)) & 1;
    s = (s >> 1) | (bit << 15);
    mask[i] = s & 1;
  }
  return mask;
}

// Error correction levels: parity bytes out of 118, and the share of bytes that can be repaired.
export const LEVELS = {};
for (const [name, nsym, seed] of [['L', 16, 0x1d2b], ['M', 43, 0xace1], ['Q', 60, 0x5e37], ['H', 78, 0x9c4f]])
  LEVELS[name] = { name, nsym, dataBytes: TOTAL_BYTES - nsym, mask: makeMask(seed, TOTAL_BYTES * 8) };
export const LEVEL_ORDER = ['M', 'L', 'Q', 'H'];          // order the reader tries them in

// Version 1 names. A version 1 code is a level M code whose first data byte is 1.
export const DATA_BYTES = LEVELS.M.dataBytes;             // 75
export const PARITY_BYTES = LEVELS.M.nsym;                // 43
export const MASK = LEVELS.M.mask;

// Colour codes (FORMAT.md, section 7). Each cell shows one of four colours and holds 2 bits.
// Value 0 is the paper, so those cells are not drawn; value 3 is the ink.
export const PALETTE = ['#ffffff', '#e4002b', '#0072ce', '#141414'];
// 16 reference cells with known colours tell the reader how each colour looks in this picture:
// four in each of rings 1, 5, 9 and 13, a quarter turn apart, each ring a sixteenth of a turn on.
export const REFERENCE = [];
for (const [g, ring] of [1, 5, 9, 13].entries()) {
  const { start, count } = RING_CELLS[ring];
  for (let q = 0; q < 4; q++) REFERENCE.push({ cell: start + (Math.round(count * (q / 4 + g / 16)) % count), value: (q + g) % 4 });
}
const isReference = new Set(REFERENCE.map(r => r.cell));
export const COLOR_CELLS = CELLS.map((_, i) => i).filter(i => !isReference.has(i));   // 928 data cells
export const COLOR_BYTES = (COLOR_CELLS.length * 2) / 8;                              // 232: data + parity
export const COLOR_LEVELS = {};
for (const [name, nsym, seed] of [['L', 32, 0x3a5c], ['M', 84, 0xb4e3], ['Q', 116, 0x6d19], ['H', 154, 0xc8f1]])
  COLOR_LEVELS[name] = { name, nsym, dataBytes: COLOR_BYTES - nsym, mask: makeMask(seed, COLOR_BYTES * 8) };
