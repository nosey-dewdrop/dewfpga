# dewfpga

Write SystemVerilog on an Apple Silicon Mac and flash a Digilent **Basys3**. No Vivado,
no virtual machine, no Rosetta. Use your own editor and your own design; labs are examples.

[Türkçe](README.tr.md)

```bash
curl -fsSL https://dewfpga.noseydewdrop.com/install | bash   # ~4 min, about 0.3 GB on disk, once
```

Save a `.sv` file anywhere and open it in VS Code. Click **▶ Run on Basys3**
in the editor's upper-right corner. Connect the board through its **PROG** USB port
and turn it on. No project folder, tasks file or pin file is needed for standard
Basys3 IO. If the button is missing, run `dewfpga vscode` once and reload VS Code.

```systemverilog
module my_design(input wire [3:0] sw, output wire [3:0] led);
    assign led = sw;
endmodule
```

The four switches now control the four LEDs. Change `sw` to `~sw` and Run again:
the LED behavior inverts. Other editors can use the same CLI:

```bash
dewfpga run ~/Desktop/my_design.sv
dewfpga run ~/Desktop/my_design.sv --build-only  # no board needed
```

Automatic pins recognize `clk` (100 MHz), `sw[15:0]`, `led[15:0]`,
`btnC`, `btnU`, `btnD`, `btnL`, `btnR`, `seg[6:0]`, `dp`, and `an[3:0]`.
Smaller vectors are fine; indices name the corresponding board controls.
Your module name and its internal logic are yours. Custom port names need a pin
file: `my_design.xdc` beside `my_design.sv`, the one `.xdc` in the folder that pins
those ports (a lab's `constraints.xdc`), or `--xdc path/to/pins.xdc`.

Run reads the chosen file and the modules it uses from the other `.sv`/`.v` files of
its folder (with the package files they name), never a file the design does not use.
Run on a submodule's file builds the one top that uses it. Inside a Vivado project,
Run builds the project: its files, its top, its `.xdc`. Literal include/data paths
must be relative, without spaces or `..`. `dewfpga sim` runs a separate testbench.
[Short setup guide](https://dewfpga.noseydewdrop.com/cli/).

`dewfpga bit` prints three lines and keeps the full place-and-route log in `<top>.log`:

```
xdc ok: 33 ports, all mapped.
pnr ok: 73 LUT, 27 FF, 278.71 MHz (PASS at 100.00 MHz)   (full log: blink.log)
blink.bit  2.2 MB
```

Use a flat folder of `.sv`/`.v` modules (an `.xdc` only for ports without a board name),
or run inside a Vivado project:
its `.xpr` selects the enabled design, constraint and simulation files. Commands from a
nested `.srcs` folder use the project root; outputs go there too. `dewfpga tops` lists
top candidates without writing files. The project's selected top wins unless you name
one: `dewfpga bit <top>`. In a flat folder, hierarchy and a unique matching `.xdc`
select the top; ambiguous candidates require a choice. A filename alone does not select it.
A testbench has no ports and instantiates the design; `$finish`/`$stop` in a design module
is an error. A file that holds only a package, an interface or typedefs is read too, each after
the files that declare a name it uses: a package before its users, a typedef file before the
interface that uses the type (one that another file `includes is read through the `include, not twice).
Example: `dewfpga new blink`.

## Waveforms

`dewfpga sim --wave` runs the testbench, then opens what it recorded in
[Surfer](https://surfer-project.org/), which `dewfpga install` puts in. `--wave=browser` opens it in a
page in the browser instead, Vivado's wave window without Vivado, and `--wave=both` opens both.
Both start with the testbench's own signals, the design under it to expand; the testbench's
checking (an `errors` counter, `exp_*` and `expected*` values, the variable a `for (int i ...)` declares) is left
out of that first view.

```bash
dewfpga sim --wave                  # the folder's one testbench, in Surfer
dewfpga sim tb_mux8 --wave=browser  # a testbench by name (or the design it tests: mux8), in the browser
dewfpga sim top_mux --wave=both     # Surfer and the browser
dewfpga wave tb_mux8.vcd            # a recording that is already there, in the browser
```

The last line of `dewfpga sim top_mux --wave` says what was simulated, with what, and where it
opened: `waveform: top_mux_tb.vcd, simulated by Icarus Verilog 13.0 (stable), opened in Surfer 0.7.0`.

The testbench needs nothing added, as in Vivado: no `$dumpfile`, no `$dumpvars`, no `$finish`.
`dewfpga sim` records every signal under the testbench into `<testbench>.vcd` (a testbench that
calls `$dumpvars` itself keeps its own file). Testbenches may sit in a `tb/` or `sim/` folder
beside the design, several in one file; each run starts at one of them (`dewfpga tops --sim`
lists them). A testbench with a free-running clock and no `$finish` stops at 1000 ns, where
Vivado's Run Simulation stops (`SIM_TIME=10us` runs it longer). Files without a `` `timescale ``
get Vivado's 1ns/1ps. A testbench that reports errors still opens: the waveform is where the
wrong value is found. A run that stops at a compile error opens nothing. `--wave --no-open` writes
what the viewer would get and opens nothing.

## Install

One line, no Node needed:

```bash
curl -fsSL https://dewfpga.noseydewdrop.com/install | bash
```

It puts the CLI in `~/.dewfpga` (sha256 compared with `dewfpga.tgz.sha256`, an integrity check, not a signature), links `dewfpga` into
Homebrew's bin and runs `dewfpga install`. Re-run the same line to update; `dewfpga uninstall`
removes what the installer built in `~/fpga` (yosys, nextpnr-xilinx, prjxray, chipdb, venv, the log),
`~/.dewfpga` and the link, and leaves anything else in `~/fpga`. Requirements: macOS on Apple Silicon
and Homebrew. The builds also need Apple's Command Line Tools (git, make, clang); the Homebrew installer
puts them in when they are missing, and both installers check and print the one line to run if either
is missing or Homebrew is off the PATH. Switching to the npm package later: remove
`$(brew --prefix)/bin/dewfpga` first, npm wants that path. An install made before 7 October 2026 keeps its
clones (1.5 GB, 1543 MB measured on 7 October) and is left as it is; `dewfpga uninstall && dewfpga install` gets the small one.

## What it installs

| Stage | Tool | From |
|---|---|---|
| simulation | iverilog | brew |
| synthesis | yosys 0.69 | source, pinned release |
| place & route | nextpnr-xilinx | source, pinned commit |
| fasm → frames | prjxray `fasm2frames` | source, pinned commit, venv |
| frames → .bit | prjxray `xc7frames2bit` | source |
| chipdb XC7A35T | `bbaexport` + `bbasm` | generated (~90 MB) |
| programming | openFPGALoader | brew |
| waveform viewer | Surfer | brew |

Vivado does six jobs in one window; six open-source tools do them here and `install.sh`
wires them together.

## Why a script?

Setting this chain up by hand took six hours. Six walls, none documented in one place:

1. **oss-cad-suite has no nextpnr-xilinx.** You download 497 MB to learn it only has
   ice40/ecp5/gowin. It must be built from source.
2. **Apple clang has no `-fopenmp`.** nextpnr needs `-DUSE_OPENMP=OFF`.
3. **PEP 668.** `pip install` into Homebrew Python is refused; a venv is required.
4. **prjxray needs `--recursive`.** Without it yaml-cpp / googletest / abseil are missing and cmake fails.
5. **cmake 4 rejects prjxray.** It needs `-DCMAKE_POLICY_VERSION_MINIMUM=3.5`.
6. **No prebuilt chipdb.** It is generated per device with `bbaexport.py` + `bbasm`.

Re-running the script skips finished steps. Log: `~/fpga/install.log`.

## Commands

```
dewfpga install                     install the toolchain (safe to re-run)
dewfpga check                       is every piece in place
dewfpga sim|bit|flash|clean [top]   build a flat folder or a Vivado project
dewfpga sim --wave[=browser|both]   simulate, then open the waveform in Surfer, the browser, or both
dewfpga wave [tb|file.vcd]          simulate if needed, then open the waveform in the browser
dewfpga tops [--sim]                list top candidates (--sim: the testbenches) without writing files
dewfpga vscode [--remove]           set up or remove the editor integration
dewfpga new <dir>                   blink example with a VS Code task (⌘⇧B = flash)
dewfpga uninstall                   remove what install built, the CLI and its link (your files and brew packages stay)
dewfpga mcp                         agent tools over standard input/output
dewfpga --version
```

For coding agents, `check`, `sim`, `bit` and `flash` accept `--json`, for example
`dewfpga sim --json --timeout=180`. Standard output contains one `dewfpga/result@1`
object; the process exit matches `exit_code`. Read `diagnostics` for source locations,
error codes and fix links, and `log.tail` when no structured diagnostic is available.
`artifacts` distinguishes new, cached and stale outputs; an old `.bit` is not proof
that the current build succeeded. Full protocol and limits: [agent interface](docs/agent-interface.md).

`dewfpga install` also builds an optional, isolated MCP SDK. Connect an MCP client
to `dewfpga mcp`; [setup and tool arguments](docs/agent-interface.md#mcp-server).

## Scope

- Board: Digilent **Basys3** (XC7A35T-1CPG236C) only. Another 7-series board would need its own
  chipdb (`DEVICE` in `install.sh`), part name (`PART`, `CHIPDB` in the Makefile) and openFPGALoader
  board name; nothing of that is wired up or tested.
- Platform: **macOS arm64**. Intel Mac and Linux are untested and refused by the script.
- The course's XDC files work as-is (`PACKAGE_PIN` + `IOSTANDARD`); pins the design does not use are ignored.
- Memories become distributed RAM (`-nobram`): fine at lab sizes, a VGA framebuffer would not fit. A memory marked
  `(* ram_style = "block" *)` or `(* rom_style = "block" *)` becomes a block RAM, which is not timed.
- `bit` refuses to write a bitstream when timing is not met. Without a `create_clock` in the XDC every clock is
  checked at 100 MHz, a divided one too, which Vivado does not time; a multiplier that Yosys puts in a DSP48E1
  with a register inside is not timed at all (nextpnr-xilinx). `sim` exits 1 when the testbench prints `$error`/`$fatal`.
- `flash` writes SRAM: the design is gone after a power cycle.

## Errors

When `sim`, `bit` or `flash` stops, it prints one line in one format, `file:line: ERROR [code]: message`,
then the fix and the address of that code's page. Every code, with what you saw, why, the fix and an
example: [the error catalog](https://dewfpga.noseydewdrop.com/errors/), generated from
`docs/errors.md` by `docs/errors-build.sh`.

## Tests

`test/run.sh` checks static analysis, golden `.fasm`, determinism, multi-file designs,
error paths, rebuild rules, idempotent install and the SystemVerilog probes in `test/sv`.
Board and clean-install checks may be skipped when their prerequisites are unavailable.
`--list` names
every check; `ONLY=regex test/run.sh` runs the ones whose name matches. `FULL=1 test/run.sh`
adds a clean install into a temp directory. CI runs the clean install, the suite and the npm package on a fresh
`macos-15` (Apple Silicon) GitHub runner on every push.

`test/fuzz/run.sh <first seed> <count>` is separate from the suite: `gen.py` writes a random design per seed
in the SystemVerilog DDCA teaches (every feature a switch, `--list` names them), `dewfpga sim` and `dewfpga bit`
run on it, the netlist is simulated with the same testbench, and the two traces are compared bit by bit. Its
last line counts the outcomes (`ok`, `silent-wrong`, `refused-coded`, `refused-uncoded`, `crash`, `sim-refused`).

Measured 2026-09-19 and 20 on an M2 with 8 GB: clean install 3 min 37 s to 4 min 17 s (three runs; since
then Yosys and yosys-slang are compiled too, about 10 minutes more), about 0.3 GB on disk (the optional agent SDK adds 51 MB; about 1 GB while it
builds, the installer asks for 2 GB free); second run 2.7 s; `bit` 4.6 s, peak 552 MB RAM; chipdb generation peak 859 MB RAM.
On the board, 19 and 20 September, five designs: the blink template, switches to LEDs, the Lab 2
adder/subtractor, the display counter and the traffic-light FSM, each built with `dewfpga flash`.
With yosys 0.69 the chain built by the script produces byte-identical `.frames` to the hand-built
chain that lit the LED; with another yosys the netlist differs and only the I/O placement is compared.
