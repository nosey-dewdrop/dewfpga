// ports the .xdc says nothing about get a free place on the board, so whatever is written can be tried at once.
// a pin the .xdc names always wins. the lines this makes are the ones the real board would need.
import { BASYS3_PINS } from './basys3_pins.js';
import { srcIndex } from './xdc.js';

const PIN_OF = new Map(Object.entries(BASYS3_PINS).map(([pin, [element, index]]) => [`${element}${index}`, pin]));
const BUTTONS = ['btnC', 'btnU', 'btnL', 'btnR', 'btnD'];
const range = (element, n) => Array.from({ length: n }, (_, i) => `${element}${i}`);
const CLOCK = /^(i_?)?(clk|clock)([_\d].*|in|i)?$/i;
const PUSHED = /(rst|reset|btn|button|start|load|clear|clr)/i;
const ACTIVE_LOW = /(_n|_b|_ni|n)$/;

// the places a port would like, best first
function wishes(port, bit) {
  const name = port.name,
    src = srcIndex(port, bit),
    low = name.toLowerCase();
  if (port.dir === 'output') {
    if (/^(seg|segments?|sseg|cathodes?|hex)$/.test(low) && port.bits >= 7) return bit < 7 ? [`seg${bit}`] : ['dp0'];
    if (/^(an|anodes?)$/.test(low)) return [`an${bit}`];
    if (low === 'dp') return ['dp0'];
    return [low === 'led' ? `led${src}` : '', ...range('led', 16)];
  }
  if (port.bits === 1 && CLOCK.test(name)) return ['clk0', ...range('sw', 16)];
  const button = BUTTONS.find((b) => b.toLowerCase() === low);
  if (button) return [`${button}0`];
  const switches = range('sw', 16),
    buttons = BUTTONS.map((b) => `${b}0`);
  if (low === 'sw') return [`sw${src}`, ...switches];
  const pushed = port.bits === 1 && PUSHED.test(name) && !(/(rst|reset)/i.test(name) && ACTIVE_LOW.test(name));
  return pushed ? [...buttons, ...switches] : switches;
}

const hasPin = (pins, port, src) =>
  pins.some((p) => p.port === port.name && (p.bit === src || (p.bit === null && port.bits === 1)));
const scalar = (port) => port.bits === 1 && !(port.offset || 0) && !port.singleBitVector;

// returns { pins: [{ pin, port, bit }], left: ['x[16]', ...] }, left holds the bits the board has no room for
export function autoPins(ports, xdc) {
  // lines left over from another design name ports this one does not have: their pins are free
  const names = new Set(ports.map((p) => p.name));
  const used = new Set(xdc.pins.filter((p) => names.has(p.port)).map((p) => p.pin)),
    pins = [],
    left = [];
  // a port named after its part of the board takes that part before a port with a free name can
  const named = (p) => /^(clk|sw|led|seg|an|dp|btn[cudlr])$/i.test(p.name);
  for (const port of [...ports].sort((a, b) => named(b) - named(a))) {
    for (let b = 0; b < port.bits; b++) {
      const src = srcIndex(port, b);
      if (hasPin(xdc.pins, port, src)) continue;
      const pin = wishes(port, b)
        .map((w) => PIN_OF.get(w))
        .find((p) => p && !used.has(p));
      if (!pin) {
        left.push(scalar(port) ? port.name : `${port.name}[${src}]`);
        continue;
      }
      used.add(pin);
      pins.push({ pin, port: port.name, bit: scalar(port) ? null : src });
    }
  }
  return { pins, left };
}

export function pinLines(pins) {
  return pins
    .map(({ pin, port, bit }) => {
      const name = bit === null ? port : `${port}[${bit}]`;
      return `set_property -dict { PACKAGE_PIN ${pin} IOSTANDARD LVCMOS33 } [get_ports { ${name} }]`;
    })
    .join('\n');
}
