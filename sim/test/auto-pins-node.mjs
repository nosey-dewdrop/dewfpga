// ports without a pin find a place on the board, and neighbouring bits read as one name.
// run: node test/auto-pins-node.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { autoPins, pinLines } from '../src/sim/auto-pins.js';
import { groupPorts } from '../src/sim/port-labels.js';
import { bindPorts, parseXdc } from '../src/sim/xdc.js';

const port = (name, dir, bits = 1, more = {}) => ({
  name,
  dir,
  bits,
  offset: 0,
  upto: false,
  singleBitVector: false,
  ...more,
});
const NONE = { pins: [], errors: [] };

function wire(ports, xdc = NONE) {
  const auto = autoPins(ports, xdc);
  const { map, errors } = bindPorts(ports, { ...xdc, pins: [...xdc.pins, ...auto.pins] }, auto.left);
  const places = Object.fromEntries(
    Object.entries(map).map(([p, es]) => [p, es.map((e) => e.element + e.index).join()]),
  );
  return { ...auto, map, errors, places };
}

test('board names take their own part, a clock takes the clock', () => {
  const { places, errors } = wire([
    port('clk', 'input'),
    port('btnC', 'input'),
    port('sw', 'input', 2),
    port('led', 'output', 2),
    port('seg', 'output', 7),
    port('an', 'output', 4),
    port('dp', 'output'),
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(places, {
    clk: 'clk0',
    btnC: 'btnC0',
    sw: 'sw0,sw1',
    led: 'led0,led1',
    seg: 'seg0,seg1,seg2,seg3,seg4,seg5,seg6',
    an: 'an0,an1,an2,an3',
    dp: 'dp0',
  });
});

test('free names go to switches and leds, a reset to a button, an active low reset to a switch', () => {
  const { places } = wire([
    port('CLK100MHZ', 'input'),
    port('rst', 'input'),
    port('rst_n', 'input'),
    port('a', 'input', 3),
    port('y', 'output'),
  ]);
  assert.deepEqual(places, { CLK100MHZ: 'clk0', rst: 'btnC0', rst_n: 'sw0', a: 'sw1,sw2,sw3', y: 'led0' });
});

test('a pin the xdc names wins, and nobody else gets it', () => {
  const xdc = parseXdc('set_property PACKAGE_PIN V17 [get_ports b]');
  const { places, errors } = wire([port('a', 'input'), port('b', 'input')], xdc);
  assert.deepEqual([places, errors], [{ a: 'sw1', b: 'sw0' }, []]);
});

test('lines left from another design do not hold their pins', () => {
  const xdc = parseXdc('set_property PACKAGE_PIN V17 [get_ports old]');
  assert.equal(wire([port('a', 'input')], xdc).places.a, 'sw0');
});

test('more bits than the board has stay unwired and are named', () => {
  const { left, errors, map } = wire([port('q', 'output', 18)]);
  assert.deepEqual([left, errors, map.q.length], [['q[16]', 'q[17]'], [], 16]);
});

test('the written lines read back as the same pins', () => {
  const ports = [port('x', 'input', 4, { offset: 2 }), port('ok', 'output')];
  const { pins } = autoPins(ports, NONE);
  const back = parseXdc(pinLines(pins));
  assert.deepEqual(back.errors, []);
  assert.deepEqual(bindPorts(ports, back).errors, []);
  assert.deepEqual(
    back.pins.map((p) => `${p.pin} ${p.port} ${p.bit}`),
    pins.map((p) => `${p.pin} ${p.port} ${p.bit}`),
  );
});

test('labels join neighbours in either direction and stop where the order breaks', () => {
  const at = (element, pairs) => pairs.map(([index, src]) => ({ element, index, src, bit: src, name: `p[${src}]` }));
  const texts = (entries) => groupPorts({ p: entries }).map((g) => g.text);
  assert.deepEqual(
    texts(
      at('sw', [
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
    ),
    ['p[2:0]'],
  );
  assert.deepEqual(
    texts(
      at('sw', [
        [0, 2],
        [1, 1],
        [2, 0],
      ]),
    ),
    ['p[0:2]'],
  );
  assert.deepEqual(
    texts(
      at('led', [
        [0, 0],
        [1, 1],
        [5, 2],
      ]),
    ),
    ['p[2]', 'p[1:0]'],
  );
});
