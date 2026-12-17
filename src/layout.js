// Geometry shared by the encoder and the reader. Units are on a 1000 x 1000 canvas.
export const CENTER = 500;
export const RING_WIDTH = 22;
export const FIRST_RING = 95;
export const RINGS = 14;
export const TARGET_OFFSET = 318;                 // targets sit at (+-318, +-318)
export const TARGET = { outer: 40, gap: 28, dot: 16 };
export const DATA_BYTES = 75;

export const CELLS = [];
for (let ring = 0; ring < RINGS; ring++) {
  const r = FIRST_RING + ring * RING_WIDTH;
  const count = Math.floor((2 * Math.PI * r) / RING_WIDTH);
  for (let k = 0; k < count; k++)
    CELLS.push({ r, a0: (2 * Math.PI * k) / count, a1: (2 * Math.PI * (k + 1)) / count });
}
export const TOTAL_BYTES = Math.floor(CELLS.length / 8);
export const PARITY_BYTES = TOTAL_BYTES - DATA_BYTES;

// Fixed scrambling pattern, so the picture never has large solid areas.
export const MASK = new Uint8Array(TOTAL_BYTES * 8);
for (let i = 0, s = 0xace1; i < MASK.length; i++) {
  const bit = (s ^ (s >> 2) ^ (s >> 3) ^ (s >> 5)) & 1;
  s = (s >> 1) | (bit << 15);
  MASK[i] = s & 1;
}
