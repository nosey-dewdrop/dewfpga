#!/usr/bin/env bash
# dewfpga install: Basys3 (XC7A35T) toolchain on macOS Apple Silicon, no Vivado.
#
#   SystemVerilog -> yosys (+ yosys-slang) -> nextpnr-xilinx -> prjxray -> openFPGALoader -> Basys3
#
# One command. Safe to re-run: finished steps are skipped (by their stamps and artefacts, no git needed).
# Everything goes under $FPGA_HOME (default ~/fpga), and only the chain that runs stays there (~300 MB): the
# sources, the build trees and the other FPGA families are removed after each build. System Python is never touched.
# Steps: 0 environment, 1 Homebrew packages, 2 nextpnr-xilinx, 3 Python venv, 4 prjxray,
#        5 chipdb, 6 yosys, 7 yosys-slang (the SystemVerilog reader plugin for yosys), 8 verify.
#
# Usage:  ./install.sh            (or: dewfpga install)
#         FPGA_HOME=/elsewhere ./install.sh
#         ./install.sh --help
set -euo pipefail
case "${1:-}" in -h|--help|help) sed -n '2,14s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"; exit 0 ;; esac
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

export FPGA_HOME="${FPGA_HOME:-$HOME/fpga}"
# one compile job per ~3 GB of RAM (a nextpnr object peaks near that), never more than the cores. 8 GB -> 2 jobs.
if [ -z "${JOBS:-}" ]; then
    MEM_GB=$(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1073741824 )); NCPU=$(sysctl -n hw.ncpu 2>/dev/null || echo 4)
    JOBS=$(( MEM_GB / 3 )); [ "$JOBS" -ge 1 ] || JOBS=1; [ "$JOBS" -le "$NCPU" ] || JOBS=$NCPU
fi
DEVICE="xc7a35tcpg236-1"                # Basys3
CHIPDB_NAME="xc7a35t"

# Pinned sources: the LED lit with exactly these commits on 2026-09-19.
NEXTPNR_URL="https://github.com/openXC7/nextpnr-xilinx.git"
NEXTPNR_SHA="3fd78784c7788f93f276358edf5477221cc6c179"
PRJXRAY_URL="https://github.com/f4pga/prjxray.git"
PRJXRAY_SHA="c9f02d8576042325425824647ab5555b1bc77833"
# yosys: the release tarball, checked against its SHA-256. Homebrew carries only the newest yosys, and each new one can
# stop the plugin below from compiling and reword the messages dewfpga translates (0.71 did both), so the chain
# has its own copy in $FPGA_HOME/yosys. A yosys from Homebrew is neither used nor touched.
YOSYS_VERSION="0.69"
YOSYS_URL="https://github.com/YosysHQ/yosys/releases/download/v$YOSYS_VERSION/yosys.tar.gz"
YOSYS_SHA256="6dad6412cae417f5a53e2c943c2aee160162cfc1bdd31669230da1b7e3522571"
# yosys-slang: yosys 0.69 has no read_slang ("No such command or cell type: read_slang"), the plugin adds it.
SLANG_URL="https://github.com/povik/yosys-slang.git"
SLANG_SHA="96767863835f3c862cea9c63052b2ce9d0b55884"

BREW_PKGS=(openfpgaloader icarus-verilog surfer cmake ninja eigen boost bison flex pkg-config python@3.14)
# Versions that worked on 2026-09-19. Brew packages can't be pinned (tested with openFPGALoader 1.1.1, iverilog 13.0;
# surfer 0.7.0, the waveform viewer dewfpga sim --wave opens, on 2026-11-04).
PIP_PKGS=(fasm==0.0.2.post88 pyyaml==6.0.3 textx==4.4.0 simplejson==4.1.2 intervaltree==3.2.1 numpy==2.5.3 pyjson5==2.0.1)

# ---------------------------------------------------------------- helpers
T0=$(date +%s)
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then B=$'\033[1m' G=$'\033[32m' Y=$'\033[33m' R=$'\033[31m' N=$'\033[0m'; else B='' G='' Y='' R='' N=''; fi
# the size of what install built under $FPGA_HOME (only its own entries: ~/fpga may hold the student's other folders)
chain_mb() { local e n t=0; for e in nextpnr-xilinx prjxray yosys yosys-slang chipdb venv mcp-venv install.log; do [ -e "$FPGA_HOME/$e" ] || continue; n=$(du -sm "$FPGA_HOME/$e" 2>/dev/null | cut -f1); t=$(( t + ${n:-0} )); done; echo "$t"; }
step()  { printf '\n%s[%s] %s%s  (+%ds, %s MB)\n' "$B" "$1" "$2" "$N" "$(( $(date +%s) - T0 ))" "$(chain_mb)"; }
ok()    { printf '    %s✓%s %s\n' "$G" "$N" "$*"; }
skip()  { printf '    %s↷%s %s (already there, skipped)\n' "$Y" "$N" "$*"; }
die()   { printf '\n%sERROR:%s %s\n' "$R" "$N" "$*" >&2; exit 1; }

