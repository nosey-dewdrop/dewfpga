// the shape of the workspace: the line between code and board that can be dragged, the board over everything,
// the two sheets under them, and on a phone one pane at a time. nothing here touches a file or a circuit.
const KEY = 'dewfpga.layout';
const LIMIT = [30, 68];
const $ = (s) => document.querySelector(s);

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
function save(part) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...part }));
  } catch {
    /* a full storage keeps the default */
  }
}

function setSplit(percent) {
  const share = Math.max(LIMIT[0], Math.min(LIMIT[1], percent));
  $('.work').style.setProperty('--board', `${share}%`);
  $('#split').setAttribute('aria-valuenow', String(Math.round(share)));
  return share;
}

function wireSplit() {
  const line = $('#split'),
    work = $('.work');
  let share = setSplit(read().board || 47);
  line.addEventListener('pointerdown', (e) => {
    line.setPointerCapture(e.pointerId);
    line.classList.add('held');
    e.preventDefault();
  });
  line.addEventListener('pointermove', (e) => {
    if (!line.classList.contains('held')) return;
    const area = work.getBoundingClientRect();
    share = setSplit(((area.right - e.clientX) / area.width) * 100);
  });
  const drop = () => {
    line.classList.remove('held');
    save({ board: share });
  };
  line.addEventListener('pointerup', drop);
  line.addEventListener('pointercancel', drop);
  line.addEventListener('dblclick', () => {
    share = setSplit(47);
    save({ board: share });
  });
  line.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: 2, ArrowRight: -2 }[e.key];
    if (!move) return;
    e.preventDefault();
    share = setSplit(share + move);
    save({ board: share });
  });
}

function wireExpand() {
  const button = $('#expand');
  const isBig = () => $('.work').classList.contains('big');
  const set = (big) => {
    $('.work').classList.toggle('big', big);
    button.textContent = big ? 'show code' : 'expand';
    button.setAttribute('aria-pressed', String(big));
  };
  button.addEventListener('click', () => set(!isBig()));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isBig()) set(false);
  });
}

// the sheet under the code: 'problems' or 'output'
export function showSheet(name) {
  for (const button of document.querySelectorAll('[data-sheet]')) {
    const on = button.dataset.sheet === name;
    button.classList.toggle('on', on);
    button.setAttribute('aria-selected', String(on));
  }
  $('#problems').hidden = name !== 'problems';
  $('#output').hidden = name !== 'output';
}

// a phone shows the code, or the board or waveform with what they say under them
export function showPane(name) {
  $('.work').dataset.pane = name === 'code' ? 'code' : 'stage';
  for (const button of document.querySelectorAll('[data-show]')) {
    button.classList.toggle('on', button.dataset.show === name);
  }
}

function wireFilesDrawer() {
  const button = $('#files-toggle'),
    side = $('.side');
  const set = (open) => {
    side.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => set(!side.classList.contains('open')));
  side.addEventListener('click', (e) => {
    if (e.target.closest('.filetree-file, [data-example]')) set(false);
  });
}

export function wireLayout() {
  wireSplit();
  wireExpand();
  wireFilesDrawer();
  for (const button of document.querySelectorAll('[data-sheet]')) {
    button.addEventListener('click', () => showSheet(button.dataset.sheet));
  }
  for (const button of document.querySelectorAll('[data-show]')) {
    button.addEventListener('click', () => {
      const view = $(`#view-${button.dataset.show}`);
      if (view && !view.classList.contains('on')) view.click();
      showPane(button.dataset.show);
    });
  }
  showSheet('output');
  showPane('code');
}
