// 3D-printable models: the dark marks of a black and white code raised on a light base plate.
// Print the base in a light filament and the marks in a dark one. See FORMAT.md, section 8.
import { CELLS, RING_CELLS, CENTER, RING_WIDTH, TARGET, TARGET_OFFSET } from './layout.js';
import { encodeCells } from './encode.js';
import { packMessage } from './data.js';
import { crc32 } from './frames.js';
import { SHAPES } from './style.js';

const VIEW = 60, SPAN = 880;                      // the code's square on the 1000 x 1000 canvas
const TOLERANCE = 0.01;                           // mm: how far a straight piece of an arc may stray from the curve
export const MIN_MODEL_SIZE = 30;                 // mm: smaller, and the rings get thinner than a 0.8 mm line

// A triangle mesh made of closed shells. Each shell has its own vertices, so shells that touch
// never share an edge, and every edge of the mesh belongs to exactly two triangles.
class Mesh {
  constructor() { this.vertices = []; this.triangles = []; }
  layer(points, z) { const at = this.vertices.length; for (const [x, y] of points) this.vertices.push([x, y, z]); return at; }
  tri(a, b, c) { this.triangles.push([a, b, c]); }
  // A wall under the edge from vertex a to vertex b (bottom indices; top ones at at + offset), facing right of a -> b.
  wall(a, b, ta, tb) { this.tri(a, b, tb); this.tri(a, tb, ta); }

  // A convex polygon (model x, y in mm, counter-clockwise seen from above), raised from z0 to z1.
  prism(points, z0, z1) {
    const n = points.length, b = this.layer(points, z0), t = this.layer(points, z1);
    for (let i = 1; i < n - 1; i++) { this.tri(t, t + i, t + i + 1); this.tri(b, b + i + 1, b + i); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.wall(b + i, b + j, t + i, t + j); }
  }

  // The band between two lines of points paired one to one, both running counter-clockwise round
  // the centre: an arc of a ring, or (closed) a whole ring.
  band(outer, inner, z0, z1, closed = false) {
    const n = outer.length, ob = this.layer(outer, z0), ot = this.layer(outer, z1);
    const ib = this.layer(inner, z0), it = this.layer(inner, z1);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      this.tri(ot + i, ot + j, it + j); this.tri(ot + i, it + j, it + i);
      this.tri(ob + i, ib + j, ob + j); this.tri(ob + i, ib + i, ib + j);
      this.wall(ob + i, ob + j, ot + i, ot + j);
      this.wall(ib + j, ib + i, it + j, it + i);
    }
    if (!closed) {
      this.wall(ob + n - 1, ib + n - 1, ot + n - 1, it + n - 1);
      this.wall(ib, ob, it, ot);
    }
  }
}

// Canvas units to model millimetres. y is turned over so the model, seen from above, looks like the picture.
const toModel = (k, x, y) => [(x - VIEW) * k, (VIEW + SPAN - y) * k];
const polar = (k, r, a, cx = CENTER, cy = CENTER) => toModel(k, cx + r * Math.cos(a), cy + r * Math.sin(a));
// Pieces needed for an arc of radius r (canvas units) through angle a, at most TOLERANCE off the curve.
const pieces = (k, r, a) => Math.max(1, Math.ceil(Math.abs(a) / Math.min(Math.PI / 8, 2 * Math.acos(Math.max(-1, 1 - TOLERANCE / (k * r))))));
const arc = (k, r, a0, a1, cx, cy, n = pieces(k, r, a1 - a0)) =>
  Array.from({ length: n + 1 }, (_, i) => polar(k, r, a0 + ((a1 - a0) * i) / n, cx, cy));
// Picture angles turn clockwise on screen, and still clockwise seen from above once y is turned over,
// so lines run from the larger picture angle to the smaller one to come out counter-clockwise.
const disc = (k, cx, cy, r, n) => arc(k, r, 2 * Math.PI, 0, cx, cy, n).slice(1);
// Half a disc on the radial line through (r, a): dir = 1 on the side of larger angles, -1 on the other.
const cap = (k, r, a, half, dir) => {
  const t0 = dir > 0 ? a : a - Math.PI;
  return arc(k, half, t0 + Math.PI, t0, CENTER + r * Math.cos(a), CENTER + r * Math.sin(a));
};

// Runs of dark cells in one ring: [first cell, last cell] in ring order (last may pass the end),
// or 'all' when every cell is dark.
function runs(cells, start, count) {
  const dark = k => cells[start + (k % count)];
  let first = 0;
  while (first < count && dark(first)) first++;
  if (first === count) return 'all';
  const list = [];
  for (let k = first + 1; k <= first + count; k++) {
    if (!dark(k)) continue;
    let end = k;
    while (end + 1 < first + count && dark(end + 1)) end++;
    list.push([k, end]);
    k = end;
  }
  return list;
}

