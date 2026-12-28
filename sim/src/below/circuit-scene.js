// how the code reaches the board, drawn by the hand that scrolls: every frame depends only on how far the page has
// been scrolled, so it stands still with the hand and runs back on the way up.
import { CH, CW, el } from '../sim/ascii-grid.js';
import { COLS, CROP, DROP, drawBoard, drawCode, drawGates, ROWS } from './circuit-art.js';

const VALUE = 0b1010_0110_0011_0101;
const WIDTH = 16;
const narrow = matchMedia('(max-width: 900px)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const span = (p, from, to) => Math.max(0, Math.min(1, (p - from) / (to - from)));
const bits = (value) => (value & 0xffff).toString(2).padStart(WIDTH, '0');

export function wireScene(root) {
  const svgs = Object.fromEntries(Object.keys(COLS).map((k) => [k, root.querySelector(`[data-draw="${k}"]`)]));
  const pins = drawCode(svgs.code);
  const front = el('rect', { x: 0, y: 0, width: 0, height: ROWS * CH }, el('clipPath', { id: 'front' }, svgs.gates));
  const gates = drawGates(el('g', { 'clip-path': 'url(#front)' }, svgs.gates));
  const board = drawBoard(svgs.board);
  const words = [...svgs.code.querySelectorAll('.part')];
  // the column at which the drawing reaches a part, its words in the code take their colour there
  const reach = { sw: 1, btn: 1, not: 15, mux: 40, led: 48 };

  function size() {
    for (const [name, svg] of Object.entries(svgs)) {
      const [top, bottom] = narrow.matches ? CROP[name] : name === 'board' ? [0, ROWS] : [-DROP, ROWS - DROP];
      const cols = narrow.matches && name === 'code' ? COLS.gates : COLS[name];
      svg.setAttribute('viewBox', `0 ${top * CH} ${cols * CW} ${(bottom - top + 0.3) * CH}`);
    }
  }

  function show(gateK, boardK, runK) {
    const column = gateK * COLS.gates;
    front.setAttribute('width', (column * CW).toFixed(1));
    words.forEach((node) => node.classList.toggle('lit', column >= reach[node.dataset.part]));
    pins.forEach((node, i) => node.classList.toggle('lit', boardK > i / pins.length));
    board.open(boardK);

    const flipped = Math.round(span(runK, 0, 0.7) * WIDTH);
    const sw = VALUE & (2 ** flipped - 1);
    const pressed = runK > 0.85;
    const led = pressed ? ~sw : sw;
    gates.sw.textContent = bits(sw);
    gates.not.textContent = bits(~sw);
    gates.btn.textContent = pressed ? '1' : '0';
    board.cap.textContent = pressed ? '(@)' : '(o)';
    board.cap.classList.toggle('on', pressed);
    for (let i = 0; i < WIDTH; i++) {
      const lit = !!((led >> i) & 1) && runK > 0;
      board.lamps[i].textContent = lit ? '(@)' : '(.)';
      board.lamps[i].classList.toggle('on', lit);
      board.knobs[i].classList.toggle('on', !!((sw >> i) & 1));
    }
  }

  // how far an element has come up the window: 0 at its lower edge, 1 when its middle stands in the middle
  const risen = (node) => {
    const r = node.getBoundingClientRect();
    return span(innerHeight - (r.top + r.height / 2), 0, innerHeight / 2);
  };
  let last = '';
  function frame() {
    waiting = false;
    const r = root.getBoundingClientRect();
    if (r.top > innerHeight || r.bottom < 0) return;
    let state;
    if (still.matches) state = [1, 1, 1];
    else if (narrow.matches) {
      const up = risen(svgs.board);
      state = [span(risen(svgs.gates), 0.1, 0.9), span(up, 0, 0.6), span(up, 0.6, 1)];
    } else {
      const p = (innerHeight * 0.55 - r.top) / (r.height - innerHeight * 0.45);
      state = [span(p, 0, 0.42), span(p, 0.4, 0.62), span(p, 0.56, 0.93)];
    }
    const key = state.map((k) => k.toFixed(3)).join();
    if (key !== last) show(...state);
    last = key;
  }
  let waiting = false;
  const later = () => {
    if (!waiting) requestAnimationFrame(frame);
    waiting = true;
  };

  // a word of the code and its gate, switch or led answer the pointer together
  const point = (e) => {
    const name = e.target.closest?.('.part')?.dataset.part || '';
    if (root.dataset.at !== name) root.dataset.at = name;
  };
  root.addEventListener('pointerover', point);
  root.addEventListener('pointerleave', () => {
    root.dataset.at = '';
  });

  size();
  show(0, 0, 0);
  later();
  addEventListener('scroll', later, { passive: true });
  addEventListener('resize', later);
  narrow.addEventListener('change', () => {
    size();
    later();
  });
  still.addEventListener('change', later);
}