# brew.sh installs Homebrew into /opt/homebrew (Apple Silicon) or /usr/local (Intel). `command -v brew` fails on a
# Mac that has it when the "Next steps" lines the Homebrew installer printed were never pasted: the shell does not
# look in /opt/homebrew/bin. That is not "Homebrew missing", and the fix is one line, not a second install.
# The candidates are only tested with -x, never run. DEWFPGA_BREW_PATHS (test only, test/run.sh points it at
# stubs) is a space-separated list of candidate paths; the real two have no space, so it does not take one either.
BREW_INSTALL_LINE="/bin/bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\""
need_brew() {
    local found b
    found=$(command -v brew || true)
    if [ -n "$found" ]; then
        case $found in
            */usr/local/bin/brew)
                die "the brew command on your PATH is $found, the Intel Homebrew location. This installer needs the Apple Silicon Homebrew in /opt/homebrew. If /opt/homebrew/bin/brew exists, put /opt/homebrew/bin before /usr/local/bin on your PATH using Homebrew's Next steps; otherwise install it: $BREW_INSTALL_LINE (https://docs.brew.sh/Installation)" ;;
            *) return 0 ;;
        esac
    fi
    for b in ${DEWFPGA_BREW_PATHS:-/opt/homebrew/bin/brew /usr/local/bin/brew}; do
        [ -x "$b" ] || continue
        case $b in
            */opt/homebrew/bin/brew)
                die "Homebrew is installed ($b) but not on your PATH: the lines the Homebrew installer printed under \"Next steps\" were not pasted (they put ${b%/brew} on the PATH, see https://docs.brew.sh/Installation). Put it there, open a new terminal window and run this again:
    echo 'export PATH=\"${b%/brew}:\$PATH\"' >> ~/.zprofile" ;;
            *)
                die "an Intel Homebrew was found at $b (not on your PATH; it runs under Rosetta and would build Intel tools). On Apple Silicon install the arm64 Homebrew, it goes to /opt/homebrew:  $BREW_INSTALL_LINE   (https://brew.sh)" ;;
        esac
    done
    die "Homebrew missing. First:  $BREW_INSTALL_LINE   then paste the lines it prints under \"Next steps\", open a new terminal window and run this again   (https://brew.sh)"
}

