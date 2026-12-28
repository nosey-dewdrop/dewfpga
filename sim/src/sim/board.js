// the basys3 rev c, drawn in letters like the home page, straight from above. board-art.js holds the drawing.
// inputs come from clicks, outputs get painted. class names are the api the page and tests use.
// every led, switch and pushbutton is one <g> with a transparent hit rectangle (artwork unchanged), a tabindex,
// and an aria label; pointer capture + focus-loss release keep a pushbutton momentary, no matter where the
// pointer or the focus goes. hover/focus prints the bound port name, bit and pin, and tells onHover so the
// code can light up; setHighlight does the reverse (code -> board).
import { box, centered, CH, CW, el, hitArea, letters, word } from './ascii-grid.js';
import { drawStatic, NARROW, STROKES, WIDE } from './board-art.js';
import { groupPorts } from './port-labels.js';

const BTN = WIDE.buttons;
const LAMP = { on: '(@)', x: '(?)', off: '(.)' };
const shift = (rows) => `translateY(${rows * CH}px)`;
const phone = window.matchMedia('(max-width:760px)');
// silkscreen names of the things a port can be wired to (for the tooltip when nothing is bound)
const SILK = { led: (i) => `LD${i}`, sw: (i) => `SW${i}`, btnU: () => 'BTNU', btnD: () => 'BTND', btnL: () => 'BTNL', btnR: () => 'BTNR', btnC: () => 'BTNC' };

