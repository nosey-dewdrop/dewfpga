// neighbouring bits of one port on neighbouring leds or switches read as one name, led[15:0], not sixteen.
// map: port -> [{ element, index, src, name }] as bindPorts returns it
const RUNS = new Set(['led', 'sw']);

function runText(port, run) {
  if (run.length === 1) return run[0].name ?? port;
  return `${port}[${run[0].src ?? run[0].bit}:${run.at(-1).src ?? run.at(-1).bit}]`;
}

// a run goes on while the element and the source index both move by one, in a direction that stays
function split(entries) {
  const sorted = [...entries].sort((a, b) => b.index - a.index);
  const runs = [];
  for (const e of sorted) {
    const run = runs.at(-1),
      prev = run?.at(-1);
    const step = prev && (e.src ?? e.bit) - (prev.src ?? prev.bit);
    const joins =
      prev && prev.index - e.index === 1 && Math.abs(step) === 1 && (run.step === undefined || run.step === step);
    if (joins) {
      run.step = step;
      run.push(e);
    } else runs.push([e]);
  }
  return runs;
}

export function groupPorts(map) {
  const groups = [];
  for (const [port, entries] of Object.entries(map)) {
    const kinds = Map.groupBy ? Map.groupBy(entries, (e) => e.element) : byElement(entries);
    for (const [element, list] of kinds) {
      if (element === 'dp') continue;
      if (RUNS.has(element)) {
        for (const run of split(list))
          groups.push({ element, from: run[0].index, to: run.at(-1).index, text: runText(port, run) });
        continue;
      }
      const sorted = [...list].sort((a, b) => b.index - a.index);
      groups.push({ element, from: sorted[0].index, to: sorted.at(-1).index, text: runText(port, sorted) });
    }
  }
  return groups;
}

function byElement(entries) {
  const kinds = new Map();
  for (const e of entries) kinds.set(e.element, [...(kinds.get(e.element) || []), e]);
  return kinds;
}
