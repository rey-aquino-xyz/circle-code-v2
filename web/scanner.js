import { read, readPayload, FrameCollector } from '../src/index.js';

const $ = id => document.getElementById(id);
const MAX_SIDE = 960;                       // frames are scaled down to this before reading
const video = $('video'), overlay = $('overlay'), finder = $('finder');
let stream = null, cameras = [], cameraIndex = 0, running = false, lastSlip = null, lastSeen = 0, avgMs = 0;

// ---------- Decoder in a worker, main thread as a fallback ----------
let worker = null, seq = 0;
const pending = new Map();
try {
  worker = new Worker(new URL('reader-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { pending.get(data.id)?.(data); pending.delete(data.id); };
  worker.onerror = () => { worker = null; for (const done of pending.values()) done({ found: null, ms: 0 }); pending.clear(); };
} catch { worker = null; }
function readImage(image) {
  if (!worker) { const t = performance.now(); return Promise.resolve({ found: read(image), ms: performance.now() - t }); }
  return new Promise(resolve => {
    const id = ++seq, pixels = image.data.buffer;
    pending.set(id, resolve);
    worker.postMessage({ id, width: image.width, height: image.height, pixels }, [pixels]);
  });
}

// ---------- Camera ----------
function setIdle(title, text) {
  finder.dataset.state = 'idle';
  $('idle-title').textContent = title;
  $('idle-text').textContent = text;
}
function setReadout(text, kind = 'ok') {
  $('readout').dataset.state = kind;
  $('readout-state').textContent = text;
}
async function start() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setIdle('The camera is not available here', window.isSecureContext
      ? 'This browser does not offer camera access. Scan a picture instead.'
      : 'Browsers only allow the camera on HTTPS pages or on localhost. Open this page over HTTPS, or scan a picture instead.');
    return;
  }
  $('start').disabled = true;
  setReadout('Asking for the camera');
  try {
    const deviceId = cameras[cameraIndex]?.deviceId;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    $('start').disabled = false;
    setReadout('Camera off', 'error');
    if (e.name === 'NotAllowedError') setIdle('Camera permission was refused', 'Allow the camera for this site in the browser settings, then press Start camera again.');
    else if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') setIdle('No camera found', 'This device has no camera the browser can use. Scan a picture instead.');
    else setIdle('The camera did not start', `${e.message || e.name}. Close other apps using the camera and try again.`);
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => {});
  finder.dataset.state = 'live';
  $('start').disabled = false;
  $('stop').hidden = false;
  if (!cameras.length) cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  $('switch').hidden = cameras.length < 2;
  running = true;
  setReadout('Looking for a code');
  requestAnimationFrame(loop);
}
function stop() {
  running = false;
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  video.srcObject = null;
  $('stop').hidden = true;
  $('switch').hidden = true;
  clearOverlay();
  setIdle('Camera off', 'Press Start camera to scan again.');
  setReadout('Camera off');
  $('readout-speed').textContent = '';
  finished.clear();
}
async function switchCamera() {
  cameraIndex = (cameraIndex + 1) % cameras.length;
  stop();
  await start();
}

const frame = document.createElement('canvas');
const frameCtx = frame.getContext('2d', { willReadFrequently: true });
async function loop() {
  if (!running || video.readyState < 2) { if (running) requestAnimationFrame(loop); return; }
  const vw = video.videoWidth, vh = video.videoHeight, scale = Math.min(1, MAX_SIDE / Math.max(vw, vh));
  frame.width = Math.round(vw * scale); frame.height = Math.round(vh * scale);
  frameCtx.drawImage(video, 0, 0, frame.width, frame.height);
  const { found, ms } = await readImage(frameCtx.getImageData(0, 0, frame.width, frame.height));
  if (!running) return;
  avgMs = avgMs ? avgMs * 0.85 + ms * 0.15 : ms;
  $('readout-speed').textContent = `${Math.round(avgMs)} ms a frame`;
  if (found) {
    lastSeen = performance.now();
    drawMarks(found.targets, 1 / scale, vw, vh);
    setReadout(`Read · level ${found.level}`);
    handle(found);
  } else if (performance.now() - lastSeen > 400) {
    clearOverlay();
    setReadout('Looking for a code');
  }
  requestAnimationFrame(loop);
}

