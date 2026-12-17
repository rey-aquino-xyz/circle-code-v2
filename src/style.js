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

// Returns a list of problems; empty means the style is fine.
// A light code on a dark background is allowed: the reader tries both ways round.
export function checkStyle({ color = '#000', background = '#fff', accent = color, shape = 'arc', logoSize = 0.8 } = {}) {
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
