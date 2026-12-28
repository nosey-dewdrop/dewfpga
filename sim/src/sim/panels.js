// the panels round the code: the files, the board and the messages each open and close, the messages can be
// pulled higher, and the browser remembers how they were left. on a phone the files are a drawer over the code.
import { read, save } from './layout-store.js';

const $ = (s) => document.querySelector(s);
const phone = window.matchMedia('(max-width: 760px)');
const HEIGHT = { start: 128, least: 80, room: 260, closeUnder: 56 };
const BUTTONS = { side: '#files-toggle', stage: '#hide-stage', sheets: '#hide-sheets' };
const closed = { side: false, stage: false, sheets: false };

function show(name) {
  $('.work').classList.toggle(`no-${name}`, closed[name]);
  const open = name === 'side' && phone.matches ? $('.side').classList.contains('open') : !closed[name];
  $(BUTTONS[name]).setAttribute('aria-expanded', String(open));
  if (name === 'sheets') $('#hide-sheets').textContent = open ? 'hide' : 'show';
  if (name === 'stage') $('#show-stage').textContent = $('#view-tb').classList.contains('on') ? 'waveform' : 'board';
}

export function setPanel(name, open) {
  if (closed[name] === !open) return;
  closed[name] = !open;
  show(name);
  save({ closed });
}
const toggle = (name) => setPanel(name, closed[name]);

function setDrawer(open) {
  $('.side').classList.toggle('open', open);
  show('side');
}
function toggleFiles() {
  if (phone.matches) setDrawer(!$('.side').classList.contains('open'));
  else toggle('side');
}

function setHeight(pixels) {
  const most = Math.max(HEIGHT.least, $('.work').clientHeight - HEIGHT.room);
  const height = Math.round(Math.max(HEIGHT.least, Math.min(most, pixels)));
  $('.work').style.setProperty('--sheets', `${height}px`);
  $('#sheet-line').setAttribute('aria-valuenow', String(height));
  return height;
}

// the line over the messages: pull it up for more room, push it to the bottom to close them
function wireHeight() {
  const line = $('#sheet-line');
  let height = setHeight(read().sheets || HEIGHT.start);
  const keep = (pixels) => {
    height = setHeight(pixels);
    save({ sheets: height });
  };
  line.addEventListener('pointerdown', (e) => {
    line.setPointerCapture(e.pointerId);
    line.classList.add('held');
    e.preventDefault();
  });
  line.addEventListener('pointermove', (e) => {
    if (!line.classList.contains('held')) return;
    const wanted = $('.work').getBoundingClientRect().bottom - e.clientY;
    setPanel('sheets', wanted > HEIGHT.closeUnder);
    if (!closed.sheets) height = setHeight(wanted);
  });
  const drop = () => {
    line.classList.remove('held');
    save({ sheets: height });
  };
  line.addEventListener('pointerup', drop);
  line.addEventListener('pointercancel', drop);
  line.addEventListener('dblclick', () => keep(HEIGHT.start));
  line.addEventListener('keydown', (e) => {
    const move = { ArrowUp: 24, ArrowDown: -24 }[e.key];
    if (!move) return;
    e.preventDefault();
    keep(height + move);
  });
}

// the keys code editors use: b for the files, j for the messages
function wireKeys() {
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || phone.matches) return;
    const act = { b: toggleFiles, j: () => toggle('sheets') }[e.key.toLowerCase()];
    if (!act) return;
    e.preventDefault();
    act();
  });
}

export function wirePanels() {
  Object.assign(closed, read().closed);
  Object.keys(closed).forEach(show);
  $('#files-toggle').addEventListener('click', toggleFiles);
  $('#hide-stage').addEventListener('click', () => setPanel('stage', false));
  $('#show-stage').addEventListener('click', () => setPanel('stage', true));
  $('#hide-sheets').addEventListener('click', () => toggle('sheets'));
  $('.side').addEventListener('click', (e) => {
    if (phone.matches && e.target.closest('.filetree-file, [data-example]')) setDrawer(false);
  });
  phone.addEventListener('change', () => setDrawer(false));
  wireHeight();
  wireKeys();
}
