// icarus reads less systemverilog than yosys: unique if, modports, unpacked structs and more stop it. when its first
// error is in the design and not in the testbench, yosys writes the design back as plain verilog and the testbench
// runs on that, as the command line does (templates/Makefile, note sim-from-build).
const PAGE = 'https://dewfpga.noseydewdrop.com/errors/';

// the file and line of icarus' first error, or null when it names none
export function firstError(log = []) {
  for (const line of log) {
    const m = /^(?:\/work\/)?(?:\.\/)?([^ :]+):(\d+): (?:syntax error|error|sorry)/.exec(line);
    if (m) return { file: m[1], line: Number(m[2]) };
  }
  return null;
}

const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
// top #(.N(4)) dut: the plain copy has its parameters already filled in, so the testbench would test another design
const setsParameters = (texts, top) =>
  texts.some((text) => new RegExp(`(^|[^\\w$])${top}\\s*#\\s*\\(`).test(code(text)));

function freeName(taken) {
  let name = 'design_as_built.sv';
  while (taken.includes(name)) name = `_${name}`;
  return name;
}

// icarus and yosys: functions that send a request to the worker. request: what the icarus worker gets. design: the
// files the board's compiler reads, {name: text}. resolves to icarus' answer, with a note when it read the plain copy
export async function runTestbench({ icarus, yosys, request, design, top }) {
  const first = await icarus(request);
  if (first.ok || first.stage !== 'compile') return first;
  const at = firstError(first.log);
  if (!at || !(at.file in design || at.file in (request.extra || {}))) return first;
  const where = `${at.file}:${at.line}`;
  const own = Object.fromEntries(Object.entries(request.files).filter(([name]) => !(name in design)));
  if (!Object.keys(own).length) return first;
  if (setsParameters(Object.values(own), top)) {
    const why =
      `${where}: ERROR [sim-from-build-parameters]: icarus cannot read this line, and the testbench sets ` +
      `parameters of ${top}, so it cannot run on the plain copy of the design either. ${PAGE}sim-from-build-parameters/`;
    return { ...first, log: [...first.log, why] };
  }
  const plain = await yosys({ kind: 'plain', files: design, extra: request.extra, top });
  if (!plain.ok) return plain.lost ? { ...first, lost: true } : first;
  const name = freeName(Object.keys({ ...request.files, ...request.extra }));
  const second = await icarus({ ...request, files: { ...own, [name]: plain.text } });
  const log = (second.log || []).filter((line) => !line.includes(name));
  if (second.stage === 'compile' && !second.ok) return firstError(log)?.file in own ? { ...second, log } : first;
  const note =
    `${where}: note [sim-from-build]: icarus cannot read this line, so the testbench runs on the design as ` +
    `the board has it, written back by yosys as plain verilog. ${PAGE}sim-from-build/`;
  return { ...second, log: [note, ...log], plain: { ...at, note } };
}
