// a testbench whose design icarus cannot read runs on yosys' plain copy of it, says so, and leaves run open. a
// mistake in the testbench or in the design itself is still reported where it stands.
import * as playwright from 'playwright';

const base = process.env.BASE || 'http://localhost:4173/';
const browser = await playwright[process.env.BROWSER || 'chromium'].launch();
const errors = [];
let failed = 0;

function check(name, ok, seen = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(seen)}`}`);
}

const DESIGN = `module top #(parameter N = 1)(input logic [15:0] sw, output logic [15:0] led);
  always_comb begin
    led = 0;
    unique if (sw[0]) led = N;
    else if (sw[1]) led = 16'd2;
    else led = 16'd4;
  end
endmodule
`;
const bench = (dut) => `module tb;
  logic [15:0] sw, led;
  ${dut}
  initial begin
    $dumpfile("wave.vcd"); $dumpvars(0, tb);
    sw = 1; #5 $display("led %0d", led);
    sw = 2; #5 $display("led %0d", led);
    sw = 0; #5 $display("led %0d", led);
    $finish;
  end
endmodule
`;

try {
  const page = await browser.newPage({ viewport: { width: 1470, height: 755 } });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(base);
  await page.waitForFunction(() => window.dewfpga?.sim, null, { timeout: 120000 });

  // opens the two files with the testbench on show and waits for the live check and for a run
  async function open(design, testbench) {
    await page.evaluate(
      ([sv, tb]) => {
        const { files, setView } = window.dewfpga;
        setView('tb', false, false);
        files.set('design.sv', sv);
        files.set('tb.sv', tb);
        files.show('tb.sv');
      },
      [design, testbench],
    );
    await page.waitForFunction(() => window.dewfpga.lint.settled && !window.dewfpga.lint.pending, null, {
      timeout: 60000,
    });
    if (await page.locator('#run').isEnabled()) {
      await page.click('#run');
      await page.waitForFunction(
        () => window.dewfpga.pendingRequests === 0 && document.querySelector('#run').textContent === 'run',
        null,
        { timeout: 60000 },
      );
    }
    return page.evaluate(() => ({
      out: document.querySelector('#out').innerText,
      console: document.querySelector('#console').innerText,
      status: document.querySelector('#status').textContent,
      open: !document.querySelector('#run').disabled,
      diags: window.dewfpga.lint.diags,
    }));
  }

  const plain = await open(DESIGN, bench('top dut(.sw(sw), .led(led));'));
  check('the testbench runs on the plain copy', /led 1\s+led 2\s+led 4/.test(plain.out), plain);
  check('with a waveform', /signals/.test(plain.status), plain.status);
  check(
    'the note names the line icarus cannot read',
    /design\.sv:4: note \[sim-from-build\]/.test(plain.console),
    plain,
  );
  check(
    'run stays open, the note is only a warning',
    plain.open && plain.diags.every((d) => d.kind === 'warning'),
    plain,
  );

  const set = await open(DESIGN, bench('top #(.N(8)) dut(.sw(sw), .led(led));'));
  check(
    'a testbench that sets parameters is refused, not run on other ones',
    !set.open && /sim-from-build-parameters/.test(JSON.stringify(set.diags)),
    set,
  );

  const typo = await open(DESIGN, bench('top dut(.sw(sw), .led(led))'));
  check(
    'a mistake in the testbench is reported there',
    typo.diags.some((d) => d.kind === 'error' && d.file === 'tb.sv'),
    typo,
  );

  const broken = await open(DESIGN.replace("16'd4;", '16;d4'), bench('top dut(.sw(sw), .led(led));'));
  check(
    'a mistake in the design is reported there',
    !broken.open && broken.diags.some((d) => d.kind === 'error' && d.file === 'design.sv'),
    broken,
  );
  check('no page errors', !errors.length, errors);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
