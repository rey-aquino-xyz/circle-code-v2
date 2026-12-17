import { toSvg, toFrames, toAnimatedSvg, capacity, checkStyle, read, LEVELS, PALETTE,
  FrameCollector, frameCount, frameCapacity, maxAnimated, crc32, toStl, to3mf } from '../src/index.js';
import { brightness, MAX_DARK_SHARE, MIN_COLOR_DISTANCE } from '../src/style.js';

const $ = id => document.getElementById(id);
const encoder = new TextEncoder();
const state = {
  message: $('message').value, mode: 'mono', level: 'M', shape: 'arc',
  color: '#141414', background: '#ffffff', accent: '#141414', logo: null, logoSize: 0.8,
  animate: false, fps: 5,
};
// Animated when asked to and the message is too long for one code. The ID follows the content,
// so the same message always gets the same ID and the scanner knows it has read it.
const animated = () => state.animate && encoder.encode(state.message).length > capacity(state.level, state.mode);
const frameId = () => crc32(encoder.encode(`${state.mode} ${state.level} ${state.message}`)) & 0xffff;
const currentSvg = (extra = {}) => animated()
  ? toAnimatedSvg(state.message, { ...options(), id: frameId(), fps: state.fps, ...extra })
  : toSvg(state.message, { ...options(), ...extra });
const colour = () => state.mode === 'color';
const options = () => ({
  level: state.level, mode: state.mode, shape: state.shape, accent: state.accent,
  ...(colour() ? {} : { color: state.color, background: state.background }),
  logo: state.logo ?? undefined, logoSize: state.logoSize,
});
const style = () => colour()
  ? { palette: PALETTE, accent: state.accent, shape: state.shape, logoSize: state.logoSize }
  : { color: state.color, background: state.background, accent: state.accent, shape: state.shape, logoSize: state.logoSize };
const MODE_NAME = { mono: 'black and white', color: 'four colours' };

// ---------- Decoder in a worker, with the main thread as a fallback ----------
let worker = null, seq = 0;
const pending = new Map();
try {
  worker = new Worker(new URL('reader-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { pending.get(data.id)?.(data); pending.delete(data.id); };
  worker.onerror = () => { worker = null; for (const [id, done] of pending) done(readHere(null)); pending.clear(); };
} catch { worker = null; }
function readHere(image) {
  const start = performance.now();
  return { found: image ? read(image) : null, ms: performance.now() - start };
}
function readImage(image) {
  if (!worker) return Promise.resolve(readHere(image));
  return new Promise(resolve => {
    const id = ++seq;
    pending.set(id, resolve);
    const pixels = image.data.buffer;
    worker.postMessage({ id, width: image.width, height: image.height, pixels }, [pixels]);
  });
}

// ---------- Drawing ----------
function loadSvg(svg) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('could not draw the code')); };
    img.src = url;
  });
}
const canBlur = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
function sheet(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#7d7d79';                          // a grey desk around the print
  ctx.fillRect(0, 0, w, h);
  return [canvas, ctx];
}
// Four prints the way a camera might see them. Each returns a canvas.
const CHECKS = {
  clean(img) { const [c, ctx] = sheet(440, 440); ctx.drawImage(img, 40, 40, 360, 360); return c; },
  tilted(img) {
    const [c, ctx] = sheet(480, 440);
    ctx.translate(240, 220); ctx.scale(1, 0.78); ctx.rotate(0.6);
    ctx.drawImage(img, -170, -170, 340, 340);
    return c;
  },
  small(img) { const [c, ctx] = sheet(320, 240); ctx.drawImage(img, 75, 35, 170, 170); return c; },
  blurred(img) {
    const [c, ctx] = sheet(440, 440);
    if (canBlur) { ctx.filter = 'blur(2px)'; ctx.drawImage(img, 40, 40, 360, 360); return c; }
    const [low, lctx] = sheet(176, 176);                // no canvas filter: lose detail by scaling down and up
    lctx.drawImage(img, 16, 16, 144, 144);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(low, 0, 0, 440, 440);
    return c;
  },
};

