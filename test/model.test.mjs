// 3D models: closed shells facing outward, the right size, and a top view that reads back.
import assert from 'node:assert';
import sharp from 'sharp';
import { read, toStl, to3mf, encodeCells, modelMeshes, crc32 } from '../src/index.js';
import { packMessage } from '../src/data.js';

// Every edge is used once in each direction: the shells are closed and consistently wound.
function checkClosed(mesh, name) {
  const edges = new Set();
  for (const [a, b, c] of mesh.triangles) for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    assert.ok(!edges.has(`${p} ${q}`), `${name}: edge ${p}-${q} is used twice the same way`);
    edges.add(`${p} ${q}`);
  }
  for (const e of edges) assert.ok(edges.has(e.split(' ').reverse().join(' ')), `${name}: edge ${e} has no partner, so a shell is open`);
}
// Volume of each shell (shells share no vertices). Positive when the triangles face outward.
function shellVolumes(mesh) {
  const parent = mesh.vertices.map((_, i) => i), find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const [a, b, c] of mesh.triangles) { parent[find(b)] = find(a); parent[find(c)] = find(a); }
  const volume = new Map();
  for (const t of mesh.triangles) {
    const [a, b, c] = t.map(i => mesh.vertices[i]);
    const v = (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    volume.set(find(t[0]), (volume.get(find(t[0])) ?? 0) + v);
  }
  return [...volume.values()];
}
// The top faces of the marks, drawn as seen from above, back in picture coordinates.
async function topView(mesh, size, top) {
  const k = size / 880, pt = ([x, y]) => `${(x / k + 60).toFixed(3)} ${(940 - y / k).toFixed(3)}`;
  let d = '';
  for (const t of mesh.triangles) {
    const v = t.map(i => mesh.vertices[i]);
    if (v.every(p => Math.abs(p[2] - top) < 1e-9)) d += `M${pt(v[0])}L${pt(v[1])}L${pt(v[2])}Z`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="60 60 880 880"><rect x="60" y="60" width="880" height="880" fill="#fff"/>` +
    `<path d="${d}" fill="#000" stroke="#000" stroke-width="0.6"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).rotate(25, { background: '#999' }).flatten({ background: '#999' })
    .extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  return [data, info.width, info.height];
}

const message = 'https://example.com/printed/0042';
for (const shape of ['arc', 'segment', 'dot', 'rounded']) {
  const size = 50, base = 2, raise = 1;
  const cells = encodeCells(packMessage(message, 'M'), 'M');
  const meshes = modelMeshes(cells, { size, base, raise, shape });
  for (const [name, mesh] of Object.entries(meshes)) {
    checkClosed(mesh, `${shape} ${name}`);
    for (const v of shellVolumes(mesh)) assert.ok(v > 0, `${shape} ${name}: a shell faces inward`);
    for (const [x, y, z] of mesh.vertices) assert.ok(x >= -1e-9 && y >= -1e-9 && x <= size + 1e-9 && y <= size + 1e-9 && z >= 0 && z <= base + raise + 1e-9);
  }
  assert.ok(Math.abs(shellVolumes(meshes.base)[0] - size * size * base) < 1e-6, 'the plate is size x size x base');
  const found = read(...await topView(meshes.marks, size, base + raise));
  assert.ok(found, `${shape}: the top view of the model did not read`);
  assert.equal(new TextDecoder().decode(found.bytes), message, `${shape}: the top view read wrong, so the model is mirrored or broken`);
  const shells = shellVolumes(meshes.marks).length;
  console.log(`${shape}: ${meshes.marks.triangles.length + meshes.base.triangles.length} triangles, ${shells} raised parts, closed, top view reads`);
}

// STL: header, triangle count and size agree.
const stl = toStl(message, { size: 60 }), view = new DataView(stl.buffer);
const count = view.getUint32(80, true);
assert.equal(stl.length, 84 + 50 * count);
let maxZ = 0;
for (let i = 0; i < count; i++) for (let v = 0; v < 3; v++) maxZ = Math.max(maxZ, view.getFloat32(84 + 50 * i + 12 + 12 * v + 8, true));
assert.ok(Math.abs(maxZ - 3) < 1e-5, 'default height is 2 mm base and 1 mm marks');

// 3MF: a zip holding the three expected files, with correct checksums, and two coloured parts.
const file = to3mf(message, { color: '#202020' }), zipView = new DataView(file.buffer), names = [];
for (let at = 0; zipView.getUint32(at, true) === 0x04034b50;) {
  const size = zipView.getUint32(at + 18, true), nameLength = zipView.getUint16(at + 26, true);
  const name = new TextDecoder().decode(file.subarray(at + 30, at + 30 + nameLength));
  const data = file.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
  assert.equal(crc32(data), zipView.getUint32(at + 14, true), `${name}: bad checksum`);
  if (name === '3D/3dmodel.model') {
    const xml = new TextDecoder().decode(data);
    assert.ok(xml.includes('displaycolor="#202020"') && xml.includes('<component objectid="2"/>') && xml.includes('<component objectid="3"/>'));
  }
  names.push(name);
  at += 30 + nameLength + size;
}
assert.deepEqual(names, ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);

// Refused: colour codes, too small, bad sizes.
assert.throws(() => modelMeshes(encodeCells(packMessage('x', 'M', 'color'), 'M', 'color')), /black and white only/);
assert.throws(() => toStl('x', { size: 20 }), /size must be from 30/);
assert.throws(() => toStl('x', { raise: 0 }), /more than 0/);
console.log('model checks passed: closed shells, outward faces, plate size, readable top view, STL and 3MF files');
