// the same steps for the board's engine and for a testbench. a step sets the switches one after the other, then
// the buttons, then gives one clock; the first two steps hold every button, as one resets a board.
const STEPS = 256;
const isButton = (port) => /^btn/i.test(port.name);
const isClock = (port) => /^(clk|clock)/i.test(port.name) && port.bits === 1;

// a small generator with a fixed start, so every browser and every run gets the same inputs
function numbers(seed) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const inputsOf = (ports) => [
  ...ports.filter((p) => p.dir === 'input' && !isClock(p) && !isButton(p)),
  ...ports.filter((p) => p.dir === 'input' && isButton(p)),
];
export const outputsOf = (ports) => ports.filter((p) => p.dir === 'output');

// every step is a list of strings, one per input, the highest bit first
export function stepsFor(ports) {
  const next = numbers(223);
  const inputs = inputsOf(ports);
  return Array.from({ length: STEPS }, (_, i) => {
    const odds = [0.5, 0.5, 0.1, 0.9][i % 4];
    return inputs.map((port) => {
      const chance = isButton(port) ? (i < 2 ? 1 : 0.12) : odds;
      return Array.from({ length: port.bits }, () => (next() < chance ? '1' : '0')).join('');
    });
  });
}

export function drive(sim, ports, steps) {
  const inputs = inputsOf(ports),
    outputs = outputsOf(ports),
    clock = ports.find(isClock);
  return steps.map((step) => {
    inputs.forEach((port, i) => {
      [...step[i]].forEach((bit, k) => sim.setBit(port.name, port.bits - 1 - k, Number(bit)));
      sim.settle();
    });
    if (clock) sim.cycle(clock.name);
    return outputs
      .map((port) => {
        const bits = Array.from({ length: port.bits }, (_, k) => sim.outBit(port.name, port.bits - 1 - k));
        return bits.map((b) => (b === 1 ? '1' : b === -1 ? '0' : 'x')).join('');
      })
      .join('');
  });
}

export function benchFor(top, ports, steps) {
  const inputs = inputsOf(ports),
    outputs = outputsOf(ports),
    clock = ports.find(isClock);
  const range = (port) => `[${port.bits - 1}:0]`;
  const lines = ['`timescale 1ns/1ps', 'module corpus_bench;'];
  if (clock) lines.push('  reg c_clock = 0;');
  inputs.forEach((port, i) => lines.push(`  reg ${range(port)} i_${i} = 0;`));
  outputs.forEach((port, i) => lines.push(`  wire ${range(port)} o_${i};`));
  const wires = [
    ...(clock ? [`.${clock.name}(c_clock)`] : []),
    ...inputs.map((port, i) => `.${port.name}(i_${i})`),
    ...outputs.map((port, i) => `.${port.name}(o_${i})`),
  ];
  lines.push(`  ${top} c_dut(${wires.join(', ')});`, '  initial begin', '    #10;');
  const shown = `$display("@${outputs.map(() => '%b').join('')}"${outputs.map((_, i) => `, o_${i}`).join('')});`;
  for (const step of steps) {
    const sets = step.map((bits, i) => `i_${i} = ${inputs[i].bits}'b${bits}; #1;`);
    lines.push(`    ${sets.join(' ')} ${clock ? 'c_clock = 1; #1; c_clock = 0; #1;' : ''} ${shown}`);
  }
  return [...lines, '    $finish;', '  end', 'endmodule', ''].join('\n');
}