# keep_only <dir> <relative paths...>: removes every entry under <dir> that is not one of the named paths or on the
# way to one. The tree is walked entry by entry (never rm -rf "$x"/* on a variable); an empty dir, / or an empty keep
# list is refused. This is what keeps the install at ~300 MB: the sources and build trees go once the binaries exist.
keep_only() {
    local dir=$1; shift
    # the refusal does not rely on die exiting: nothing below it runs for a refused dir, whatever die does
    if [ -z "${dir:-}" ] || [ "$dir" = / ] || [ ! -d "$dir" ] || [ $# -eq 0 ]; then
        die "keep_only: refusing to prune '${dir:-}' (needs an existing folder that is not /, and the paths to keep)"
        # shellcheck disable=SC2317  # reached only if die were ever changed not to exit
        return 1
    fi
    prune_walk "$dir" "" "$@"
}
# has_sources <dir>: true while a checkout or a build tree is still under <dir>, i.e. it was never pruned. The prunes
# below test this, not "did this run clone": an install that died in a build (Ctrl-C, sleep, a compiler error) is
# resumed by the next run with the checkout already there, and that run must prune it just like a first run does.
has_sources() { [ -d "$1/.git" ] || [ -e "$1/build/CMakeCache.txt" ]; }
prune_walk() {  # <dir> <folder under dir to walk, "" for dir itself> <keep...>
    local dir=$1 rel=$2 e c k verdict entries=(); shift 2
    while IFS= read -r -d '' e; do entries+=("$e"); done < <(find "$dir${rel:+/$rel}" -mindepth 1 -maxdepth 1 -print0)
    for e in ${entries[@]+"${entries[@]}"}; do
        c=${e#"$dir/"}; verdict=remove
        for k in "$@"; do
            if [ "$c" = "$k" ]; then verdict=keep; break; fi
            case $k in "$c"/*) verdict=walk ;; esac
        done
        case $verdict in
            keep) ;;
            walk) if [ -d "$e" ] && [ ! -L "$e" ]; then prune_walk "$dir" "$c" "$@"; else rm -rf "$e"; fi ;;
            *) rm -rf "$e" ;;
        esac
    done
}

# Shallow-fetch one pinned commit. Same source even after the branch moves on.
# The arguments after the dir name the submodules to fetch (--depth 1, no recursion); "all" fetches every
# submodule recursively as before; "<path>=sparse:<subdir>" fetches that submodule as a blob-less partial clone
# with only <subdir> checked out (prjxray-db holds five FPGA families, 853 MB; the Basys3 needs artix7, 187 MB).
clone_pinned() {  # <url> <sha> <dir> [all | submodule-path | submodule-path=sparse:<subdir> ...]
    local url=$1 sha=$2 dir=$3 sub spath sdir surl ssha; shift 3
    # a checkout already at the pinned commit (an install that died after the clone) is resumed, not fetched again
    if [ -d "$dir/.git" ] && [ "$(git -C "$dir" rev-parse HEAD 2>/dev/null)" = "$sha" ] && [ "$(cat "$dir/.dewfpga-sha" 2>/dev/null)" = "$sha" ]; then
        skip "$dir @ ${sha:0:7}"; return
    fi
    rm -rf "$dir"
    git init -q "$dir"
    git -C "$dir" remote add origin "$url"
    git -C "$dir" fetch -q --depth 1 origin "$sha" \
        || die "could not fetch $url (no network? can you reach GitHub?)"
    git -C "$dir" -c advice.detachedHead=false checkout -q FETCH_HEAD
    for sub in "$@"; do
        case $sub in
            all)
                git -C "$dir" submodule update -q --init --recursive --depth 1 \
                    || die "could not fetch the submodules of $url (no network? can you reach GitHub?)" ;;
            *=sparse:*)
                spath=${sub%%=sparse:*}; sdir="$dir/$spath"
                ssha=$(git -C "$dir" ls-tree HEAD "$spath" | awk '{print $3}')
                surl=$(git config -f "$dir/.gitmodules" "submodule.$spath.url")
                [ -n "$ssha" ] && [ -n "$surl" ] || die "$spath is not a submodule of $url at ${sha:0:7}"
                git init -q "$sdir"
                git -C "$sdir" remote add origin "$surl"
                git -C "$sdir" sparse-checkout set --no-cone "${sub#*=sparse:}"
                git -C "$sdir" fetch -q --depth 1 --filter=blob:none origin "$ssha" \
                    || die "could not fetch $surl (no network? can you reach GitHub?)"
                git -C "$sdir" -c advice.detachedHead=false checkout -q FETCH_HEAD ;;
            *)
                git -C "$dir" submodule update -q --init --depth 1 "$sub" \
                    || die "could not fetch the $sub submodule of $url (no network? can you reach GitHub?)" ;;
        esac
    done
    echo "$sha" > "$dir/.dewfpga-sha"      # written last: a clone interrupted half-way is redone, not skipped
    ok "$dir @ ${sha:0:7}${1:+ (+$# submodule(s))}"
}

# ---------------------------------------------------------------- 0. environment
step 0 "Environment"
[ "$(id -u)" -ne 0 ] || die "do not run with sudo. Everything installs as your user under ~/fpga."
[ "$(uname -s)" = Darwin ] || die "this script is for macOS. Linux/Windows are not supported."
[ "$(uname -m)" = arm64 ]  || die "only Apple Silicon (arm64) is tested. Intel Mac not yet."
[[ $FPGA_HOME != *[[:space:]]* ]] || die "FPGA_HOME=$FPGA_HOME contains a space; the FPGA tools cannot handle that path."
# Apple's command line tools (git, make, clang): the source builds in steps 2, 4 and 6 need them. The Homebrew
# installer puts them in when they are missing (brew.sh install.sh: should_install_command_line_tools runs
# softwareupdate), so a Mac that got Homebrew the usual way has them; this catches a Homebrew copied over by
# Migration Assistant, or an install where the tools download failed.
xcode-select -p >/dev/null 2>&1 || die "Xcode Command Line Tools missing (the builds need git, make and clang). First:  xcode-select --install   (click Install in the window, then run this again)"
need_brew
mkdir -p "$FPGA_HOME"
FREE_GB=$(df -g "$FPGA_HOME" | awk 'NR==2{print $4}')
# measured on 2026-10-07, three clean installs: the build peaks at 811 to 834 MB (sources, build trees and the chipdb's .bba all present at once, step 5)
# and the pruned install is 237 MB; the check is that peak rounded up to whole GB, plus 1
[ "$FREE_GB" -ge 2 ] || die "only $FREE_GB GB free; the build peaks at about 850 MB (the install that stays is ~237 MB), so at least 2 GB are needed."
LOG="$FPGA_HOME/install.log"
exec > >(tee >(sed -u 's/\x1b\[[0-9;]*m//g' >> "$LOG")) 2>&1     # the log gets the text without colour codes
echo "    FPGA_HOME=$FPGA_HOME   JOBS=$JOBS   log: $LOG"
echo "    $(date)  $(sw_vers -productVersion)  $(uname -m)"

# ---------------------------------------------------------------- 1. brew
step 1 "Homebrew packages"
missing=()
for p in "${BREW_PKGS[@]}"; do
    brew list --formula "$p" >/dev/null 2>&1 && skip "$p" || missing+=("$p")
done
if [ ${#missing[@]} -gt 0 ]; then
    brew install "${missing[@]}"
    ok "${missing[*]}"
fi
BREW_PREFIX="$(brew --prefix)"
echo "    openFPGALoader $(openFPGALoader --Version 2>&1 | head -1 | awk '{print $NF}') · $(iverilog -V 2>&1 | head -1 | cut -d' ' -f1-4) · $(cmake --version | head -1)"
PY3="$BREW_PREFIX/opt/python@3.14/bin/python3.14"
[ -x "$PY3" ] || die "python@3.14 not found: $PY3"

# ---------------------------------------------------------------- 2. nextpnr-xilinx
# oss-cad-suite does NOT ship nextpnr-xilinx (497 MB wasted). Build from source.
step 2 "nextpnr-xilinx (from source, ~1.5 min)"
NEXTPNR_DIR="$FPGA_HOME/nextpnr-xilinx"
XRAYDB="$NEXTPNR_DIR/xilinx/external/prjxray-db/artix7"
# what the chain runs: the binary and the artix7 database (fasm2frames, the Makefile's F2B and check_xdc --pins read it).
# The sources and the build tree are pruned at the end of step 5 (the chipdb needs them once); this test is what skips
# the step afterwards, no git involved. A new pinned SHA or a missing artefact fetches and builds again.
nextpnr_ready() { [ "$(cat "$NEXTPNR_DIR/.dewfpga-sha" 2>/dev/null)" = "$NEXTPNR_SHA" ] && [ -x "$NEXTPNR_DIR/build/nextpnr-xilinx" ] && [ -s "$XRAYDB/$DEVICE/package_pins.csv" ]; }
nextpnr_fetch_build() {
    # submodules: nextpnr-xilinx-meta (bbaexport reads it) and prjxray-db with artix7 only; tests (nextpnr-tests) is never used
    clone_pinned "$NEXTPNR_URL" "$NEXTPNR_SHA" "$NEXTPNR_DIR" xilinx/external/nextpnr-xilinx-meta xilinx/external/prjxray-db=sparse:artix7
    if [ -x "$NEXTPNR_DIR/build/nextpnr-xilinx" ] && [ -x "$NEXTPNR_DIR/build/bbasm" ]; then
        skip "nextpnr-xilinx binary"
    else
        # USE_OPENMP=OFF is REQUIRED: Apple clang has no -fopenmp; cmake fails otherwise.
        cmake -S "$NEXTPNR_DIR" -B "$NEXTPNR_DIR/build" -G Ninja \
              -DARCH=xilinx -DCMAKE_BUILD_TYPE=Release \
              -DUSE_OPENMP=OFF -DBUILD_GUI=OFF -DBUILD_PYTHON=OFF -DBUILD_TESTS=OFF
        ninja -C "$NEXTPNR_DIR/build" -j"$JOBS" nextpnr-xilinx bbasm
        ok "nextpnr-xilinx + bbasm built"
    fi
}
if nextpnr_ready; then
    skip "nextpnr-xilinx @ ${NEXTPNR_SHA:0:7} (binary + artix7 database)"
else
    nextpnr_fetch_build
fi

# ---------------------------------------------------------------- 3. venv
# PEP 668: pip install into Homebrew Python is refused -> venv required.
step 3 "Python venv"
VENV="$FPGA_HOME/venv"
VPY="$VENV/bin/python"
# a brew Python upgrade breaks the old venv's symlink ("dead venv"); rebuild if it doesn't run.
if [ -x "$VPY" ] && ! "$VPY" -c "import sys" >/dev/null 2>&1; then
    echo "    venv is broken (Python upgraded?), rebuilding"; rm -rf "$VENV"
fi
[ -x "$VPY" ] || "$PY3" -m venv "$VENV"
if "$VPY" -c "import fasm, yaml, textx, simplejson, intervaltree" 2>/dev/null; then
    skip "fasm pyyaml textx simplejson intervaltree"
else
    "$VENV/bin/pip" install -q "${PIP_PKGS[@]}"
    ok "${PIP_PKGS[*]}"
fi
# a changed pin list re-installs: the check above only sees that the modules import
if [ "$(cat "$VENV/.pins" 2>/dev/null)" != "${PIP_PKGS[*]}" ]; then
    "$VENV/bin/pip" install -q "${PIP_PKGS[@]}" && echo "${PIP_PKGS[*]}" > "$VENV/.pins" && ok "python packages at the pinned versions"
fi

# ---------------------------------------------------------------- 4. prjxray
step 4 "prjxray (fasm2frames + xc7frames2bit, ~2 min)"
PRJXRAY_DIR="$FPGA_HOME/prjxray"
# what the chain runs: xc7frames2bit, utils/fasm2frames.py and the prjxray package (the venv's editable install points
# at $PRJXRAY_DIR/prjxray). The rest of the checkout and the build tree are pruned at the end of this step.
prjxray_ready() { [ "$(cat "$PRJXRAY_DIR/.dewfpga-sha" 2>/dev/null)" = "$PRJXRAY_SHA" ] && [ -x "$PRJXRAY_DIR/build/tools/xc7frames2bit" ] && [ -f "$PRJXRAY_DIR/utils/fasm2frames.py" ] && [ -f "$PRJXRAY_DIR/prjxray/__init__.py" ]; }
if prjxray_ready; then
    skip "prjxray @ ${PRJXRAY_SHA:0:7} (xc7frames2bit + fasm2frames)"
else
    # the six submodules CMakeLists.txt uses (add_subdirectory of the first five, sanitizers-cmake as CMAKE_MODULE_PATH);
    # fasm, yosys, python-sdf-timing and display_port (100 MB) are never built
    clone_pinned "$PRJXRAY_URL" "$PRJXRAY_SHA" "$PRJXRAY_DIR" third_party/abseil-cpp third_party/cctz third_party/googletest third_party/gflags third_party/yaml-cpp third_party/sanitizers-cmake
fi
if "$VPY" -c "import prjxray" 2>/dev/null; then
    skip "prjxray python package"
else
    "$VENV/bin/pip" install -q --no-deps -e "$PRJXRAY_DIR"      # --no-deps: its setup.py must not move the pins above
    ok "prjxray python package (editable)"
fi
if [ -x "$PRJXRAY_DIR/build/tools/xc7frames2bit" ]; then
    skip "xc7frames2bit"
else
    # CMAKE_POLICY_VERSION_MINIMUM=3.5 is REQUIRED: prjxray uses old cmake syntax
    # that cmake 4.x refuses without it.
    cmake -S "$PRJXRAY_DIR" -B "$PRJXRAY_DIR/build" \
          -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
          -DPRJXRAY_BUILD_TESTING=OFF
    cmake --build "$PRJXRAY_DIR/build" --target xc7frames2bit -j"$JOBS"
    ok "xc7frames2bit built"
fi
# the checkout and the build tree go whether this run or an earlier, interrupted one fetched them
if has_sources "$PRJXRAY_DIR"; then
    # setup.py + README.md stay (3 KB): a venv rebuilt after a brew Python upgrade re-runs the pip install -e above
    keep_only "$PRJXRAY_DIR" utils prjxray build/tools/xc7frames2bit setup.py README.md .dewfpga-sha
    ok "prjxray pruned to xc7frames2bit, utils/ and the python package ($(du -sm "$PRJXRAY_DIR" | cut -f1) MB)"
fi

# ---------------------------------------------------------------- 5. chipdb
# nextpnr-xilinx ships no prebuilt chipdb; it is generated per device.
step 5 "chipdb ($DEVICE, ~1 min, ~900 MB RAM)"
CHIPDB_DIR="$FPGA_HOME/chipdb"
CHIPDB_BIN="$CHIPDB_DIR/$CHIPDB_NAME.bin"
# the chipdb is generated by this nextpnr checkout's exporter: a new NEXTPNR_SHA means a new chipdb
if [ -s "$CHIPDB_BIN" ] && [ "$(cat "$CHIPDB_DIR/.sha" 2>/dev/null)" = "$NEXTPNR_SHA" ]; then
    skip "$CHIPDB_BIN"
else
    # the exporter needs the nextpnr-xilinx checkout (xilinx/python, constids.inc, the two submodules) and bbasm:
    # pruned after the last install, so an install whose chipdb went missing fetches and builds them again
    if ! { [ -x "$NEXTPNR_DIR/build/bbasm" ] && [ -f "$NEXTPNR_DIR/xilinx/python/bbaexport.py" ] && [ -d "$NEXTPNR_DIR/xilinx/external/nextpnr-xilinx-meta/artix7" ]; }; then
        echo "    the chipdb is generated from the nextpnr-xilinx checkout, which was pruned after the last install: fetching it again"
        rm -f "$NEXTPNR_DIR/.dewfpga-sha"
        nextpnr_fetch_build
    fi
    mkdir -p "$CHIPDB_DIR"
    BBA="$CHIPDB_DIR/$CHIPDB_NAME.bba"
    ( cd "$NEXTPNR_DIR" && "$VPY" xilinx/python/bbaexport.py \
        --xray xilinx/external/prjxray-db/artix7 \
        --metadata xilinx/external/nextpnr-xilinx-meta/artix7 \
        --device "$DEVICE" --constids xilinx/constids.inc --bba "$BBA" )
    "$NEXTPNR_DIR/build/bbasm" -l "$BBA" "$CHIPDB_BIN"
    echo "    build peak: $(chain_mb) MB under $FPGA_HOME (the .bba, the sources and the build trees all present)"
    rm -f "$BBA"                         # 268 MB intermediate; .bin is all we need
    echo "$NEXTPNR_SHA" > "$CHIPDB_DIR/.sha"
    ok "$CHIPDB_BIN ($(du -h "$CHIPDB_BIN" | cut -f1))"
fi
# the checkout and the build tree go whether this run or an earlier, interrupted one fetched them
if has_sources "$NEXTPNR_DIR"; then
    # the chipdb is built; what stays is the binary and the artix7 database for the 35t: the parts fasm2frames opens
    # (mapping/, xc7a50t/tilegrid.json is the 35t's fabric, xc7a35tcpg236-1/, the segbits/ppips .db files) without
    # the 100t/200t parts, gridinfo and harness (104 MB the Basys3 never reads)
    keep_only "$NEXTPNR_DIR" build/nextpnr-xilinx xilinx/external/prjxray-db/artix7 .dewfpga-sha
    rm -rf "$XRAYDB/xc7a100t" "$XRAYDB/xc7a200t" "$XRAYDB/gridinfo" "$XRAYDB/harness"
    ok "nextpnr-xilinx pruned to the binary and the artix7 database ($(du -sm "$NEXTPNR_DIR" | cut -f1) MB)"
fi

# ---------------------------------------------------------------- 6. yosys
# Built in src.new/ next to the copy in use, which is replaced only once the new yosys runs: a failed build keeps
# the earlier one. No Tcl, readline, zlib, libffi or bundled slang: the chain calls yosys with -p, and those would
# tie it to Homebrew libraries that move. After the build only bin/ and share/ stay.
step 6 "yosys $YOSYS_VERSION (synthesis, from source, ~5 min or more)"
YOSYS_DIR="$FPGA_HOME/yosys"
YOSYS_SRC="$YOSYS_DIR/src.new"
yosys_ready() {
    [ "$(cat "$YOSYS_DIR/.dewfpga-sha" 2>/dev/null)" = "$YOSYS_SHA256" ] \
    && [ -s "$YOSYS_DIR/share/yosys/xilinx/cells_sim.v" ] && "$YOSYS_DIR/bin/yosys" -V >/dev/null 2>&1
}
yosys_fetch() {
    [ "$(cat "$YOSYS_SRC/.dewfpga-sha" 2>/dev/null)" != "$YOSYS_SHA256" ] || { skip "yosys $YOSYS_VERSION sources"; return; }
    rm -rf "$YOSYS_SRC"
    mkdir -p "$YOSYS_SRC"
    curl -fsSL --retry 3 -o "$YOSYS_SRC/yosys.tar.gz" "$YOSYS_URL" \
        || die "could not fetch $YOSYS_URL (no network? can you reach GitHub?)"
    echo "$YOSYS_SHA256  $YOSYS_SRC/yosys.tar.gz" | shasum -a 256 -c - >/dev/null \
        || die "$YOSYS_URL is not the file this installer was tested with (its SHA-256 differs); nothing was built from it"
    tar -xzf "$YOSYS_SRC/yosys.tar.gz" -C "$YOSYS_SRC"
    echo "$YOSYS_SHA256" > "$YOSYS_SRC/.dewfpga-sha"      # written last, as in clone_pinned
    ok "yosys $YOSYS_VERSION sources (SHA-256 checked)"
}
yosys_build() {
    # flex from Homebrew: the scanner Apple's flex writes on macOS 15 does not match the FlexLexer.h yosys brings
    # GIT_CEILING_DIRECTORIES: yosys' cmake asks git for its version, and an FPGA_HOME inside a repository would answer
    GIT_CEILING_DIRECTORIES="$YOSYS_DIR" cmake -S "$YOSYS_SRC" -B "$YOSYS_SRC/build" -G Ninja \
        -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$YOSYS_DIR" -DYOSYS_USE_BUNDLED_LIBS=ON \
        -DBISON_EXECUTABLE="$BREW_PREFIX/opt/bison/bin/bison" -DFLEX_EXECUTABLE="$BREW_PREFIX/opt/flex/bin/flex" \
        -DYOSYS_ENABLE_UNIT_TESTS=OFF -DYOSYS_WITHOUT_SLANG=ON \
        -DYOSYS_WITHOUT_TCL=ON -DYOSYS_WITHOUT_READLINE=ON -DYOSYS_WITHOUT_EDITLINE=ON \
        -DYOSYS_WITHOUT_ZLIB=ON -DYOSYS_WITHOUT_LIBFFI=ON
    ninja -C "$YOSYS_SRC/build" -j"$JOBS"
    "$YOSYS_SRC/build/yosys" -V >/dev/null || die "the yosys that was just built does not run (log: $LOG)"
    # not --strip: slang.so finds yosys' functions by the names it would remove
    cmake --install "$YOSYS_SRC/build" >/dev/null
    echo "$YOSYS_SHA256" > "$YOSYS_DIR/.dewfpga-sha"
    yosys_ready || die "the installed yosys does not run: $("$YOSYS_DIR/bin/yosys" -V 2>&1 | head -1) (log: $LOG)"
}
if yosys_ready; then
    skip "yosys $YOSYS_VERSION"
else
    yosys_fetch
    yosys_build
    keep_only "$YOSYS_DIR" bin share .dewfpga-sha
    ok "yosys $YOSYS_VERSION built, sources removed ($(du -sm "$YOSYS_DIR" | cut -f1) MB kept)"
fi
PATH="$YOSYS_DIR/bin:$PATH"                # the steps below and dewfpga check use this yosys

# ---------------------------------------------------------------- 7. yosys-slang
# The plugin is compiled against the headers of the yosys above (yosys-config), so it is rebuilt when the pinned
# yosys moves: the stamp next to slang.so holds the `yosys -V` line it was built for.
# A rebuild never removes the slang.so that works today: the sources are fetched into src.new/ and built
# there, and build/slang.so is replaced only once yosys loads the new .so. A build that fails (no disk, no
# network, a compiler error) leaves the earlier plugin in place, and the next  dewfpga install  resumes in src.new/.
# After a build only build/slang.so, its stamp and .dewfpga-sha stay (the checkout is 130 MB, the plugin 8.5 MB).
step 7 "yosys-slang (SystemVerilog reader plugin, from source, ~3 min)"
SLANG_DIR="$FPGA_HOME/yosys-slang"
SLANG_SO="$SLANG_DIR/build/slang.so"
SLANG_STAMP="$SLANG_DIR/build/.dewfpga-yosys"
SLANG_SRC="$SLANG_DIR/src.new"             # clone_pinned's rm -rf only ever hits this dir, never build/
YOSYS_ID=$(yosys -V)
YOSYS_SHORT=$(cut -d' ' -f1-2 <<< "$YOSYS_ID")
# the one test a built plugin must pass. The help text is grepped: `yosys -p 'help read_slang'` exits 0 with no plugin loaded
# (grep without -q: with pipefail, -q would close the pipe early and yosys' SIGPIPE would count as a failed load)
slang_loads() { yosys -m "$1" -p 'help read_slang' 2>&1 | grep '^ *read_slang \[' >/dev/null; }
slang_pinned() { [ "$(cat "$SLANG_DIR/.dewfpga-sha" 2>/dev/null)" = "$SLANG_SHA" ]; }
# No .dewfpga-sha at all: the plugin was built by hand (section 3.6 of the manual, whose lines never write that
# file) or by an installer from before the file existed. A hand checkout is a git clone, so its HEAD says which
# commit the plugin is from: at the pin it is taken as the pinned plugin; at another commit it is built again.
slang_unpinned_by_hand() {
    [ ! -e "$SLANG_DIR/.dewfpga-sha" ] \
    && { [ ! -d "$SLANG_DIR/.git" ] || [ "$(git -C "$SLANG_DIR" rev-parse HEAD 2>/dev/null)" = "$SLANG_SHA" ]; }
}
if [ -s "$SLANG_SO" ] && slang_pinned && [ "$(cat "$SLANG_STAMP" 2>/dev/null)" = "$YOSYS_ID" ]; then
    skip "slang.so @ ${SLANG_SHA:0:7} (built for $YOSYS_SHORT)"
elif [ -s "$SLANG_SO" ] && { slang_pinned || slang_unpinned_by_hand; } && [ ! -e "$SLANG_STAMP" ] && slang_loads "$SLANG_SO"; then
    # a slang.so from before the stamp existed, or built by hand (section 3.6 of the manual): it passes the
    # same load test a fresh build must pass, so it is stamped for this yosys and pinned instead of built again
    # (a hand checkout next to it stays: it is the student's, not the installer's)
    echo "$YOSYS_ID" > "$SLANG_STAMP"
    echo "$SLANG_SHA" > "$SLANG_DIR/.dewfpga-sha"
    ok "slang.so already loads in $YOSYS_SHORT (read_slang); stamped @ ${SLANG_SHA:0:7}, not rebuilt"
else
    mkdir -p "$SLANG_DIR"
    if [ -d "$SLANG_DIR/.git" ] && [ "$(git -C "$SLANG_DIR" rev-parse HEAD 2>/dev/null)" != "$SLANG_SHA" ]; then
        echo "    the checkout at $SLANG_DIR is at $(git -C "$SLANG_DIR" rev-parse --short HEAD 2>/dev/null || echo 'no commit'), not the pinned ${SLANG_SHA:0:7}: the pinned plugin is built in src.new/ and the checkout goes with it"
    fi
    clone_pinned "$SLANG_URL" "$SLANG_SHA" "$SLANG_SRC" all
    # cmake runs INSIDE the checkout (cmake -B build .): slang's cmake asks `git remote get-url origin` in
    # the current directory for the GitHub prefix of its boost download; from any other directory the download
    # is the bare 'MikePopoloski/regex.git' and the configure stops.
    # Not fatal: the five steps above are complete without it; dewfpga check shows the row MISSING and
    # dewfpga install retries only this step (the clone is stamped, the build is not).
    if ( cd "$SLANG_SRC" && cmake -B build . -DCMAKE_BUILD_TYPE=Release -DBUILD_AS_PLUGIN=ON \
                                  -DYOSYS_CONFIG="$YOSYS_DIR/bin/yosys-config" \
         && make -C build -j"$JOBS" ) \
       && slang_loads "$SLANG_SRC/build/slang.so"; then
        mkdir -p "$SLANG_DIR/build"
        mv -f "$SLANG_SRC/build/slang.so" "$SLANG_SO"
        echo "$YOSYS_ID" > "$SLANG_STAMP"
        echo "$SLANG_SHA" > "$SLANG_DIR/.dewfpga-sha"
        keep_only "$SLANG_DIR" build/slang.so build/.dewfpga-yosys .dewfpga-sha      # src.new and an older checkout go
        ok "slang.so built, loads in $YOSYS_SHORT (read_slang); sources removed ($(du -sm "$SLANG_DIR" | cut -f1) MB kept)"
    elif [ -s "$SLANG_SO" ] && slang_loads "$SLANG_SO"; then
        printf '    %s✗%s yosys-slang did not rebuild for %s (the compiler lines above; log: %s). The slang.so built for %s is kept\n      at %s and dewfpga uses it as before; run  dewfpga install  again to retry only this step.\n' \
            "$R" "$N" "$YOSYS_SHORT" "$LOG" "$(cut -d' ' -f1-2 "$SLANG_STAMP" 2>/dev/null || echo 'an earlier yosys')" "$SLANG_SO"
    else
        printf '    %s✗%s yosys-slang did not build (the compiler lines above; log: %s). The rest of the chain is complete.\n      dewfpga check will show yosys-slang MISSING; run  dewfpga install  again to retry only this step.\n' "$R" "$N" "$LOG"
        [ ! -s "$SLANG_SO" ] || echo "      (the slang.so at $SLANG_SO does not load in $YOSYS_SHORT, so dewfpga check lists it but the reader will not run until a rebuild succeeds)"
    fi
fi

# ---------------------------------------------------------------- 7b. optional agent SDK
if [ "${DEWFPGA_SKIP_MCP:-}" != 1 ]; then
    if python3 "$HERE/templates/mcp_setup.py" install "$FPGA_HOME" "$PY3"; then
        echo "  ✓ mcp-venv (dewfpga mcp)"
    else
        echo "  note: the optional MCP SDK did not install; retry dewfpga install to enable dewfpga mcp. The CLI remains usable." >&2
    fi
fi

# ---------------------------------------------------------------- 8. verify
step 8 "Verify"
CLI="$HERE/bin/dewfpga"
echo "$FPGA_HOME" > "$(dirname "$CLI")/../.fpga_home"       # the CLI reads this, so FPGA_HOME=/elsewhere sticks
BIN_DIR="$BREW_PREFIX/bin"                 # Apple Silicon brew: user-writable, on PATH
resolve() { local f=$1 d; while [ -L "$f" ]; do d=$(cd "$(dirname "$f")" && pwd); f=$(readlink "$f"); [[ $f = /* ]] || f="$d/$f"; done; printf '%s' "$f"; }
if [ "$(resolve "$(command -v dewfpga 2>/dev/null || echo /nonexistent)")" = "$CLI" ]; then
    skip "dewfpga on PATH ($(command -v dewfpga))"          # npm -g or an earlier link
elif [ -w "$BIN_DIR" ]; then
    ln -sfn "$CLI" "$BIN_DIR/dewfpga" && ok "dewfpga -> $BIN_DIR/dewfpga (on PATH)"
else
    echo "    $BIN_DIR not writable; add to PATH:  export PATH=\"$(dirname "$CLI"):\$PATH\""
fi
"$CLI" check
# VS Code: the companion extension and the user tasks. Not part of the toolchain: no `code` command is one note,
# and a failure here (printed above its own line) never fails the install that just succeeded.
# DEWFPGA_SKIP_VSCODE=1 skips this automatic step (the tests set it so a test install never touches the real editor);
# an explicit `dewfpga vscode` still runs.
echo
if [ "${DEWFPGA_SKIP_VSCODE:-}" = 1 ]; then
    echo "    (DEWFPGA_SKIP_VSCODE=1: VS Code setup skipped. Later:  dewfpga vscode)"
else
"$CLI" vscode || echo "    (VS Code setup did not finish: the lines above; the toolchain is complete. Retry:  dewfpga vscode)"
fi
echo
echo "Total: $(( $(date +%s) - T0 )) s, ${FPGA_HOME/#$HOME/\~}: $(chain_mb) MB. Log: $LOG"
echo "Next:  dewfpga new blink && cd blink && dewfpga flash"
