// the page corpus-browser.mjs drives: one circuit goes through the simulator's own workers and its own engine
import { Sim } from '../src/sim/engine.js';
import { kindOf, parseModules, resolve, validateImport } from '../src/sim/project.js';
import { runTestbench } from '../src/sim/plain-design.js';
import { benchFor, drive, stepsFor } from './corpus-bench.js';

const START = {
  yosys: () => new Worker(new URL('../src/sim/yosys.worker.js', import.meta.url), { type: 'module' }),
  icarus: () => new Worker(new URL('../src/tb/tb.worker.js', import.meta.url), { type: 'module' }),
};
const workers = {};
let last = 0;

function ask(name, message, ms) {
  const worker = (workers[name] ||= START[name]());
  const id = ++last;
  return new Promise((done) => {
    const end = (answer) => {
      clearTimeout(timer);
      worker.removeEventListener('message', hear);
      done(answer);
    };
    const hear = (e) => e.data.id === id && end(e.data);
    const timer = setTimeout(() => {
      worker.terminate();
      delete workers[name];
      end({ ok: false, timedOut: true, log: [], diags: [{ kind: 'error', text: `no answer in ${ms} ms` }] });
    }, ms);
    worker.addEventListener('message', hear);
    worker.postMessage({ ...message, id });
  });
}

// what the simulator hands to each tool: the board never sees a file that holds only testbenches
function split(records) {
  const { mods } = parseModules(records);
  const all = {},
    design = {},
    extra = {};
  for (const { path, text } of records) {
    if (kindOf(path) !== 'source') {
      if (kindOf(path) !== 'xdc') extra[path] = text;
      continue;
    }
    all[path] = text;
    const own = [...mods.values()].filter((m) => m.file === path);
    if (!own.length || !own.every((m) => m.tb)) design[path] = text;
  }
  return { all, design, extra };
}

const icarus = (request) => ask('icarus', request, 30000);
const yosys = (request) => ask('yosys', request, 90000);

async function runBench({ all, design, extra }, role) {
  if (!role.tb) return { ran: false, passed: false, said: 'no testbench found' };
  const request = { files: all, extra, top: role.tb };
  const answer = await runTestbench({ icarus, yosys, request, design, top: role.top });
  const out = (answer.out || []).join('\n');
  const passed = !!answer.ok && /\bPASS\b/.test(out) && !/\bFAIL\b/.test(out);
  const said = [...(answer.log || []), out].join('\n').slice(0, 600);
  return { ran: answer.stage === 'run', passed, plain: !!answer.plain, said };
}

// the same inputs into the board's engine and into icarus, every output bit icarus knows has to be equal
async function compareBoard(json, { design, extra }, top) {
  let sim;
  try {
    sim = new Sim(json);
  } catch (error) {
    return { ran: false, said: `the board could not build it, ${error.message}` };
  }
  const ports = sim.ports();
  const steps = stepsFor(ports);
  const board = drive(sim, ports, steps);
  const loop = sim.combLoop;
  sim.shutdown();
  const files = { ...design, 'corpus_bench.sv': benchFor(top, ports, steps) };
  const answer = await ask('icarus', { files, extra, top: 'corpus_bench' }, 60000);
  const rows = (answer.out || []).filter((line) => line.startsWith('@')).map((line) => line.slice(1));
  if (rows.length !== steps.length) return { ran: false, said: (answer.log || []).join('\n').slice(0, 600) };
  let compared = 0,
    different = 0,
    first = null;
  rows.forEach((row, i) => {
    for (let k = 0; k < row.length; k++) {
      if (!/[01]/.test(row[k])) continue;
      compared++;
      if (row[k] === board[i][k]) continue;
      different++;
      first ||= { step: i, icarus: row, board: board[i] };
    }
  });
  return { ran: true, steps: steps.length, compared, different, first, loop };
}

window.runCircuit = async (entries) => {
  const records = validateImport(entries);
  const role = resolve(records);
  const parts = split(records);
  const bench = await runBench(parts, role);
  if (role.error) return { compiled: false, said: role.error.text, bench };
  const request = { kind: 'compile', files: parts.design, extra: parts.extra, top: role.top };
  const built = await ask('yosys', request, 90000);
  const errors = (built.diags || []).filter((d) => d.kind === 'error').map((d) => d.text);
  if (!built.ok) return { compiled: false, timedOut: built.timedOut, said: errors.join('\n').slice(0, 600), bench };
  return { compiled: true, ms: built.ms, bench, board: await compareBoard(built.json, parts, role.top) };
};
