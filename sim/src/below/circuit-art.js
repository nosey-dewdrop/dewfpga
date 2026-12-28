// the drawings under the workspace: a circuit as code, as gates and on the board. the three stand side by side on
// one height of ROWS rows, a phone shows each on its own without the empty rows (CROP).
import { box, centered, CH, CW, el, hitArea, letters, picture, word } from '../sim/ascii-grid.js';
import { drawStatic, NARROW, STROKES } from '../sim/board-art.js';

export const ROWS = 38;
export const COLS = { code: 34, gates: 56, board: NARROW.cols };
export const CROP = { code: [6, 27], gates: [7, 29], board: [0, ROWS] };
export const DROP = 2; // code and gates sit this many rows lower, so they face the middle of the board
const ENTRY = 16; // the row the led wire leaves the gates in

// a line is a list of [text, class]; a third entry names the part of the circuit the word belongs to
const DESIGN = [
  [['module', 'key'], [' top(']],
  [['  input', 'key'], ['  logic [15:0] '], ['sw', 'sw', 'sw'], [',']],
  [['  input', 'key'], ['  logic        '], ['btnC', 'btn', 'btn'], [',']],
  [['  output', 'key'], [' logic [15:0] '], ['led', 'led', 'led']],
  [[');']],
  [
    ['  assign', 'key'],
    [' '],
    ['led', 'led', 'led'],
    [' = '],
    ['btnC', 'btn', 'btn'],
    [' '],
    ['?', 'mux', 'mux'],
    [' '],
    ['~', 'not', 'not'],
    ['sw', 'sw', 'sw'],
    [' '],
    [':', 'mux', 'mux'],
    [' '],
    ['sw', 'sw', 'sw'],
    [';'],
  ],
  [['endmodule', 'key']],
];
const PINS = [
  ['V17', 'sw[0]'],
  ['V16', 'sw[1]'],
  ['R2', 'sw[15]'],
  ['U18', 'btnC'],
  ['U16', 'led[0]'],
  ['E19', 'led[1]'],
  ['L1', 'led[15]'],
];
const part = (name, parent) => el('g', { class: 'part', 'data-part': name }, parent);

export function drawCode(svg) {
  letters(word(1, 7, 'design.sv'), 'name', svg);
  DESIGN.forEach((line, j) => {
    let x = 1;
    for (const [text, cls = 'plain', name] of line) {
      const home = name ? part(name, svg) : svg;
      if (name) hitArea(x, 9 + j, text.length, 1, home);
      letters(word(x, 9 + j, text), name ? `tone-${cls}` : cls, home);
      x += text.length;
    }
  });
  letters(word(1, 18, 'basys3.xdc'), 'name', svg);
  return PINS.map(([pin, port], j) => {
    const line = el('g', { class: 'pin' }, svg);
    letters(word(1, 20 + j, pin), 'plain', line);
    letters(word(7, 20 + j, port), `tone-${port.replace(/\[.*|C$/g, '')}`, line);
    return line;
  });
}

const run = (from, to, y) => word(from, y, '_'.repeat(to - from + 1));
const fall = (x, from, to) => Array.from({ length: to - from + 1 }, (_, i) => [x, from + i, '|']);
const slant = (x, y, n, step, letter) => Array.from({ length: n }, (_, i) => [x + step * i, y + i, letter]);

