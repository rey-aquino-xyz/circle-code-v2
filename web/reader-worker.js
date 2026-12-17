// Runs the decoder off the main thread. Message in: { id, width, height, pixels (RGBA buffer) }.
import { read } from '../src/index.js';

self.onmessage = ({ data: { id, width, height, pixels } }) => {
  const start = performance.now();
  let found = null, error = null;
  try {
    found = read({ data: new Uint8ClampedArray(pixels), width, height });
  } catch (e) {
    error = String(e);
  }
  self.postMessage({ id, ms: performance.now() - start, found, error });
};
