// 75 bytes: version(1) | student number(4) | event(2) | time(4) | ECDSA P-256 signature(64)
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };

// Make this on the student's phone. The private key cannot be exported.
export const newStudentKeys = () => crypto.subtle.generateKey(ALG, false, ['sign', 'verify']);

export async function buildPayload({ studentNo, eventId, time = Math.floor(Date.now() / 1000) }, privateKey) {
  const out = new Uint8Array(75), view = new DataView(out.buffer);
  view.setUint8(0, 1);
  view.setUint32(1, studentNo);
  view.setUint16(5, eventId);
  view.setUint32(7, time);
  out.set(new Uint8Array(await crypto.subtle.sign(SIG, privateKey, out.subarray(0, 11))), 11);
  return out;
}

export function readPayload(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { studentNo: view.getUint32(1), eventId: view.getUint16(5), time: view.getUint32(7) };
}

// publicKeys: Map of studentNo -> public key, downloaded before the event.
export async function verifyPayload(bytes, publicKeys, eventId, now = Math.floor(Date.now() / 1000), slack = 120) {
  if (bytes.length !== 75 || bytes[0] !== 1) return { ok: false, why: 'not a pass' };
  const p = readPayload(bytes), key = publicKeys.get(p.studentNo);
  if (!key) return { ok: false, why: 'unknown student', ...p };
  if (!(await crypto.subtle.verify(SIG, key, bytes.subarray(11), bytes.subarray(0, 11)))) return { ok: false, why: 'bad signature', ...p };
  if (p.eventId !== eventId) return { ok: false, why: 'wrong event', ...p };
  if (Math.abs(now - p.time) > slack) return { ok: false, why: 'code expired', ...p };
  return { ok: true, ...p };
}
