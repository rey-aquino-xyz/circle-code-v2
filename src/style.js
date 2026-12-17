// Checks that a colour scheme can still be read. Colours are hex: #rgb or #rrggbb.

// Brightness the way the reader sees it (0 to 255).
export function brightness(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// The darker colour must be at most this share of the lighter one. Cameras lose contrast,
// and the reader still copes when they keep about half of it.
export const MAX_DARK_SHARE = 0.5;

export const SHAPES = ['arc', 'segment', 'dot', 'rounded'];

// Colour codes: every two colours of the palette must be at least this far apart in RGB (0 to 255 each).
export const MIN_COLOR_DISTANCE = 150;

function rgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}

// Returns a list of problems; empty means the style is fine.
// A light code on a dark background is allowed: the reader tries both ways round.
// Colour codes (palette given) are always dark targets on the palette's first colour, the paper.
export function checkStyle({ color = '#000', background = '#fff', accent = color, shape = 'arc', logoSize = 0.8, palette } = {}) {
  if (palette) return checkPalette(palette, accent, shape, logoSize);
  const problems = [], bg = brightness(background);
  if (bg === null) problems.push(`background must be a hex colour such as #ffffff, not ${background}`);
  for (const [name, value] of [['color', color], ['accent', accent]]) {
    const fg = brightness(value);
    if (fg === null) { problems.push(`${name} must be a hex colour such as #000000, not ${value}`); continue; }
    if (bg === null) continue;
    const dark = Math.min(fg, bg), light = Math.max(fg, bg);
    if (dark > light * MAX_DARK_SHARE)
      problems.push(`${name} ${value} and background ${background} are too close in brightness to read reliably`);
  }
  if (bg !== null) {
    const fgs = [color, accent].map(brightness).filter(v => v !== null);
    if (fgs.some(v => v < bg) && fgs.some(v => v > bg)) problems.push('color and accent must both be darker, or both lighter, than the background');
  }
  if (!SHAPES.includes(shape)) problems.push(`shape must be one of ${SHAPES.join(', ')}`);
  if (!(logoSize > 0 && logoSize <= 1)) problems.push('logoSize must be more than 0 and at most 1');
  return problems;
}

function checkPalette(palette, accent, shape, logoSize) {
  if (!Array.isArray(palette) || palette.length !== 4) return ['palette must be 4 hex colours: paper, two colours, ink'];
  const problems = [], colors = palette.map(rgb);
  palette.forEach((value, i) => { if (!colors[i]) problems.push(`palette colour ${i + 1} must be a hex colour, not ${value}`); });
  if (problems.length) return problems;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++)
    if (Math.hypot(...colors[i].map((v, k) => v - colors[j][k])) < MIN_COLOR_DISTANCE)
      problems.push(`palette colours ${palette[i]} and ${palette[j]} are too alike to tell apart reliably`);
  const paper = brightness(palette[0]), ink = brightness(accent ?? palette[3]);
  if (palette.some(c => brightness(c) > paper)) problems.push(`the paper, ${palette[0]}, must be the lightest palette colour`);
  if (ink === null) problems.push(`accent must be a hex colour such as #000000, not ${accent}`);
  else if (ink > paper * MAX_DARK_SHARE) problems.push(`the targets, ${accent ?? palette[3]}, must be at most half as bright as the paper`);
  if (!SHAPES.includes(shape)) problems.push(`shape must be one of ${SHAPES.join(', ')}`);
  if (!(logoSize > 0 && logoSize <= 1)) problems.push('logoSize must be more than 0 and at most 1');
  return problems;
}
