// a grid of letters inside an svg. every letter gets its own x and y, so the drawing holds together in any
// monospace font. one cell is CW x CH svg units, the proportion the home page draws in.
export const NS = 'http://www.w3.org/2000/svg';
export const CW = 10;
export const CH = 19;
const BASELINE = 0.78;

export function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (parent) parent.appendChild(node);
  return node;
}

const place = (cells, axis) =>
  cells.map((c) => (axis === 'x' ? c[0] * CW : (c[1] + BASELINE) * CH).toFixed(1)).join(' ');

// cells: [[column, row, letter], ...] become one text element
export function letters(cells, cls, parent) {
  const drawn = cells.filter((c) => c[2] !== ' ');
  const node = el('text', { x: place(drawn, 'x'), y: place(drawn, 'y'), class: cls }, parent);
  node.textContent = drawn.map((c) => c[2]).join('');
  return node;
}

export const word = (x, y, str) => [...str].map((ch, i) => [x + i, y, ch]);
export const centered = (cx, y, str) => word(Math.round(cx - (str.length - 1) / 2), y, str);
export const picture = (x, y, rows) => rows.flatMap((row, j) => word(x, y + j, row));

// a box of underscores and bars. y0 is the row its lid is drawn in
export function box(x0, y0, x1, y1) {
  const cells = [];
  for (let x = x0 + 1; x < x1; x++) cells.push([x, y0, '_'], [x, y1, '_']);
  for (let y = y0 + 1; y <= y1; y++) cells.push([x0, y, '|'], [x1, y, '|']);
  return cells;
}

// a transparent rectangle that takes the pointer for the letters under it
export function hitArea(x, y, w, h, parent) {
  return el('rect', { x: x * CW, y: y * CH, width: w * CW, height: h * CH, class: 'b-hit' }, parent);
}