// ---------- The press check ----------
let runId = 0, timer = 0;
const prints = [...document.querySelectorAll('.print')];
function schedulePressCheck(svg) {
  clearTimeout(timer);
  runId++;
  for (const p of prints) p.dataset.state = 'running';
  setSignoff('running', 'Checking', 'Reading four test prints');
  const frames = animated() ? toFrames(state.message, { ...options(), id: frameId() }) : null;
  timer = setTimeout(() => pressCheck(frames ? frames[0] : svg, runId, frames), 180);
}
// For an animated code, the four prints are of the first frame; then every frame is read
// and the message put back together, as the scanner would.
async function pressCheck(svg, run, frames) {
  const expected = encoder.encode(state.message), { level, mode } = state, id = frames && frameId();
  let img;
  try { img = await loadSvg(svg); } catch (e) { setSignoff('fail', 'Not checked', e.message); return; }
  if (run !== runId) return;
  const results = [];
  for (const p of prints) {
    const name = p.dataset.check, canvas = CHECKS[name](img);
    const thumb = p.querySelector('canvas').getContext('2d'), side = Math.min(canvas.width, canvas.height);
    thumb.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, 152, 152);
    const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const { found, ms } = await readImage(image);
    if (run !== runId) return;
    const ok = !!found && found.level === level && found.mode === mode && (frames
      ? found.kind === 'frame' && found.id === id && found.index === 0
      : found.kind === 'message' && same(found.bytes, expected));
    p.dataset.state = ok ? 'read' : 'missed';
    p.querySelector('.mark').textContent = ok ? 'Read' : 'Not read';
    p.title = ok ? `Read in ${Math.max(1, Math.round(ms))} ms` : 'The decoder could not read this print';
    results.push({ name, ok, ms });
  }
  const missed = results.filter(r => !r.ok);
  if (missed.length) { setSignoff('fail', 'Not OK', advice(missed.map(r => r.name))); return; }
  const ms = Math.max(1, Math.round(results.map(r => r.ms).sort((a, b) => a - b)[1]));
  if (!frames) {
    setSignoff('ok', 'OK to print', `4 of 4 prints read · ${MODE_NAME[mode]} · level ${level} · about ${ms} ms each`);
    return;
  }
  const collector = new FrameCollector();
  let whole = null;
  for (const [i, frame] of frames.entries()) {
    setSignoff('running', 'Checking', `4 of 4 prints read. Collecting frame ${i + 1} of ${frames.length}`);
    let img;
    try { img = await loadSvg(frame); } catch (e) { setSignoff('fail', 'Not checked', e.message); return; }
    const canvas = CHECKS.clean(img);
    const { found } = await readImage(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
    if (run !== runId) return;
    const r = collector.add(found);
    if (!r) { setSignoff('fail', 'Not OK', `Frame ${i + 1} did not read. Try a higher level.`); return; }
    if (r.message) whole = r.message;
  }
  if (whole && same(whole, expected))
    setSignoff('ok', 'OK to show', `4 of 4 prints read · all ${frames.length} frames collected · ${MODE_NAME[mode]} · level ${level}`);
  else setSignoff('fail', 'Not OK', 'The frames were read but did not put the message back together.');
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const NAMES = { clean: 'clean', tilted: 'turned', small: 'small', blurred: 'blurred' };
function advice(missed) {
  const list = missed.map(n => NAMES[n]);
  const what = list.length === 1 ? `The ${list[0]} print did not read.` : `The ${list.slice(0, -1).join(', ')} and ${list.at(-1)} prints did not read.`;
  const tips = [];
  if (missed.includes('blurred') && state.shape !== 'arc') tips.push('the arc shape holds up best when blurred');
  if (state.level === 'L' || state.level === 'M') tips.push('a higher level repairs more damage');
  if (colour()) tips.push('black and white holds up better in poor conditions');
  else {
    const [b, c] = [brightness(state.background), brightness(state.color)];
    if (Math.min(b, c) > Math.max(b, c) * 0.35) tips.push('more contrast helps');
  }
  return tips.length ? `${what} Try this: ${tips.join('; ')}.` : `${what} Try more contrast or a higher level.`;
}
function setSignoff(kind, title, text) {
  const box = $('signoff');
  box.dataset.state = kind;
  box.querySelector('strong').textContent = title;
  box.querySelector('span').textContent = text;
}

// ---------- Rendering the proof ----------
const LEVEL_SHARE = { L: '7%', M: '18%', Q: '25%', H: '33%' };
function render() {
  const used = encoder.encode(state.message).length, single = capacity(state.level, state.mode);
  const moving = animated(), cap = state.animate ? maxAnimated(state.level, state.mode) : single;
  const frames = moving ? frameCount(used, state.level, state.mode) : 1;
  $('press').dataset.modeNow = state.mode;
  $('press').dataset.animNow = state.animate ? 'on' : 'off';
  for (const input of document.querySelectorAll('input[name="level"]'))
    input.parentElement.querySelector('.small').textContent = `${capacity(input.value, state.mode)} B · ${LEVEL_SHARE[input.value]}`;
  const ruler = $('ruler');
  // An animated code's ruler counts frames: one tick a frame, ending at the last frame in use.
  const shown = moving ? frames * frameCapacity(state.level, state.mode) - 8 : cap;
  ruler.style.setProperty('--cap', used > cap ? cap : shown);
  ruler.style.setProperty('--ticks', moving ? frames : used > cap ? cap : shown);
  ruler.style.setProperty('--used', used);
  ruler.setAttribute('aria-valuemax', cap);
  ruler.setAttribute('aria-valuenow', Math.min(used, cap));
  ruler.setAttribute('aria-valuetext', `${used} of ${cap} bytes`);
  $('count').dataset.state = used > cap ? 'over' : 'ok';
  $('count-used').textContent = moving ? `${used} bytes in ${frames} frames` : `${used} of ${cap} bytes`;
  $('count-left').textContent = used > cap ? `${used - cap} over` : `${cap - used} left`;

  const problems = checkStyle(style());
  $('problems').replaceChildren(...problems.map(p => Object.assign(document.createElement('li'), { textContent: sentence(p) })));
  const inks = colour()
    ? [['Paper', PALETTE[0]], ['Red', PALETTE[1]], ['Blue', PALETTE[2]], ['Ink', PALETTE[3]], ['Targets', state.accent]]
    : [['Code', state.color], ['Paper', state.background], ['Targets', state.accent]];
  $('patches').replaceChildren(...inks.map(([label, value]) => {
    const li = Object.assign(document.createElement('li'), { className: 'patch' });
    li.style.setProperty('--ink', value);
    li.innerHTML = '<span class="swatch"></span><span class="label small"></span><span class="value"></span>';
    li.querySelector('.label').textContent = label;
    li.querySelector('.value').textContent = Math.round(brightness(value) ?? 0);
    return li;
  }));
  const contrast = $('contrast');
  const bg = brightness(colour() ? PALETTE[0] : state.background) ?? 0, fg = brightness(colour() ? state.accent : state.color) ?? 0;
  const share = Math.round((Math.min(bg, fg) / Math.max(bg, fg, 1)) * 100);
  contrast.dataset.state = share > MAX_DARK_SHARE * 100 ? 'bad' : 'ok';
  contrast.textContent = colour()
    ? `The targets are ${share}% as bright as the paper; the reader needs ${MAX_DARK_SHARE * 100}% or less. Every two colours are at least ${MIN_COLOR_DISTANCE} apart.`
    : `The darker colour is ${share}% as bright as the lighter one. The reader needs ${MAX_DARK_SHARE * 100}% or less.`;

  const parts = [['Circle Code'], ['Cells', colour() ? '4 colours' : 'B/W'], ['Level', state.level],
    ['Bytes', moving ? `${used}` : `${used}/${cap}`], ...(moving ? [['Frames', `${frames} at ${state.fps}/s`]] : []),
    ['Shape', state.shape], ['Inks', colour() ? `palette, targets ${state.accent}`.toUpperCase() : `${state.color} on ${state.background}`.toUpperCase()]];
  if (state.logo) parts.push(['Logo', `${Math.round(state.logoSize * 100)}%`]);
  $('slug').replaceChildren(...parts.map(([k, v]) => {
    const span = document.createElement('span');
    span.append(k);
    if (v !== undefined) { span.append(' '); span.append(Object.assign(document.createElement('b'), { textContent: v })); }
    return span;
  }));

  let blank = null;
  if (used > cap && state.animate) {
    blank = ['Too long even to animate', `${used} bytes; ${255} frames at level ${state.level} hold ${cap}. Try level L or four colours.`];
  } else if (used > cap) {
    const fits = Object.keys(LEVELS).filter(l => capacity(l, state.mode) >= used);
    const fitsColour = Object.keys(LEVELS).filter(l => capacity(l, 'color') >= used);
    blank = [`Too long for level ${state.level}`, fits.length
      ? `${used} bytes; level ${state.level} holds ${cap}. Level ${fits.join(' or ')} fits it.`
      : !colour() && fitsColour.length
        ? `${used} bytes; black and white holds at most ${capacity('L')}. Four colours at level ${fitsColour.join(' or ')} fit it.`
        : `${used} bytes; the most one code holds is ${capacity('L', 'color')}. Turn on Animate to split it across frames.`];
  } else if (problems.length) {
    blank = ['These colours will not read', sentence(problems[0])];
  }
  $('trim').dataset.state = blank ? 'blank' : 'ok';
  for (const id of ['download-svg', 'present']) $(id).disabled = !!blank;
  $('download-png').disabled = !!blank || moving;
  for (const id of ['download-stl', 'download-3mf']) {
    $(id).disabled = !!blank || moving;
    $(id).title = moving ? 'Animated codes cannot be printed' : '';
  }
  if (blank) {
    $('blank-title').textContent = blank[0];
    $('blank-text').textContent = blank[1];
    runId++;
    clearTimeout(timer);
    for (const p of prints) {
      p.dataset.state = ''; p.querySelector('.mark').textContent = ''; p.title = '';
      const c = p.querySelector('canvas'); c.getContext('2d').clearRect(0, 0, c.width, c.height);
    }
    setSignoff('fail', 'Not OK', `${blank[0]}. Nothing to check yet.`);
    return;
  }
  const svg = currentSvg();
  $('code').innerHTML = svg;
  $('code').setAttribute('aria-label', `Circle Code holding: ${state.message || 'an empty message'}`);
  schedulePressCheck(svg);
}
const sentence = s => s.charAt(0).toUpperCase() + s.slice(1) + (s.endsWith('.') ? '' : '.');

// ---------- Controls ----------
let typing = 0;                                        // animated previews are heavier, so wait for a pause
$('message').addEventListener('input', e => {
  state.message = e.target.value;
  clearTimeout(typing);
  if (state.animate) typing = setTimeout(render, 150); else render();
});
$('animate').addEventListener('change', e => { state.animate = e.target.checked; render(); });
$('fps').addEventListener('change', e => { state.fps = Number(e.target.value); render(); });
$('present').addEventListener('click', () => {
  $('present-code').innerHTML = currentSvg({ size: 1000 });
  $('present-view').showModal();
  $('present-view').requestFullscreen?.().catch(() => {});
});
$('present-view').addEventListener('close', () => {
  $('present-code').replaceChildren();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
for (const input of document.querySelectorAll('input[name="level"]'))
  input.addEventListener('change', e => { state.level = e.target.value; render(); });
for (const input of document.querySelectorAll('input[name="mode"]'))
  input.addEventListener('change', e => { state.mode = e.target.value; render(); });
for (const input of document.querySelectorAll('input[name="shape"]'))
  input.addEventListener('change', e => { state.shape = e.target.value; render(); });

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const long = hex => hex.length === 4 ? '#' + [...hex.slice(1)].map(c => c + c).join('') : hex;
function setInk(name, value, from) {
  const before = state.color;
  state[name] = value.toLowerCase();
  if (name === 'color' && state.accent === before) setInk('accent', value, null);
  if (from !== 'picker') $(name).value = long(state[name]);
  if (from !== 'text') $(`${name}-hex`).value = state[name];
}
for (const name of ['color', 'background', 'accent']) {
  $(name).addEventListener('input', e => { setInk(name, e.target.value, 'picker'); render(); });
  $(`${name}-hex`).addEventListener('input', e => {
    const v = e.target.value.trim(), hex = v.startsWith('#') ? v : `#${v}`;
    if (HEX.test(hex)) { setInk(name, hex, 'text'); render(); }
  });
  $(`${name}-hex`).addEventListener('blur', e => { e.target.value = state[name]; });
}
$('swap').addEventListener('click', () => {
  const { color, background, accent } = state;
  setInk('background', color);
  state.color = background; $('color').value = long(background); $('color-hex').value = background;
  const newAccent = accent === color ? background : accent;
  state.accent = newAccent; $('accent').value = long(newAccent); $('accent-hex').value = newAccent;
  render();
});

$('logo').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 2_000_000) { alertProblem('That image is over 2 MB. Choose a smaller one.'); e.target.value = ''; return; }
  const reader = new FileReader();
  reader.onload = () => {
    state.logo = reader.result;
    $('logo-thumb').replaceChildren(Object.assign(document.createElement('img'), { src: reader.result, alt: '' }));
    $('logo-remove').hidden = false;
    $('logo-size').disabled = false;
    render();
  };
  reader.onerror = () => alertProblem('That image could not be read. Try a PNG, JPEG or SVG file.');
  reader.readAsDataURL(file);
});
$('logo-remove').addEventListener('click', () => {
  state.logo = null; $('logo').value = '';
  $('logo-thumb').replaceChildren();
  $('logo-remove').hidden = true;
  $('logo-size').disabled = true;
  render();
});
$('logo-size').addEventListener('input', e => { state.logoSize = e.target.value / 100; render(); });
function alertProblem(text) {
  $('problems').replaceChildren(Object.assign(document.createElement('li'), { textContent: text }));
}

