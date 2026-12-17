// What the data bytes of a code mean. The first byte says what kind of code it is. See FORMAT.md.
import { LEVELS, COLOR_LEVELS } from './layout.js';

export const KIND = { RAW: 1, MESSAGE: 2, FRAME: 3 };

export const MODES = ['mono', 'color'];

// mode: 'mono' (one bit a cell, the default) or 'color' (two bits a cell).
export function level(name = 'M', mode = 'mono') {
  if (!MODES.includes(mode)) throw new RangeError(`mode must be mono or color, not ${mode}`);
  const found = (mode === 'color' ? COLOR_LEVELS : LEVELS)[name];
  if (!found) throw new RangeError(`level must be L, M, Q or H, not ${name}`);
  return found;
}

export function toBytes(message) {
  if (typeof message === 'string') return new TextEncoder().encode(message);
  if (message instanceof Uint8Array) return message;
  throw new TypeError('message must be a string or a Uint8Array');
}

// Largest message, in bytes, that fits in one code at this level.
export const capacity = (name = 'M', mode = 'mono') => level(name, mode).dataBytes - 2;

export function packMessage(message, name = 'M', mode = 'mono') {
  const bytes = toBytes(message), size = level(name, mode).dataBytes;
  if (bytes.length > size - 2)
    throw new RangeError(`message is ${bytes.length} bytes, but ${mode === 'color' ? 'colour ' : ''}level ${name} holds at most ${size - 2}`);
  const data = new Uint8Array(size);
  data[0] = KIND.MESSAGE;
  data[1] = bytes.length;
  data.set(bytes, 2);
  return data;
}

// Returns what the data bytes hold, or null if they are not valid. Strict on purpose:
// every check here makes it less likely that random damage is read as a code.
export function parseData(data) {
  switch (data[0]) {
    case KIND.RAW:
      return { kind: 'raw', bytes: data.slice(1) };
    case KIND.MESSAGE: {
      const n = data[1];
      if (n > data.length - 2) return null;
      for (let i = 2 + n; i < data.length; i++) if (data[i]) return null;
      return { kind: 'message', bytes: data.slice(2, 2 + n) };
    }
    case KIND.FRAME: {
      const index = data[3], count = data[4];
      if (!count || index >= count) return null;
      return { kind: 'frame', id: (data[1] << 8) | data[2], index, count, bytes: data.slice(5) };
    }
    default:
      return null;
  }
}