export class Board {
  constructor(svg, onInput) {
    this.svg = svg;
    this.onInput = onInput;
    this.state = { sw: new Array(16).fill(0), btn: { btnU: 0, btnD: 0, btnL: 0, btnR: 0, btnC: 0 } };
    this.led = new Array(16).fill(0);
    this.digits = [0, 0, 0, 0];
    this.map = null;            // the last binding map (port -> [{bit, src, name, element, index, pin, dir}]) or null when nothing is configured
    this.onHover = null;        // ({element, index, port, bit (source index), pin} | null) => void, set by board-links
    this._byEl = new Map();     // 'led3' | 'sw0' | 'btnC' -> {port, name, bit, src, pin, dir}
    this._keyHeld = {};         // button name -> true while a key holds it (released on keyup / focus loss)
    this._ptrHeld = {};         // button name -> true while a pointer holds it; the button is up only when neither holds it
    this._hovered = null;
    this._build();
    phone.addEventListener('change', () => this._rebuild());
    this._tip = document.createElement('div');
    this._tip.id = 'board-tip'; this._tip.className = 'b-tip'; this._tip.setAttribute('role', 'tooltip'); this._tip.hidden = true;
    (svg.parentElement || document.body).appendChild(this._tip);
    // a held pushbutton is released when the page loses the pointer or the keyboard: window blur, tab hidden,
    // focus leaving the board. the switches are latched and keep their value.
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.releaseAll(); });
    svg.addEventListener('focusout', (e) => { if (!(e.relatedTarget && svg.contains(e.relatedTarget))) this.releaseKeys(); });
    // with the board itself focused: arrows and enter are the five buttons (momentary, like the mouse)
    const KEYS = { ArrowUp: 'btnU', ArrowDown: 'btnD', ArrowLeft: 'btnL', ArrowRight: 'btnR', Enter: 'btnC' };
    svg.addEventListener('keydown', (e) => { if (e.target === svg && KEYS[e.key]) { e.preventDefault(); if (!e.repeat) this._keyPress(KEYS[e.key], 1); } });
    svg.addEventListener('keyup', (e) => { if (KEYS[e.key] && this._keyHeld[KEYS[e.key]]) { e.preventDefault(); this._keyPress(KEYS[e.key], 0); } });
  }
  _keyPress(name, v) { if (v) this._keyHeld[name] = true; else delete this._keyHeld[name]; this._btnPress[name](v || this._ptrHeld[name] ? 1 : 0)(); }
  _ptrPress(name, v) { if (v) this._ptrHeld[name] = true; else delete this._ptrHeld[name]; this._btnPress[name](v || this._keyHeld[name] ? 1 : 0)(); }
  // every pushbutton up, whatever held it (pointer, key, or a focus that is gone)
  releaseAll() {
    for (const name of Object.keys(BTN)) { delete this._keyHeld[name]; delete this._ptrHeld[name]; this._btnPress[name](0)(); }
  }
  // the keyboard lost the board (focus went elsewhere): buttons a key holds go up; a pointer still down keeps its button
  releaseKeys() {
    for (const name of Object.keys(this._keyHeld)) this._keyPress(name, 0);
  }
  _build() {
    const s = this.svg, at = this.at = phone.matches ? NARROW : WIDE;
    s.setAttribute('viewBox', `0 0 ${at.cols * CW} ${(at.rows + 0.3) * CH}`);
    s.setAttribute('role', 'group');
    s.replaceChildren();
    drawStatic(at, s);
    this.pwr = letters([[...at.power, '*']], 'b-smdled b-pwrled', s);
    this.done = letters([[...at.done, '*']], 'b-smdled b-doneled', s);
    this.clkDot = letters([[at.clock[0] - 4, at.clock[1], '*']], 'b-clk', s);
    this._buildDigits();
    this.btnEls = {}; this._btnPress = {}; this.btnLbl = {};
    for (const [name, [x, y]] of Object.entries(at.buttons)) this._buildButton(name, x, y);
    this.ledEls = []; this.swEls = [];
    for (let i = 0; i < 16; i++) { this._buildLed(i); this._buildSwitch(i); }
    this.labelLayer = el('g', { class: 'b-labels' }, s);
  }
  // the other drawing (a phone turned, a window narrowed) shows the same state
  _rebuild() {
    const { led, digits, map } = this, on = (node) => node.classList.contains('on');
    const power = on(this.pwr), done = on(this.done);
    this.releaseAll(); this._build();
    this.led = new Array(16).fill(null); this.digits = [null, null, null, null];
    led.forEach((v, i) => this.setLed(i, v)); digits.forEach((v, d) => this.setDigit(d, v));
    this.state.sw.forEach((v, i) => this._showSwitch(i, v));
    this.setPower(power); this.setDone(done);
    if (map) this.setLabels(map);
  }
  _buildDigits() {
    const { x, y, step } = this.at.digits;
    this.segEls = [];
    for (let d = 0; d < 4; d++) {
      const g = el('g', { class: 'b-digit' }, this.svg);
      const move = ([cx, cy, ch]) => [x + d * step + cx, y - 1 + cy, ch];
      this.segEls.push(STROKES.map((stroke) => letters(stroke.map(move), 'b-seg', g)));
    }
  }
  _buildButton(name, x, y) {
    const g = el('g', { class: 'b-btn', 'data-btn': name, tabindex: '0', role: 'button', 'aria-label': `pushbutton ${name.toUpperCase()}`, 'aria-pressed': 'false' }, this.svg);
    hitArea(x - 4, y - 0.4, 9, 4.8, g);
    letters(box(x - 3, y, x + 3, y + 2), 'b-btnbase', g);
    const cap = letters(word(x - 1, y + 1, '(o)'), 'b-btn-cap', g);
    this.btnEls[name] = cap;
    this.btnLbl[name] = letters(centered(x, y + 3, name), 'b-name', g);
    const press = (v) => (e) => {
      if (e) e.preventDefault();
      if (this.state.btn[name] === v) return;
      this.state.btn[name] = v;
      cap.classList.toggle('on', !!v);
      cap.textContent = v ? '(@)' : '(o)';
      g.setAttribute('aria-pressed', v ? 'true' : 'false');
      this.onInput(name, 0, v);
    };
    // momentary: down on pointerdown, up on pointerup wherever the pointer went (capture), on cancel, on a lost
    // capture, and whenever the page or the control loses the pointer / the focus (see constructor)
    const up = (e) => { e.preventDefault(); this._ptrPress(name, 0); };
    g.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      try { g.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      e.preventDefault(); this._ptrPress(name, 1);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) g.addEventListener(type, up);
    const key = (e) => { const hit = e.key === ' ' || e.key === 'Enter'; if (hit) { e.preventDefault(); e.stopPropagation(); } return hit; };
    g.addEventListener('keydown', (e) => { if (key(e) && !e.repeat) this._keyPress(name, 1); });
    g.addEventListener('keyup', (e) => { if (key(e)) this._keyPress(name, 0); });
    g.addEventListener('blur', () => { if (this._keyHeld[name]) this._keyPress(name, 0); });
    this._hoverable(g, name, 0);
    this._btnPress[name] = press;
  }
  _buildLed(i) {
    const at = this.at, x = at.column(i);
    const g = el('g', { class: 'b-ledg', 'data-led': i, tabindex: '0', role: 'img', 'aria-label': `led LD${i}` }, this.svg);
    hitArea(x - at.pitch / 2 + 0.5, at.led, at.pitch, 1, g);
    const lamp = letters(word(x - 1, at.led, LAMP.off), 'b-led', g);
    lamp.setAttribute('data-led', i);
    this.ledEls.push(lamp);
    this._hoverable(g, 'led', i);
  }
  _buildSwitch(i) {
    const at = this.at, x = at.column(i), left = x - (at.slot[0].length - 1) / 2;
    const g = el('g', { class: 'b-sw', 'data-sw': i, tabindex: '0', role: 'switch', 'aria-label': `switch SW${i}`, 'aria-checked': 'false' }, this.svg);
    hitArea(x - at.pitch / 2 + 0.5, at.sw, at.pitch, 6, g);
    letters(at.slot.flatMap((row, j) => word(left, at.sw + j, row)), 'b-swbody', g);
    this.swEls.push(letters(centered(x, at.sw + 3, at.knob), 'b-swknob', g));
    letters(centered(x, at.sw + 5, String(i)), 'b-name', g);
    g.addEventListener('click', () => this.toggleSwitch(i));
    const key = (e) => { const hit = e.key === ' ' || e.key === 'Enter'; if (hit) { e.preventDefault(); e.stopPropagation(); } return hit; };
    g.addEventListener('keydown', (e) => { if (key(e) && !e.repeat) this.toggleSwitch(i); });
    g.addEventListener('keyup', key);
    this._hoverable(g, 'sw', i);
  }
  // hover or focus on a control: tooltip with the bound name/bit/pin, and onHover for the code side
  _hoverable(g, element, index) {
    const over = () => this._hover(g, element, index), out = () => { if (this._hovered === g) this._hover(null); };
    g.addEventListener('pointerenter', over); g.addEventListener('pointerleave', out);
    g.addEventListener('focus', over); g.addEventListener('blur', out);
  }
  _hover(g, element, index) {
    this._hovered = g;
    const bound = g && this.map ? this._byEl.get(element + index) || null : null;
    if (!g || !this.map) { this._tip.hidden = true; }
    else {
      const name = bound ? bound.name : null;
      this._tip.textContent = bound ? `${name} · pin ${bound.pin} · ${SILK[element](index)}` : `${SILK[element](index)} · no port bound`;
      this._tip.hidden = false;
      // centered above the control, but kept inside the viewport: on a phone the outer columns sit closer to the
      // edge than half the tooltip; below the control when there is no room above
      const wrap = this._tip.parentElement.getBoundingClientRect(), r = g.getBoundingClientRect();
      const vw = document.documentElement.clientWidth, half = this._tip.offsetWidth / 2, m = 4;
      const cx = Math.max(m + half, Math.min(vw - m - half, r.left + r.width / 2));
      const below = r.top - this._tip.offsetHeight - 6 < 0;
      this._tip.classList.toggle('below', below);
      this._tip.style.left = `${cx - wrap.left}px`;
      this._tip.style.top = `${(below ? r.bottom : r.top) - wrap.top}px`;
    }
    if (this.onHover) this.onHover(g && this.map ? { element, index, port: bound ? bound.port : null, bit: bound ? bound.src : null, pin: bound ? bound.pin : null } : null);
  }
  // code -> board: light the listed elements ([{element, index}]); [] clears
  setHighlight(list) {
    for (const e of this.svg.querySelectorAll('.hl')) e.classList.remove('hl');
    for (const { element, index } of list || []) {
      const t = element === 'led' ? this.ledEls[index] : element === 'sw' ? this.svg.querySelector(`.b-sw[data-sw="${index}"]`) : element in BTN ? this.svg.querySelector(`.b-btn[data-btn="${element}"]`) : null;
      if (t) t.classList.add('hl');
    }
  }
  toggleSwitch(i) {
    const v = this.state.sw[i] ? 0 : 1;
    this.state.sw[i] = v;
    this._showSwitch(i, v);
    this.onInput('sw', i, v);
  }
  _showSwitch(i, v) {
    const knob = this.swEls[i];
    knob.style.transform = v ? shift(-2) : '';
    knob.classList.toggle('on', !!v);
    knob.parentNode.setAttribute('aria-checked', v ? 'true' : 'false');
  }
  pressButton(name, v) { this._btnPress[name](v)(); }
  setLed(i, v) {
    if (this.led[i] === v) return;
    this.led[i] = v;
    this.ledEls[i].classList.toggle('on', v === 1);
    this.ledEls[i].classList.toggle('x', v === 0);
    this.ledEls[i].textContent = v === 1 ? LAMP.on : v === 0 ? LAMP.x : LAMP.off;
  }
  // digit 0 = an0 (rightmost). mask bit k = segment k lit (active-low already resolved)
  setDigit(digit, mask) {
    if (this.digits[digit] === mask) return;
    this.digits[digit] = mask;
    const segs = this.segEls[3 - digit];
    for (let k = 0; k < 8; k++) segs[k].classList.toggle('on', !!(mask & (1 << k)));
  }
  clearOutputs() {
    for (let i = 0; i < 16; i++) this.setLed(i, -1);
    for (let d = 0; d < 4; d++) this.setDigit(d, 0);
  }
  setPower(on) { this.pwr.classList.toggle('on', !!on); }
  setDone(on) { this.done.classList.toggle('on', !!on); }
  tickClock(on) { this.clkDot.classList.toggle('on', !!on); }
  // your port names, printed on the silkscreen next to the thing they are wired to
  setLabels(map) {
    this.clearLabels();
    this.map = map;
    for (const [port, entries] of Object.entries(map)) for (const e of entries) {
      const name = e.name ?? (entries.length > 1 ? `${port}[${e.bit}]` : port);
      const index = e.element in BTN ? 0 : e.index;
      this._byEl.set(e.element + index, { port, name, bit: e.bit, src: e.src ?? e.bit, pin: e.pin, dir: e.dir });
    }
    this._printLabels(groupPorts(map));
    for (const g of this.svg.querySelectorAll('.b-ledg, .b-sw, .b-btn')) {
      const key = g.dataset.led !== undefined ? 'led' + g.dataset.led : g.dataset.sw !== undefined ? 'sw' + g.dataset.sw : g.dataset.btn + 0;
      const b = this._byEl.get(key), base = g.getAttribute('aria-label').replace(/ · .*$/, '');
      g.setAttribute('aria-label', b ? `${base} · ${b.name} · pin ${b.pin}` : base);
    }
    if (this._hovered) this._hover(this._hovered, this._hovered.dataset.led !== undefined ? 'led' : this._hovered.dataset.sw !== undefined ? 'sw' : this._hovered.dataset.btn, Number(this._hovered.dataset.led ?? this._hovered.dataset.sw ?? 0));
  }
  _printLabels(groups) {
    const at = this.at, put = (cells) => letters(cells, 'b-port', this.labelLayer);
    const taken = { led: [], sw: [] };
    for (const { element, from, to, text } of groups) {
      if (element in BTN) { const [x, y] = at.buttons[element]; this.btnLbl[element].textContent = ''; put(centered(x, y + 3, text)); }
      else if (element === 'clk') put(centered(...at.clockLabel, text));
      else if (element === 'an') put(centered(...at.anLabel, text));
      else if (element === 'seg') put(centered(...at.segLabel, text));
      else if (element === 'led' || element === 'sw') this._printRange(taken[element], at[`${element}Label`], at.column(from), at.column(to), text, put);
    }
  }
  // a name under the leds or switches it covers, with a line to both ends when it is shorter than they are
  _printRange(rows, y, x0, x1, text, put) {
    const width = Math.max(text.length, x1 - x0 + 1), last = this.at.cols - 2;
    const left = Math.max(1, Math.min(last - width + 1, Math.round((x0 + x1 - width + 1) / 2))), right = left + width - 1;
    const depth = y === this.at.swLabel ? 2 : 1;
    let row = 0;
    while (row < depth && (rows[row] || []).some(([a, b]) => left <= b + 1 && right >= a - 1)) row++;
    if (row === depth) return;   // no room: the tooltip still says the name
    (rows[row] ||= []).push([left, right]);
    const start = Math.round((left + right - text.length + 1) / 2);
    const dashes = [];
    for (let x = left; x <= right; x++) if (x < start - 1 || x > start + text.length) dashes.push([x, y + row, '-']);
    if (dashes.length) letters(dashes, 'b-faint', this.labelLayer);
    put(word(start, y + row, text));
  }
  // no circuit is configured: no names on the silkscreen, no tooltip, no highlight, nothing to hover
  clearLabels() {
    this.map = null; this._byEl.clear();
    this.labelLayer.innerHTML = '';
    for (const [n, t] of Object.entries(this.btnLbl)) t.textContent = n;
    for (const g of this.svg.querySelectorAll('.b-ledg, .b-sw, .b-btn')) g.setAttribute('aria-label', g.getAttribute('aria-label').replace(/ · .*$/, ''));
    this._tip.hidden = true;
    this.setHighlight([]);
    if (this.onHover) this.onHover(null);
  }
}
