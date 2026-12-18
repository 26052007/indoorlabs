# INDOORLABS

**An Intel 8086 trainer kit that runs in your browser.**

### 👉 Live site: [indoorlabs.pages.dev](https://indoorlabs.pages.dev)

Free, no sign-up, works on a laptop or a phone, and keeps working offline once you have opened it.

[![INDOORLABS landing page](docs/screens/landing.jpg)](https://indoorlabs.pages.dev)

---

## Why this exists

If you study microprocessors in college, you probably meet the 8086 on a trainer kit. Those kits are expensive, so they live in the lab. You get a few hours with one on lab day, shared with the rest of your bench, and then it goes back in the cupboard until next week.

I wanted every student to have a kit of their own. INDOORLABS is a virtual version: an 8086 emulator and a copy of a real trainer kit, running in the browser, so you can practise the lab experiments as long as you like, from wherever you are.

It was developed at **IIIT Allahabad** by [Sudhanshu Kalekinge](https://www.linkedin.com/in/sudhanshu-kalekinge-7561b3356/).

## What you can do with it

There are three ways in, plus the experiments and some manuals.

**Pro Mode** (`/pro`) is a modern editor for 8086 assembly.
- Syntax colours, autocomplete and live error messages as you type.
- Run, step one instruction at a time, and step *back* (up to 20,000 steps).
- Click to set breakpoints, and watch registers, flags and memory change. Registers and memory bytes are editable.
- A Stop button that always works, so a program stuck in a loop can't freeze the page.
- Open and save `.asm` files, or send your program to the kit with "Run on kit".

**Traditional Mode** (`/kit`) is the kit as it is in the lab.
- A 20×4 character LCD with the `ET-86LCD` prompt, RESET and STEP keys, and a monitor you type commands into: `A` assemble, `U` unassemble, `D` dump memory, `E` edit memory, `R` registers, `G` go, `T` trace. Numbers are hex, as on the real kit.
- Type on your PC keyboard (F9 is RESET, F8 is STEP). On a phone you get a kit-style keypad.
- A simulated 8255 with two boards you can plug into it: the ET-KB 20-key keypad, and a board with 8 LEDs and 8 switches.
- Optional mechanical-keyboard click sounds, off until you turn them on.

**Learn** (`/learn`) teaches by letting you poke things.
- A scroll-driven tour where the kit comes apart into its layers.
- A ten-step lesson that adds two numbers on the kit. As you scroll, the real monitor types each step, so what you see is what the kit would show.
- Small interactive demos: segment addressing (how the BIU makes a 20-bit address), a flags playground that runs the real CPU, and an 8255 control-word explorer.

**Experiments and manuals**
- The six experiments from the MPIP lab manual are preloaded, with their sample data and the answers they should give. Each one loads into Pro Mode or onto the kit with one click. A seventh experiment covers the 8255, the keypad and the LEDs.
- Four short PDF manuals you can download: kit monitor and commands, the 20-key keypad module, an 8255 study card, and an 8086 instruction reference.

## Screenshots

| Traditional Mode | Pro Mode |
| --- | --- |
| ![Traditional Mode with the 8255 boards](docs/screens/kit.jpg) | ![Pro Mode after running a program](docs/screens/pro.jpg) |

| Learn: the exploded kit | Learn: the guided lesson |
| --- | --- |
| ![The kit coming apart in layers](docs/screens/learn-layers.jpg) | ![The add-two-numbers lesson](docs/screens/learn-lesson.jpg) |

On a phone, both modes work in full:

![Traditional Mode and Pro Mode on a phone](docs/screens/phone.jpg)

## How it works

Everything runs in your browser. There is no server to talk to, no account, and no analytics. The site is a static export, so it is just files.

```mermaid
flowchart LR
  UI["Pro Mode page"] <--> W1["worker.ts<br/>(Web Worker)"] --> S["Session"] --> M["Machine"] --> CPU["CPU8086"]
  K["Traditional Mode page"] <--> W2["kit-worker.ts<br/>(Web Worker)"] --> KM["KitMonitor"] --> CPU
  M --> P["Peripherals<br/>(8255 + boards)"]
  KM --> P
```

- **The CPU** (`src/emu/cpu.ts`) is plain TypeScript with no browser code in it, so it runs in a worker, on the page, or in Node for tests. It follows the 8086/8088, including odd corners like unmasked shift counts and `PUSH SP`, and it keeps a history so you can step backwards.
- **The assembler** (`src/emu/assembler.ts`) has two modes. Full mode is for Pro Mode: labels, `EQU`, `DB/DW/DD`, `DUP`, `PTR`, segments and readable error messages. Kit mode is one line at a time with hex numbers by default, like the kit's `A` command.
- **The kit monitor** (`src/emu/monitor.ts`) is my own take on the program in the kit's ROM: it reads keys, runs the commands above, and draws everything on a 20×4 screen. `INT AC` shows AL in the DATA field, `INT AE` shows AX in the ADDR field, `INT AB` is a short delay, and `INT 03` stops the program. These routines are defined by this project, not copied from the real ROM.
- **The 8255** (`src/emu/ppi.ts`) is modelled in mode 0 at the kit's addresses 8801H to 8807H. The keypad is a 3×8 matrix scanned through ports C and A, with key codes 00H to 13H.
- **Workers** keep the page smooth: programs run off the main thread, in slices, so Stop can interrupt them. A watchdog pauses a plain program after 5,000,000 instructions, since it is probably stuck.
- **Offline**: the build writes a service worker (`scripts/build-sw.cjs`) that caches the whole site, so after one visit it works without a connection. It can also be installed to your home screen.

## Built with

| What | Used for |
| --- | --- |
| [Next.js](https://nextjs.org) 16 (App Router, static export) and [React](https://react.dev) 19 | The site, routing and UI |
| [TypeScript](https://www.typescriptlang.org) | All the code, including the emulator |
| [Tailwind CSS](https://tailwindcss.com) 4 | Styling |
| [CodeMirror](https://codemirror.net) 6 | The Pro Mode editor |
| Web Workers | Running the emulator off the main thread |
| Web Audio API | Keyboard click sounds, generated on the fly (there are no audio files) |
| Service worker and web app manifest | Offline use and installing as an app |
| [Vitest](https://vitest.dev) | Unit tests |
| [tsx](https://tsx.is) | Running the TypeScript test scripts |
| [Cloudflare Pages](https://pages.cloudflare.com) | Hosting, on the free plan |
| Fonts from Google Fonts: Bricolage Grotesque, Hanken Grotesk, JetBrains Mono, Doto | Headings, text, code and the LCD, loaded through `next/font` |

The site's look is built on three colours: orange `#FF5500`, paper `#EAEAE6` and near-black `#0D0D0D`.

### How it was made

I directed the design and built this together with [Claude Code](https://claude.com/claude-code), an AI coding assistant. You will see its `Co-Authored-By` line on the commits. I mention it because you should know how a project was made when you judge it.

## Is the emulator right?

Emulators are easy to get subtly wrong, so the CPU is checked three ways:

1. **Hardware test suite.** [SingleStepTests/8088](https://github.com/SingleStepTests/8088) (v2) records what a real chip does for each instruction. The last full run passed 2,927,000 cases with 0 failures. The 8088 runs the same instruction set as the 8086. These tests check results, not clock timing.
2. **Comparison with NASM.** `npm run test:asm-nasm` assembles about 8,000 instruction forms with both NASM and this project's assembler, then runs both from the same random CPU state. The last run found no behaviour differences. (Byte encodings differ in a few places where NASM at `-O0` picks a longer form, which is expected.)
3. **The lab experiments.** `npm test` runs every lab program in both Pro Mode's engine and the kit monitor, and checks registers, flags and memory against the expected answers. There are 89 tests in total.

The two heavy checks (1 and 2) need things that are not in this repository (the SingleStepTests data, and NASM), so they are not part of `npm test`.

## Run it yourself

You need Node.js 20.9 or newer.

```bash
git clone https://github.com/26052007/indoorlabs.git
cd indoorlabs
npm install
npm run dev
```

Then open <http://localhost:3000>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run build` | Static export to `out/`, plus the service worker |
| `npm run build:manuals` | Rebuild the PDF manuals from `docs/manuals` (needs Playwright's Chromium, which is not installed by `npm install`) |
| `npm run build:icons` | Rebuild the app icons |
| `npm run test:cpu -- <path>/v2` | The SingleStepTests run, pointing at a clone of the test data (see above) |
| `npm run test:asm-nasm` | The NASM comparison (needs `nasm`) |

### Where things are

```
src/
  app/            Pages: / (landing), /pro, /kit, /learn
  components/
    pro/          The Pro Mode IDE
    kit/          The kit board, LCD, keypad and 8255 boards
    learn/        The Learn page parts and demos
    landing/      The landing page parts
  emu/            CPU, assembler, disassembler, kit monitor, 8255, workers
  content/        The lab experiments and the Learn lesson text
  audio/          Keyboard sound synthesis
tests/            Vitest tests
scripts/          Build scripts and the emulator checks
docs/             Kit notes, deploy guide, manual sources (HTML)
public/           Icons, manifest and the built PDF manuals
```

### Deploying

It is a static site, so any static host works. I use Cloudflare Pages: build command `npm run build`, output directory `out`, and `NODE_VERSION=22`. The steps are in [docs/deploy.md](docs/deploy.md).

## What it does not do (yet)

I would rather tell you than have you find out:

- **Only part of the kit's hardware is simulated.** The 8255 is modelled in mode 0 only, and only the 8255-I. The 8253 timer, 8259 interrupt controller, 8251 serial chip and the second 8255 are drawn on the board but do nothing, the 8087 and 8088 sockets are empty, and no peripheral raises interrupts.
- **It is not cycle-accurate.** It runs one instruction at a time, so there is no clock timing, bus timing or prefetch queue. The Learn page explains the BIU and EU, but the emulator does not model the queue.
- **The monitor is not the real ROM.** I built it from the kit's demo video and the interface manual. The commands and screens are close, but the real kit may differ in details.
- **Tested mostly in Chromium** (desktop, and a phone-sized window). I have not tried every browser or phone, so tell me if something breaks on yours.

## Ideas for later

Not promises, just things that would make it better: more of the kit's chips (the timer and interrupt controller first), 8255 modes 1 and 2, and more lab programs.

## Contributing

Bug reports, wrong answers and ideas are all welcome. Please open an issue. If you send a pull request:

1. Run `npm run typecheck`, `npm run lint` and `npm test` first.
2. If you change how the CPU behaves, say how you checked it.
3. Keep pull requests small and about one thing.

If you are a teacher or student and an experiment behaves differently from your real kit, that is exactly the kind of report I want.

## Credits and sources

- The lab programs follow the experiments in the MPIP lab manual.
- Details of the trainer kit (the ET-8086-AD-LCD) come from a public demo video of the kit and its keyboard interface manual. INDOORLABS is a separate project, and the board you see here is drawn from scratch with its own name.
- [SingleStepTests](https://github.com/SingleStepTests/8088) and [NASM](https://www.nasm.us) are used to check the emulator. Neither is included in this repository.
- Intel and 8086 are trademarks of Intel Corporation. This project is independent and is not affiliated with or endorsed by Intel or by the maker of the kit.

## Licence

MIT. See [LICENSE](LICENSE).

## Author

**Sudhanshu Kalekinge**, IIIT Allahabad
[LinkedIn](https://www.linkedin.com/in/sudhanshu-kalekinge-7561b3356/) · [GitHub](https://github.com/26052007) · skalekinge2007@gmail.com
