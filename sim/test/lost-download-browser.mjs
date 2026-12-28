// a download that is cut off once says so, and the next run works.
// run: BASE=http://127.0.0.1:4873/ BROWSER=chromium node test/lost-download-browser.mjs
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4873/';
const NAME = process.env.BROWSER || 'chromium';
const RUNS = /simulated clock/;
const browser = await { chromium, webkit }[NAME].launch();

async function cutOnce(name, file, times) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  let cut = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await context.route(file, (route) => (cut < times ? (cut++, route.abort()) : route.continue()));
  const status = (re) =>
    page.waitForFunction((t) => new RegExp(t).test(document.querySelector('#status').textContent), re.source, {
      timeout: 40000,
    });
  await page.goto(BASE);
  await status(/cut off/);
  assert.match(await page.textContent('#console'), /download was cut off/, `${name}: the output says why`);
  assert.equal(await page.isDisabled('#run'), false, `${name}: run stays open`);
  // what was typed meanwhile survives the second try
  await page.evaluate(() => window.dewfpga.files.set('design.sv', `${window.dewfpga.files.text('design.sv')}// mine`));
  await page.click('#run');
  await status(RUNS);
  assert.match(await page.evaluate(() => window.dewfpga.files.text('design.sv')), /\/\/ mine$/, `${name}: code kept`);
  assert.deepEqual([cut, errors], [times, []], `${name}: cut and nothing thrown`);
  console.log(`  PASS ${name}: says the download was cut off, run works again`);
  await context.close();
}

// the first try of the reader is made again by itself, so it has to be cut twice to be seen
await Promise.all([
  cutOnce('circuit engine', /engine-[\w-]+\.js/, 1),
  cutOnce('yosys', /yosys\.worker-[\w-]+\.js/, 2),
]);
await browser.close();