export function drawGates(svg) {
  const sw = part('sw', svg),
    not = part('not', svg),
    mux = part('mux', svg),
    btn = part('btn', svg);
  const led = part('led', svg);
  hitArea(0, 10, 40, 2, sw);
  letters([...run(0, 39, 11), ...fall(10, 12, 17), ...run(11, 14, 17)], 'tone-sw', sw);
  letters(word(0, 10, 'sw[15:0]'), 'name', sw);

  hitArea(15, 13, 25, 10, not);
  letters(
    [
      ...fall(15, 14, 20),
      ...slant(16, 14, 3, 1, '\\'),
      ...slant(18, 18, 3, -1, '/'),
      [19, 17, '>'],
      [20, 17, 'o'],
      ...run(21, 39, 17),
    ],
    'tone-not',
    not,
  );
  letters(word(16, 22, 'not'), 'name', not);

  hitArea(40, 8, 8, 17, mux);
  letters(
    [...fall(40, 9, 24), ...slant(41, 9, 6, 1, '\\'), ...slant(46, 19, 6, -1, '/'), ...fall(47, 15, 18)],
    'tone-mux',
    mux,
  );
  letters([...word(41, 11, '0'), ...word(41, 17, '1'), ...word(42, 14, 'mux')], 'name', mux);

  hitArea(0, 25, 44, 3, btn);
  letters([...run(0, 42, 27), ...fall(43, 23, 27)], 'tone-btn', btn);
  letters(word(0, 26, 'btnC'), 'name', btn);

  hitArea(48, 14, 8, 3, led);
  letters(run(48, 55, ENTRY), 'tone-led', led);
  letters(word(50, 14, 'led'), 'name', led);
  return {
    sw: letters(word(14, 10, '0'.repeat(16)), 'plain', sw),
    not: letters(word(23, 16, '1'.repeat(16)), 'plain', not),
    btn: letters(word(14, 26, '0'), 'plain', btn),
  };
}

function drawControls(at, parent) {
  const { x, y, step } = at.digits;
  for (let d = 0; d < 4; d++) {
    letters(
      STROKES.flat().map(([cx, cy, ch]) => [x + d * step + cx, y - 1 + cy, ch]),
      'digit',
      parent,
    );
  }
  let cap;
  for (const [name, [bx, by]] of Object.entries(at.buttons)) {
    const home = name === 'btnC' ? part('btn', parent) : parent;
    if (name === 'btnC') hitArea(bx - 4, by, 9, 4, home);
    letters(box(bx - 3, by, bx + 3, by + 2), 'line', home);
    const top = letters(word(bx - 1, by + 1, '(o)'), 'cap', home);
    if (name === 'btnC') cap = top;
    letters(centered(bx, by + 3, name), 'name', home);
  }
  const leds = part('led', parent),
    switches = part('sw', parent);
  hitArea(at.column(15) - 2, at.led, 64, 2, leds);
  hitArea(at.column(15) - 2, at.sw, 64, 6, switches);
  const lamps = [],
    knobs = [];
  for (let i = 0; i < 16; i++) {
    const c = at.column(i);
    lamps.push(letters(word(c - 1, at.led, '(.)'), 'lamp', leds));
    letters(picture(c - 1, at.sw, at.slot), 'line', switches);
    knobs.push(letters([[c, at.sw + 3, at.knob]], 'knob', switches));
    letters(centered(c, at.sw + 5, String(i)), 'name', switches);
  }
  return { lamps, knobs, cap };
}

// the board stands faintly from the start, the bright one over it opens from the wire inwards
export function drawBoard(svg) {
  const ghost = el('g', { class: 'ghost' }, svg);
  drawStatic(NARROW, ghost);
  const clip = el('clipPath', { id: 'board-open' }, svg);
  const circle = el('circle', { cx: 0, cy: (ENTRY + DROP + 1) * CH, r: 0 }, clip);
  const bright = el('g', { 'clip-path': 'url(#board-open)' }, svg);
  drawStatic(NARROW, bright);
  const [clockX, clockY] = NARROW.clock;
  letters(
    [
      [...NARROW.power, '*'],
      [...NARROW.done, '*'],
      [clockX - 4, clockY, '*'],
    ],
    'tone-led',
    bright,
  );
  const controls = drawControls(NARROW, bright);
  return { ...controls, open: (k) => circle.setAttribute('r', Math.round(k * Math.hypot(COLS.board * CW, 22 * CH))) };
}
