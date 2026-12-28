// how the workspace was left: widths, heights and closed panels, kept in this browser
const KEY = 'dewfpga.layout';

export function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
export function save(part) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...part }));
  } catch {
    /* a full storage keeps the default */
  }
}
