// the part under the workspace: the drawing follows the scroll both ways and stands still without it, a word and its
// gate answer the pointer together, and the numbers on the page are the measured ones.
import { readFileSync } from 'node:fs';
import * as playwright from 'playwright';

const base = process.env.BASE || 'http://localhost:4173/';
const measured = JSON.parse(readFileSync(new URL('../src/below/results.json', import.meta.url), 'utf8'));
const browser = await playwright[process.env.BROWSER || 'chromium'].launch();
const errors = [];
let failed = 0;

function check(name, ok, seen = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(seen)}`}`);
}
async function open(options) {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelectorAll('.scene .lamp').length === 16);
  return page;
}
const state = (page) =>
  page.evaluate(() => ({
    gates: Number(document.querySelector('#front rect').getAttribute('width')),
    board: Number(document.querySelector('#board-open circle').getAttribute('r')),
    leds: [...document.querySelectorAll('.scene .lamp')]
      .map((n) => (n.classList.contains('on') ? 1 : 0))
      .reverse()
      .join(''),
    sw: [...document.querySelectorAll('.scene .knob')]
      .map((n) => (n.classList.contains('on') ? 1 : 0))
      .reverse()
      .join(''),
  }));
// k is how far the drawing has been scrolled through, 0 to 1
async function scrollTo(page, k) {
  await page.evaluate((part) => {
    const r = document.querySelector('.scene').getBoundingClientRect();
    window.scrollTo(0, r.top + scrollY + part * (r.height - innerHeight));
  }, k);
  await page.waitForTimeout(150);
  return state(page);
}

try {
  const page = await open({ viewport: { width: 1470, height: 755 } });
  const steps = [0, 0.3, 0.6, 0.8, 1];
  const down = [],
    up = [];
  for (const k of steps) down.push(await scrollTo(page, k));
  await page.waitForTimeout(400);
  check('nothing moves while the hand rests', JSON.stringify(await state(page)) === JSON.stringify(down.at(-1)));
  for (const k of [...steps].reverse()) up.unshift(await scrollTo(page, k));
  check('scrolling back runs it back', JSON.stringify(down) === JSON.stringify(up), { down, up });
  check(
    'the gates come before the board',
    down[0].board === 0 && down[0].gates < down[1].gates && down[2].board > 0,
    down,
  );
  const inverted = [...down[4].sw].map((bit) => 1 - bit).join('');
  check(
    'with btnC pressed the leds show the switches inverted',
    down[4].sw.includes('1') && down[4].leds === inverted,
    down[4],
  );
  check('before that they show the switches', down[3].sw.includes('1') && down[3].leds === down[3].sw, down[3]);

  await scrollTo(page, 1);
  await page.hover('[data-draw="code"] [data-part="not"] .b-hit');
  check('a word lights its gate', (await page.locator('.scene').getAttribute('data-at')) === 'not');
  await page.hover('[data-draw="board"] [data-part="led"] .b-hit', { position: { x: 5, y: 5 } });
  check('the leds light their word', (await page.locator('.scene').getAttribute('data-at')) === 'led');

  const text = await page.locator('.tests').innerText();
  const pairs = [
    [measured.board, measured.read],
    [measured.compile, measured.circuits],
    [measured.testbench, measured.circuits],
    [measured.checks, measured.checks],
    [measured.equal, measured.compared],
  ];
  const missing = pairs
    .map((pair) => pair.map((n) => n.toLocaleString('en')).join('/'))
    .filter((s) => !text.includes(s));
  check('the page shows the measured numbers', !missing.length && !text.includes('{{'), missing);

  const calm = await open({ viewport: { width: 1470, height: 755 }, reducedMotion: 'reduce' });
  await calm.locator('.scene').scrollIntoViewIfNeeded();
  await calm.waitForTimeout(150);
  const first = await state(calm);
  check('with less motion the finished drawing stands there', first.board > 0 && first.leds === inverted, first);
  check('and takes no extra scroll', await calm.evaluate(() => document.querySelector('.scene').offsetHeight < 900));

  const small = await open({ viewport: { width: 390, height: 844 } });
  check('a phone does not scroll sideways', (await small.evaluate(() => document.documentElement.scrollWidth)) === 390);
  await small.locator('[data-draw="board"]').evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await small.waitForTimeout(150);
  check('on a phone the board runs when it is in the middle', (await state(small)).leds === inverted);
  const over = await small.evaluate(
    () =>
      [...document.querySelectorAll('.scene figure')].filter((figure) => {
        const words = figure.querySelector('figcaption').getBoundingClientRect().top;
        const drawn = [...figure.querySelectorAll('text')].map((n) => n.getBoundingClientRect().bottom);
        return Math.max(...drawn) > words + 6;
      }).length,
  );
  check('and no drawing runs into its words', over === 0, over);
  check('no page errors', !errors.length, errors);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