// Register marks on the four targets, joined by a hairline.
function drawMarks(targets, k, w, h) {
  overlay.width = w; overlay.height = h;
  const ctx = overlay.getContext('2d'), unit = Math.max(w, h) / 100;
  const pts = targets.map(({ x, y }) => [x * k, y * k]);
  const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
  pts.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  ctx.lineWidth = Math.max(1, unit * 0.15);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#ff2b8f';
  ctx.lineWidth = Math.max(2, unit * 0.35);
  for (const [x, y] of pts) {
    ctx.beginPath(); ctx.arc(x, y, unit * 2.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - unit * 3.6, y); ctx.lineTo(x + unit * 3.6, y);
    ctx.moveTo(x, y - unit * 3.6); ctx.lineTo(x, y + unit * 3.6);
    ctx.stroke();
  }
}
function clearOverlay() { overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height); }

// ---------- Animated codes: frames are collected until the whole message is in ----------
const collector = new FrameCollector(), progress = new Map(), finished = new Set();
function handle(found) {
  if (found.kind !== 'frame') { addSlip(found); return; }
  const key = `${found.mode} ${found.level} ${found.id} ${found.count}`;
  if (finished.has(key)) { setReadout(`Already read this animated code · ${found.count} frames`); return; }
  const r = collector.add(found);
  const slip = progressSlip(key, found);
  slip.querySelector(`[data-frame="${found.index}"]`).dataset.have = '';
  slip.querySelector('.content').textContent = r.missing
    ? `${r.have} of ${r.count} frames. Keep the camera on the code; they can arrive in any order.`
    : 'All frames in.';
  setReadout(`Animated code · ${r.have} of ${r.count} frames`);
  if (r.error) {
    slip.querySelector('.content').textContent = 'The frames did not fit together. Collecting them again.';
    slip.querySelectorAll('[data-have]').forEach(box => delete box.dataset.have);
  }
  if (r.message) {
    finished.add(key);
    slip.remove(); progress.delete(key);
    lastSlip = null;
    addSlip({ ...found, kind: 'message', bytes: r.message, data: r.message, frames: r.count });
  }
}
function progressSlip(key, found) {
  if (progress.has(key)) return progress.get(key);
  $('empty').hidden = true;
  const li = document.createElement('li'); li.className = 'slip gathering';
  const slug = document.createElement('p'); slug.className = 'slug';
  const parts = ['Animated code', ...(found.mode === 'color' ? ['Four colours'] : []), `Level ${found.level}`, `${found.count} frames`];
  slug.append(...parts.map(t => Object.assign(document.createElement('span'), { textContent: t })));
  const boxes = document.createElement('div'); boxes.className = 'frame-boxes'; boxes.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < found.count; i++) boxes.append(Object.assign(document.createElement('span'), { title: `Frame ${i + 1}` }));
  boxes.querySelectorAll('span').forEach((box, i) => { box.dataset.frame = i; });
  const content = Object.assign(document.createElement('p'), { className: 'content' });
  content.setAttribute('aria-live', 'polite');
  li.append(slug, boxes, content);
  $('slips').prepend(li);
  progress.set(key, li);
  return li;
}

