// every circuit of test/sv in a real browser: does it compile as the command line says, does its own testbench
// say what it says on the command line, and does the board do what icarus does with the same inputs.
// a run over all circuits fails when its numbers are not the ones the page shows (src/below/results.json).
//   BROWSER=webkit node test/corpus-browser.mjs     one browser
//   OUT=file                                        the rows as json
//   ONLY=01_latch_comb,16_func_task                 a few circuits
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import * as playwright from 'playwright';
import { kindOf } from '../src/sim/project.js';

const PAGES = Number(process.env.PAGES || 3);
const name = process.env.BROWSER || 'chromium';
const root = fileURLToPath(new URL('../', import.meta.url));
const corpus = join(root, '../test/sv');
const only = process.env.ONLY?.split(',');

const table = readFileSync(join(corpus, 'expect.tsv'), 'utf8').trim().split('\n').slice(1);
const expected = table
  .map((line) => {
    const [id, construct, , , rtl, synth] = line.split('\t');
    return { id, construct, rtl, synth };
  })
  .filter((row) => !only || only.includes(row.id));

const filesOf = (id) =>
  readdirSync(join(corpus, id))
    .filter(kindOf)
    .sort()
    .map((path) => ({ path, text: readFileSync(join(corpus, id, path), 'utf8') }));

const outDir = mkdtempSync(join(tmpdir(), 'dewfpga-corpus-'));
await build({
  root,
  configFile: false,
  base: './',
  publicDir: false,
  logLevel: 'error',
  worker: { format: 'es' },
  build: { outDir, target: 'esnext', rollupOptions: { input: join(root, 'test/corpus.html') } },
});
const server = await preview({ root, configFile: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const { port } = server.httpServer.address();
const browser = await playwright[name].launch();
const rows = [],
  queue = [...expected];

async function work() {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log(`page error ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/test/corpus.html`);
  await page.waitForFunction(() => window.runCircuit, null, { timeout: 60000 });
  for (let row = queue.shift(); row; row = queue.shift()) {
    const got = await page.evaluate((entries) => window.runCircuit(entries), filesOf(row.id));
    const compile = got.compiled === (row.synth === 'pass');
    const bench = got.bench.passed === (row.rtl === 'pass');
    const board = !got.compiled ? null : !!got.board.ran && got.board.different === 0;
    rows.push({ ...row, compile, benchSame: bench, boardSame: board, ...got });
    console.log(
      `${compile ? 'MATCH' : 'DIFFER'} compile  ${bench ? 'MATCH' : 'DIFFER'} testbench  ` +
        `${board === null ? '-' : board ? 'MATCH' : 'DIFFER'} board  ${row.id}`,
    );
  }
}

try {
  await Promise.all(Array.from({ length: PAGES }, work));
} finally {
  await browser.close();
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
}
rows.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
const built = rows.filter((r) => r.compiled);
const sum = {
  browser: name,
  circuits: rows.length,
  compile: rows.filter((r) => r.compile).length,
  testbench: rows.filter((r) => r.benchSame).length,
  built: built.length,
  board: built.filter((r) => r.boardSame).length,
  read: built.filter((r) => r.board.ran).length,
  compared: built.reduce((n, r) => n + (r.board.compared || 0), 0),
  equal: built.reduce((n, r) => n + (r.board.compared || 0) - (r.board.different || 0), 0),
};
if (process.env.OUT) writeFileSync(process.env.OUT, `${JSON.stringify({ sum, rows }, null, 1)}\n`);
console.log(JSON.stringify(sum));

const shown = JSON.parse(readFileSync(join(root, 'src/below/results.json'), 'utf8'));
const stale = Object.keys(sum).filter((key) => key in shown && shown[key] !== sum[key]);
if (!only && stale.length) {
  console.error(`the page shows other numbers for ${stale.join(', ')}, put these into src/below/results.json`);
  process.exitCode = 1;
}
