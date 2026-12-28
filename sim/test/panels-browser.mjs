// the panels round the code open and close, stay as they were left, and come back when they are needed.
// run: BASE=http://127.0.0.1:4873/ BROWSER=chromium node test/panels-browser.mjs
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4873/';
const browser = await { chromium, webkit }[process.env.BROWSER || 'chromium'].launch();
const page = await browser.newPage({ viewport: { width: 1470, height: 755 } });
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const status = (re) =>
  page.waitForFunction((t) => new RegExp(t).test(document.querySelector('#status').textContent), re.source, {
    timeout: 60000,
  });
const width = async (s) => (await page.locator(s).boundingBox())?.width ?? 0;
const height = async (s) => (await page.locator(s).boundingBox())?.height ?? 0;
const pass = (name) => console.log(`  PASS ${name}`);

await page.goto(BASE);
await status(/simulated clock/);
const before = await width('.code');

await page.click('#files-toggle');
assert.equal(await page.isVisible('.side'), false);
assert.ok((await width('.code')) > before + 60);
await page.keyboard.press('ControlOrMeta+b');
assert.equal(await page.isVisible('.side'), true);
pass('files close with the button and open with the key');

await page.click('#hide-stage');
assert.equal(await page.isVisible('.stage'), false);
assert.ok((await width('.code')) > 1200);
await page.click('#show-stage');
assert.equal(await page.isVisible('#board'), true);
assert.ok(Math.abs((await width('.code')) - before) < 2);
pass('the board closes, the code takes its place, and it comes back as wide as it was');

await page.click('#hide-sheets');
assert.equal(await page.isVisible('#console'), false);
assert.ok((await height('.sheets')) < 40);
await page.click('[data-sheet=output]');
assert.equal(await page.isVisible('#console'), true);
pass('the messages close to one line, a press on their name opens them');

const line = await page.locator('#sheet-line').boundingBox();
const drag = async (from, to) => {
  await page.mouse.move(700, from);
  await page.mouse.down();
  await page.mouse.move(700, (from + to) / 2);
  await page.mouse.move(700, to);
  await page.mouse.up();
};
await drag(line.y + 4, line.y - 96);
const tall = await height('.sheets');
assert.ok(tall > 210 && tall < 240, `pulled to ${tall}`);
pass('the messages can be pulled higher');

for (const button of ['#files-toggle', '#hide-stage', '#hide-sheets']) await page.click(button);
await page.reload();
await status(/simulated clock/);
for (const part of ['.side', '.stage', '#console']) assert.equal(await page.isVisible(part), false, part);
pass('a reload keeps all three closed, and the run at the start opens nothing');

await page.click('#run');
assert.equal(await page.textContent('#run'), 'running');
await page.waitForFunction(() => document.querySelector('#run').textContent === 'run');
assert.equal(await page.isVisible('#board'), true);
assert.equal(await page.isVisible('#console'), false);
await status(/simulated clock/);
assert.equal(await page.isVisible('#show-stage'), false);
pass('run brings the board back');

await page.evaluate(() =>
  window.dewfpga.files.set('design.sv', 'module top(output logic led); assign led = ; endmodule'),
);
await page.waitForFunction(() => document.querySelector('#problems-label').textContent.includes('error'));
assert.equal(await page.isVisible('#problems'), false);
await page.click('.cm-content >> visible=true');
await page.keyboard.press('ControlOrMeta+Enter');
assert.equal(await page.isVisible('.sheets .sheet >> visible=true'), true);
pass('typing an error opens nothing, trying to run it opens the messages');

await page.click('#files-toggle');
await page.setViewportSize({ width: 390, height: 844 });
await page.click('[data-show=code]');
assert.equal(await page.isVisible('.side'), false);
await page.click('#files-toggle');
assert.equal(await page.isVisible('.side'), true);
await page.click('.filetree-file');
assert.equal(await page.isVisible('.side'), false);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
pass('a phone keeps its drawer');

assert.deepEqual(errors, []);
await browser.close();
