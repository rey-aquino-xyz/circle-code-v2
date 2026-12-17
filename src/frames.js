// Animated codes: a message too long for one code is split across frames shown in a loop.
// The reader collects the frames in any order. See FORMAT.md, section 6.
import { KIND, level, toBytes } from './data.js';

const HEADER = 5;                 // kind, message ID (2 bytes), frame index, frame count
const STREAM_HEADER = 8;          // message length (4 bytes), CRC-32 of the message (4 bytes)
export const MAX_FRAMES = 255;

let table;
// CRC-32 (IEEE 802.3), as used by zip and PNG.
export function crc32(bytes) {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Message bytes one frame carries, and how many frames a message needs.
export const frameCapacity = (name = 'M', mode = 'mono') => level(name, mode).dataBytes - HEADER;
export const frameCount = (length, name = 'M', mode = 'mono') =>
  Math.max(1, Math.ceil((length + STREAM_HEADER) / frameCapacity(name, mode)));
// Longest message an animated code can carry at this level.
export const maxAnimated = (name = 'M', mode = 'mono') => MAX_FRAMES * frameCapacity(name, mode) - STREAM_HEADER;

// Returns the data bytes of every frame. id: 0 to 65535, random if not given.
export function packFrames(message, name = 'M', mode = 'mono', id = crypto.getRandomValues(new Uint16Array(1))[0]) {
  const bytes = toBytes(message), chunk = frameCapacity(name, mode), count = frameCount(bytes.length, name, mode);
  if (count > MAX_FRAMES)
    throw new RangeError(`message is ${bytes.length} bytes, but ${MAX_FRAMES} frames at level ${name} hold at most ${maxAnimated(name, mode)}`);
  if (!(Number.isInteger(id) && id >= 0 && id <= 0xffff)) throw new RangeError('id must be a whole number from 0 to 65535');
  const stream = new Uint8Array(count * chunk), view = new DataView(stream.buffer);
  view.setUint32(0, bytes.length);
  view.setUint32(4, crc32(bytes));
  stream.set(bytes, STREAM_HEADER);
  const size = level(name, mode).dataBytes;
  return Array.from({ length: count }, (_, i) => {
    const data = new Uint8Array(size);
    data.set([KIND.FRAME, id >> 8, id & 0xff, i, count]);
    data.set(stream.subarray(i * chunk, (i + 1) * chunk), HEADER);
    return data;
  });
}

// Collects frames from read() until a whole message has arrived.
export class FrameCollector {
  constructor() { this.streams = new Map(); }

  // found: a result from read(). Returns null if it is not a frame. Otherwise returns
  // { id, count, have, missing, message, error }: message (bytes) is set once every frame has arrived
  // and the message checks out; error is set if the frames did not fit together (they are then dropped).
  add(found) {
    if (!found || found.kind !== 'frame') return null;
    const key = `${found.mode ?? 'mono'} ${found.level} ${found.id} ${found.count}`;
    let s = this.streams.get(key);
    if (!s) this.streams.set(key, (s = { id: found.id, count: found.count, parts: new Array(found.count), have: 0 }));
    s.seen = Date.now();
    if (!s.parts[found.index]) { s.parts[found.index] = found.bytes; s.have++; }
    const result = { id: s.id, count: s.count, have: s.have, missing: s.count - s.have, message: null, error: null };
    if (s.have < s.count) return result;

    this.streams.delete(key);
    const stream = new Uint8Array(s.parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of s.parts) { stream.set(p, at); at += p.length; }
    const view = new DataView(stream.buffer), length = view.getUint32(0), end = STREAM_HEADER + length;
    const message = end <= stream.length ? stream.slice(STREAM_HEADER, end) : null;
    if (!message || stream.subarray(end).some(b => b) || crc32(message) !== view.getUint32(4))
      return { ...result, error: 'the frames did not fit together' };
    return { ...result, message };
  }

  // Frames still being collected: [{ id, count, have, seen }].
  get pending() { return [...this.streams.values()].map(({ id, count, have, seen }) => ({ id, count, have, seen })); }
  // Forget streams not seen for this many milliseconds (all of them by default).
  clear(olderThan = 0) {
    const now = Date.now();
    for (const [key, s] of this.streams) if (now - s.seen >= olderThan) this.streams.delete(key);
  }
}
