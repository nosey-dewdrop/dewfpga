// where everything on the basys 3 sits, once for a wide screen and once for a phone, and the parts that never
// change: the plate, the chips, the connectors. board.js draws what moves.
import { box, centered, letters, picture, word } from './ascii-grid.js';

export const WIDE = {
  cols: 104, rows: 38,
  column: (i) => 7 + (15 - i) * 6, pitch: 6,
  led: 27, ledLabel: 28, sw: 29, swLabel: 35, slot: ['_____', '|   |', '|   |', '|   |', '|___|'], knob: '[#]',
  digits: { x: 12, y: 18, step: 8 }, segLabel: [25, 15], anLabel: [25, 26],
  buttons: { btnU: [80, 12], btnL: [70, 17], btnC: [80, 17], btnR: [90, 17], btnD: [80, 22] },
  sockets: [[24, 30], [44, 62], [68, 79]],
  clock: [36, 12], clockLabel: [36, 14], power: [15, 4], done: [93, 4],
};

export const NARROW = {
  cols: 67, rows: 38,
  column: (i) => 3 + (15 - i) * 4, pitch: 4,
  led: 27, ledLabel: 28, sw: 29, swLabel: 35, slot: [' _ ', '| |', '| |', '| |', '|_|'], knob: '#',
  digits: { x: 5, y: 18, step: 8 }, segLabel: [18, 15], anLabel: [18, 26],
  buttons: { btnU: [52, 11], btnL: [43, 16], btnC: [52, 16], btnR: [61, 16], btnD: [52, 21] },
  sockets: [[15, 21], [24, 41], [45, 53]],
  clock: [10, 11], clockLabel: [10, 13], power: [11, 4], done: [60, 4],
};

function plate(at, parent) {
  const right = at.cols - 1, bottom = at.rows - 1;
  const cells = [];
  const inSocket = (x) => at.sockets.some(([a, b]) => x >= a && x <= b);
  for (let x = 2; x < right - 1; x++) {
    cells.push([x, bottom, '_']);
    if (!inSocket(x)) cells.push([x, 1, '_']);
  }
  for (let y = 3; y < bottom; y++) cells.push([0, y, '|'], [right, y, '|']);
  cells.push([1, 2, '/'], [right - 1, 2, '\\'], [1, bottom, '\\'], [right - 1, bottom, '/']);
  letters(cells, 'b-dim', parent);
}

// legs down both sides of a chip
function legs(x0, y0, x1, y1) {
  const cells = [];
  for (let y = y0 + 1; y <= y1; y++) cells.push([x0 - 1, y, '-'], [x1 + 1, y, '-']);
  return cells;
}

function chip(parent, [x0, y0, x1, y1], lines) {
  const middle = (x0 + x1) / 2, top = Math.ceil((y0 + 1 + y1 - lines.length) / 2);
  letters(box(x0, y0, x1, y1), 'b-dim', parent);
  letters(legs(x0, y0, x1, y1), 'b-faint', parent);
  lines.forEach((line, i) => letters(centered(middle, top + i, line), 'b-name', parent));
}

function pmod(parent, x, y, name) {
  letters(box(x, y, x + 5, y + 7), 'b-dim', parent);
  const pins = [];
  for (let r = 1; r <= 6; r++) pins.push([x + 1, y + r, 'o'], [x + 4, y + r, 'o']);
  letters(pins, 'b-faint', parent);
  letters(centered(x + 2.5, y + 8, name), 'b-name', parent);
}

function fpga(parent, x0, y0, x1, y1) {
  letters(box(x0, y0, x1, y1), 'b-line', parent);
  letters(box(x0 + 2, y0 + 1, x1 - 2, y1 - 1), 'b-dim', parent);
  const cx = (x0 + x1) / 2, cy = Math.floor((y0 + y1) / 2);
  letters([...centered(cx, cy - 1, 'xilinx'), ...centered(cx, cy, 'artix-7'), ...centered(cx, cy + 1, 'xc7a35t')],
    'b-name', parent);
}

function vga(parent, x, w) {
  letters(box(x, 0, x + w, 5), 'b-line', parent);
  const pins = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5 - (r === 2); c++) pins.push([x + 3 + c * 3 + r % 2, 2 + r, 'o']);
  letters(pins, 'b-faint', parent);
  letters(centered(x + w / 2, 6, 'vga'), 'b-name', parent);
}

function usb(parent, x) {
  letters(box(x, 0, x + 6, 3), 'b-line', parent);
  letters(word(x + 2, 2, '[=]'), 'b-dim', parent);
  letters(centered(x + 3, 4, 'usb'), 'b-name', parent);
}

function powerSwitch(parent, x) {
  letters(box(x, 1, x + 6, 4), 'b-line', parent);
  letters(word(x + 2, 3, '[#]'), 'b-ink', parent);
  letters(centered(x + 3, 5, 'power'), 'b-name', parent);
}

function drawWide(s) {
  powerSwitch(s, 5);
  usb(s, 24);
  vga(s, 44, 18);
  letters([...box(68, 0, 79, 4), ...box(70, 1, 77, 3)], 'b-line', s);
  letters(centered(73.5, 5, 'usb host'), 'b-name', s);
  letters(box(83, 1, 88, 4), 'b-line', s);
  letters(centered(85.5, 5, 'prog'), 'b-name', s);
  letters(centered(85, 3, '(o)'), 'b-dim', s);
  letters(centered(93, 5, 'done'), 'b-name', s);
  chip(s, [17, 7, 28, 11], ['ft2232', 'usb']);
  chip(s, [69, 7, 77, 10], ['qspi']);
  fpga(s, 47, 8, 64, 18);
  letters(centered(55.5, 21, 'BASYS 3'), 'b-ink', s);
  pmod(s, 2, 7, 'jb');
  pmod(s, 2, 17, 'jxadc');
  pmod(s, 96, 7, 'ja');
  pmod(s, 96, 17, 'jc');
}

function drawNarrow(s) {
  powerSwitch(s, 3);
  usb(s, 15);
  vga(s, 24, 17);
  letters(box(45, 0, 53, 4), 'b-line', s);
  letters(centered(49, 5, 'usb host'), 'b-name', s);
  letters(centered(60, 5, 'done'), 'b-name', s);
  fpga(s, 20, 7, 38, 14);
  letters(centered(10, 8, 'BASYS 3'), 'b-ink', s);
}

export function drawStatic(at, parent) {
  plate(at, parent);
  (at === WIDE ? drawWide : drawNarrow)(parent);
  const { x, y, step } = at.digits;
  letters(box(x - 2, y - 2, x + 4 * step, y + 7), 'b-line', parent);
  letters(box(at.clock[0] - 5, at.clock[1] - 2, at.clock[0] + 5, at.clock[1] + 1), 'b-dim', parent);
  letters(centered(at.clock[0] + 1, at.clock[1], '100mhz'), 'b-name', parent);
}

// the seven strokes of a digit, a to g, then its point
export const STROKES = [
  picture(1, 0, ['____']), [[5, 1, '|'], [5, 2, '|'], [5, 3, '|']], [[5, 4, '|'], [5, 5, '|'], [5, 6, '|']],
  picture(1, 6, ['____']), [[0, 4, '|'], [0, 5, '|'], [0, 6, '|']], [[0, 1, '|'], [0, 2, '|'], [0, 3, '|']],
  picture(1, 3, ['____']), [[6, 6, '.']],
];