// ---------- Slips ----------
const SHOW_BYTES = 512, SHOW_CHARS = 4000;
const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join(' ');
const shortHex = bytes => hex(bytes.subarray(0, SHOW_BYTES)) + (bytes.length > SHOW_BYTES ? ' …' : '');
function describe(found) {
  if (found.kind === 'message') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(found.bytes);
      const shown = text.length > SHOW_CHARS ? `${text.slice(0, SHOW_CHARS)} …` : text;
      return { kind: 'Message', text: shown, copy: text, url: /^https?:\/\/\S+$/i.test(text.trim()) ? text.trim() : null,
        note: text.length > SHOW_CHARS ? `Showing the first ${SHOW_CHARS} of ${text.length} characters. Copy takes all of it.` : undefined };
    } catch {
      return { kind: 'Message', bytes: shortHex(found.bytes), copy: hex(found.bytes),
        note: found.bytes.length > SHOW_BYTES ? `Binary data: the first ${SHOW_BYTES} of ${found.bytes.length} bytes, as hex. Copy takes all of it.` : 'Binary data, shown as hex.' };
    }
  }
  if (found.kind === 'raw') {
    let note = 'Raw bytes, shown as hex.';
    if (found.level === 'M' && found.data.length === 75) {
      const p = readPayload(found.data);
      note = `Looks like a signed pass: holder ${p.studentNo}, context ${p.eventId}, made ${new Date(p.time * 1000).toLocaleString()}. Checking its signature needs the holder's public key.`;
    }
    return { kind: 'Raw', bytes: hex(found.bytes), copy: hex(found.bytes), note };
  }
  return { kind: 'Frame', bytes: shortHex(found.bytes), copy: hex(found.bytes), note: `Frame ${found.index + 1} of ${found.count} of an animated code.` };
}
function addSlip(found) {
  const d = describe(found), key = `${found.level}:${hex(found.data)}`;
  if (lastSlip?.key === key && performance.now() - lastSlip.at < 5000) { lastSlip.at = performance.now(); return; }
  lastSlip = { key, at: performance.now() };
  navigator.vibrate?.(30);
  $('empty').hidden = true;

  const li = document.createElement('li'); li.className = 'slip';
  const slug = document.createElement('p'); slug.className = 'slug';
  const parts = [new Date().toLocaleTimeString(), d.kind, ...(found.mode === 'color' ? ['Four colours'] : []), `Level ${found.level}`,
    ...(found.frames ? [`${found.frames} frames`] : []), `${found.bytes.length} bytes`];
  if (found.inverted) parts.push('Light on dark');
  slug.append(...parts.map(t => Object.assign(document.createElement('span'), { textContent: t })));
  const content = document.createElement('p');
  content.className = d.text !== undefined ? 'content' : 'content bytes';
  content.textContent = d.text !== undefined ? (d.text || '(empty message)') : d.bytes;
  li.append(slug, content);
  if (d.note) li.append(Object.assign(document.createElement('p'), { className: 'note', textContent: d.note }));

  const row = document.createElement('div'); row.className = 'row';
  const copy = Object.assign(document.createElement('button'), { type: 'button', className: 'button' });
  copy.innerHTML = '<svg class="icon"><use href="#i-copy"/></svg><span>Copy</span>';
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(d.copy); copy.querySelector('span').textContent = 'Copied'; }
    catch { copy.querySelector('span').textContent = 'Copy failed'; }
    setTimeout(() => { copy.querySelector('span').textContent = 'Copy'; }, 1600);
  });
  row.append(copy);
  if (d.url) {
    const open = Object.assign(document.createElement('a'), { className: 'button', href: d.url, target: '_blank', rel: 'noopener noreferrer' });
    open.innerHTML = '<svg class="icon"><use href="#i-link"/></svg>Open link';
    row.append(open);
  }
  li.append(row);
  $('slips').prepend(li);
  while ($('slips').children.length > 20) $('slips').lastElementChild.remove();
}

// ---------- A picture instead of the camera ----------
$('file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  setReadout('Reading the picture');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    const { found } = await readImage(ctx.getImageData(0, 0, c.width, c.height));
    if (found) { lastSlip = null; handle(found); setReadout(`Read the picture · level ${found.level}`); }
    else setReadout('No Circle Code found in that picture. Try a sharper or closer photo.', 'error');
  } catch {
    setReadout('That file could not be opened as a picture.', 'error');
  }
});

$('start').addEventListener('click', start);
$('stop').addEventListener('click', stop);
$('switch').addEventListener('click', switchCamera);
document.addEventListener('visibilitychange', () => { if (document.hidden && running) stop(); });
