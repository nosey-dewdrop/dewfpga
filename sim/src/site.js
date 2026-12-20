// shared across tabs: palette, active tab. no framework.
import './style.css';

const PALS = ['night', 'white'];
function setPal(p) {
  document.body.className = `pal-${p}`;
  document.querySelectorAll('#pal button').forEach((b) => b.classList.toggle('on', b.dataset.pal === p));
  try { localStorage.setItem('cs223.pal', p); } catch { /* ignore */ }
}
let pal = 'night';
try { pal = localStorage.getItem('cs223.pal') || pal; } catch { /* ignore */ }
if (!PALS.includes(pal)) pal = 'night';
setPal(pal);
document.querySelectorAll('#pal button').forEach((b) => b.addEventListener('click', () => setPal(b.dataset.pal)));

// active tab from the path
const page = location.pathname.split('/').pop() || 'index.html';
document.querySelectorAll('nav.tabs a').forEach((a) => {
  const target = a.getAttribute('href');
  a.classList.toggle('on', target === page || (page === 'index.html' && target === './') || (page === '' && target === './'));
});

// typed hero line, one per page
const typed = document.querySelector('[data-typed]');
if (typed) {
  const text = typed.dataset.typed;
  typed.textContent = '';
  const cur = document.createElement('span'); cur.className = 'cur'; cur.textContent = '_';
  typed.after(cur);
  let i = 0;
  const step = () => { typed.textContent = text.slice(0, ++i); if (i < text.length) setTimeout(step, 28 + (text[i] === ' ' ? 40 : 0)); };
  setTimeout(step, 250);
}