// ---------- Downloads ----------
const fileName = () => `circle-code-${colour() ? 'colour-' : ''}${animated() ? 'animated-' : ''}${state.level}`;
function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('download-svg').addEventListener('click', () => {
  save(new Blob([currentSvg({ size: 1000 })], { type: 'image/svg+xml' }), `${fileName()}.svg`);
});
function saveModel(make, extension, type) {
  try {
    const size = Number($('model-size').value);
    const model = make(state.message, { level: state.level, shape: state.shape, size, color: state.color, background: state.background });
    save(new Blob([model], { type }), `${fileName()}-${size}mm.${extension}`);
  } catch (e) {
    alertProblem(`The 3D model could not be made: ${e.message}.`);
  }
}
$('download-stl').addEventListener('click', () => saveModel(toStl, 'stl', 'model/stl'));
$('download-3mf').addEventListener('click', () => saveModel(to3mf, '3mf', 'model/3mf'));
$('download-png').addEventListener('click', async () => {
  const button = $('download-png'), size = Number($('png-size').value);
  button.disabled = true;
  try {
    const img = await loadSvg(toSvg(state.message, { ...options(), size }));
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    canvas.getContext('2d').drawImage(img, 0, 0, size, size);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    save(blob, `${fileName()}-${size}.png`);
  } catch (e) {
    alertProblem(`The PNG could not be made: ${e.message}. Try the SVG instead.`);
  } finally {
    button.disabled = false;
  }
});

render();