// The marks as a mesh, from z0 to z1. cells: from encodeCells, black and white only.
function marks(mesh, cells, shape, k, z0, z1) {
  const put = pts => mesh.prism(pts, z0, z1);
  // Both edges of a band get the pieces the outer one needs, so their points pair up.
  const sector = (r0, r1, a0, a1) => {
    const n = pieces(k, r1, a1 - a0);
    mesh.band(arc(k, r1, a1, a0, CENTER, CENTER, n), arc(k, r0, a1, a0, CENTER, CENTER, n), z0, z1);
  };
  const ring = (r0, r1, cx = CENTER, cy = CENTER) => {
    const n = Math.max(12, pieces(k, r1, 2 * Math.PI));
    mesh.band(disc(k, cx, cy, r1, n), disc(k, cx, cy, r0, n), z0, z1, true);
  };
  for (const { r, start, count } of RING_CELLS) {
    const angle = c => (2 * Math.PI * c) / count;
    if (shape === 'dot') {
      for (let c = 0; c < count; c++) if (cells[start + c]) {
        const a = (angle(c) + angle(c + 1)) / 2;
        put(disc(k, CENTER + r * Math.cos(a), CENTER + r * Math.sin(a), 9));
      }
    } else if (shape === 'segment') {
      for (let c = 0; c < count; c++) if (cells[start + c])
        sector(r - RING_WIDTH / 2 + 2, r + RING_WIDTH / 2 - 2, angle(c) + 2 / r, angle(c + 1) - 2 / r);
    } else {
      const half = shape === 'rounded' ? 9 : RING_WIDTH / 2, found = runs(cells, start, count);
      if (found === 'all') { ring(r - half, r + half); continue; }
      for (const [first, last] of found) {
        if (shape === 'arc') { sector(r - half, r + half, angle(first), angle(last + 1)); continue; }
        const a0 = angle(first) + half / r, a1 = angle(last + 1) - half / r;   // as the SVG's round caps
        sector(r - half, r + half, a0, a1);
        put(cap(k, r, a0, half, -1));
        put(cap(k, r, a1, half, 1));
      }
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const cx = CENTER + sx * TARGET_OFFSET, cy = CENTER + sy * TARGET_OFFSET;
    ring(TARGET.gap, TARGET.outer, cx, cy);
    put(disc(k, cx, cy, TARGET.dot));
  }
}

// options: size (plate side in mm, default 50), base (plate thickness, default 2), raise (mark height, default 1),
// shape. Returns { base, marks } meshes in millimetres; the plate's corner is at the origin.
export function modelMeshes(cells, options = {}) {
  const { size = 50, base = 2, raise = 1, shape = 'arc' } = options;
  if (cells.some(v => v > 1)) throw new RangeError('3D models are black and white only');
  if (!(size >= MIN_MODEL_SIZE && size <= 1000)) throw new RangeError(`size must be from ${MIN_MODEL_SIZE} to 1000 mm`);
  if (!(base > 0 && raise > 0 && base <= 50 && raise <= 50)) throw new RangeError('base and raise must be more than 0 and at most 50 mm');
  if (!SHAPES.includes(shape)) throw new RangeError(`shape must be one of ${SHAPES.join(', ')}`);
  const k = size / SPAN, plate = new Mesh(), top = new Mesh();
  plate.prism([[0, 0], [size, 0], [size, size], [0, size]], 0, base);
  marks(top, cells, shape, k, base, base + raise);
  return { base: plate, marks: top };
}

const modelCells = (message, options) => encodeCells(packMessage(message, options.level ?? 'M'), options.level ?? 'M');

// Binary STL of the whole model (plate and marks). Returns a Uint8Array.
export function toStl(message, options = {}) {
  const { base, marks: top } = modelMeshes(modelCells(message, options), options);
  const count = base.triangles.length + top.triangles.length, out = new DataView(new ArrayBuffer(84 + 50 * count));
  const title = 'Circle Code 3D model, millimetres';
  for (let i = 0; i < title.length; i++) out.setUint8(i, title.charCodeAt(i));
  out.setUint32(80, count, true);
  let at = 84;
  for (const mesh of [base, top]) for (const t of mesh.triangles) {
    const [a, b, c] = t.map(i => mesh.vertices[i]);
    const u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => c[i] - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    for (const value of [...n.map(x => x / len), ...a, ...b, ...c]) { out.setFloat32(at, value, true); at += 4; }
    at += 2;
  }
  return new Uint8Array(out.buffer);
}

// 3MF (a zip file) with the plate and the marks as two parts of one object, coloured light and dark,
// so a printer with two filaments prints them in two colours. Returns a Uint8Array.
export function to3mf(message, options = {}) {
  const { base, marks: top } = modelMeshes(modelCells(message, options), options);
  const { color = '#141414', background = '#ffffff' } = options;
  const hex = c => /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : '#000000';
  const num = x => +x.toFixed(4);
  const mesh = (m, id, name, index) => `<object id="${id}" name="${name}" type="model" pid="1" pindex="${index}"><mesh><vertices>` +
    m.vertices.map(([x, y, z]) => `<vertex x="${num(x)}" y="${num(y)}" z="${num(z)}"/>`).join('') + '</vertices><triangles>' +
    m.triangles.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('') + '</triangles></mesh></object>';
  const model = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    '<metadata name="Title">Circle Code</metadata><resources>' +
    `<basematerials id="1"><base name="Base" displaycolor="${hex(background)}"/><base name="Marks" displaycolor="${hex(color)}"/></basematerials>` +
    mesh(base, 2, 'Base', 0) + mesh(top, 3, 'Marks', 1) +
    '<object id="4" name="Circle Code" type="model"><components><component objectid="2"/><component objectid="3"/></components></object>' +
    '</resources><build><item objectid="4"/></build></model>';
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model],
  ]);
}

// A zip file with no compression: files is [[name, text], ...].
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(8, 0, true);
    head.setUint32(14, crc, true); head.setUint32(18, data.length, true); head.setUint32(22, data.length, true);
    head.setUint16(26, n.length, true);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); dir.setUint16(6, 20, true);
    dir.setUint32(16, crc, true); dir.setUint32(20, data.length, true); dir.setUint32(24, data.length, true);
    dir.setUint16(28, n.length, true); dir.setUint32(42, offset, true);
    parts.push(new Uint8Array(head.buffer), n, data);
    central.push(new Uint8Array(dir.buffer), n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}
