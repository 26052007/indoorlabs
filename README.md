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

Traditional kit mode, the landing page and the Learn hub come next.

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
