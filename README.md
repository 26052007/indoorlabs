# INDOORLABS

A browser-based Intel 8086 virtual lab, so students can run their
microprocessor lab experiments without a physical trainer kit.
Developed at IIIT Allahabad.

The site is a fully static Next.js export, hosted free on Cloudflare Pages.

## Status

Phase 1, the emulator core, is done:

- `src/emu/cpu.ts`: the 8086 CPU, including its undocumented behaviour
  (unmasked shift counts, `PUSH SP`, opcode aliases, `SALC`, `SETMO`, AAM 0,
  REP-negated IDIV). It also records history so you can step backwards.
- `src/emu/assembler.ts`: a two-mode assembler. Full mode is for the Pro IDE,
  with labels, `EQU`, `DB/DW/DD`, `DUP`, segments, `PTR` and clear error messages.
  Kit mode is one line at a time with a hex default, like the kit's `A` command.
- `src/emu/machine.ts`: runs a program with kit defaults and stops on
  `INT 3`, `HLT`, errors or a step limit.
- `src/content/experiments.ts`: the six lab-manual experiments with
  their inputs and expected results.
- `docs/kit-reference.md`: notes on the real ET-8086-AD-LCD kit.

Phase 2, Pro Mode (`/pro`), is done:

- CodeMirror editor with 8086 colours, completion, live error squiggles and
  click-to-set breakpoints (or F9).
- Runs in a Web Worker (`src/emu/worker.ts`) so endless loops never freeze the page;
  Stop works mid-run and a 5,000,000-instruction watchdog pauses stuck programs.
- 20×4 kit-style LCD, registers (click to edit), flags, and a memory viewer with
  editable bytes. Changes from the last step or run are highlighted.
- Run (F5), Step (F10), Step back (Shift+F10, up to 20,000 steps), Reset.
- All lab-manual programs one click away; programs save in the browser and
  open/save as `.asm` files.
- Phone layout with Code / Registers / Memory tabs and an instruction shortcut bar.

Phase 3, Traditional kit mode (`/kit`), is done:

- A kit monitor (`src/emu/monitor.ts`) on a 20×4 LCD with the `ET-86LCD` prompt:
  `A` assemble, `U` unassemble, `D` dump, `E` edit memory, `R` registers, `G` go, `T` trace.
  Numbers are hex, like the real kit. `INT AC`, `INT AE` and `INT AB` show values like the manual's programs expect.
- A board drawn after the ET-8086-AD-LCD, with working RESET and STEP keys.
- PC keyboard input (F9 RESET, F8 STEP); on phones a kit-style keypad plus the phone's own keyboard.
- A disassembler (`src/emu/disassembler.ts`), checked by round-tripping 40,000 random encodings
  through the assembler and against the CPU's own instruction lengths.
- Load a lab program into the kit from the picker, or press "Run on kit" in Pro Mode.

Phase 4 is the landing page (`/`). Phase 5 adds the four downloadable PDF manuals
(`public/manuals`, sources in `docs/manuals`), an installable PWA, and offline support
(`scripts/build-sw.cjs` precaches the whole export). See `docs/deploy.md` for Cloudflare Pages.

Phase 7 adds a typed-in hero with a scroll cue, Experiment 7 in Pro Mode (same 8255 and boards, INT AC/AE/AB shown on the Pro LCD), and a scroll-driven Learn page: preloader, zoom, exploded kit and a step-by-step "add two numbers" lesson that types into the real monitor.

Phase 6 adds the Learn hub (`/learn`), a simulated 8255 (mode 0) with the ET-KB keypad and an LED/switch board in Traditional Mode and Pro Mode (Experiment 7), and optional mechanical-keyboard sound with a mute toggle.

## Commands

```bash
npm install
npm run dev          # local dev server
npm test             # unit tests (vitest)
npm run typecheck
npm run lint
npm run build        # static export to out/
```

## How the emulator is checked

1. **Hardware test suite.** [SingleStepTests/8088](https://github.com/SingleStepTests/8088)
   v2 records real chip behaviour. Clone it, then run
   `npx tsx scripts/singlestep.ts <path>/v2`. Current result: 2,927,000 passed, 0 failed.
2. **NASM comparison.** `npm run test:asm-nasm` assembles about 8,000 instruction
   forms with both NASM and our assembler, then runs both from the same random
   CPU state. Current result: no behaviour differences. Encoding differs only where
   NASM `-O0` picks a longer form, which is expected.
3. **Lab experiments.** `npm test` runs every lab program and checks registers,
   flags and memory against the manual.

## Deploying

Cloudflare Pages, build command `npm run build`, output directory `out`.
