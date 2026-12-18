import { assemble, type AsmError } from './assembler';
import { AX, BX, CS, CX, DX, OF, CF, PF, AF, ZF, SF, TF, IF, DF, REG16_NAMES, SEG_NAMES, physicalAddress } from './cpu';
import { Machine, type StopReason } from './machine';
import type { MemoryInit } from '../content/experiments';
import { Peripherals, type IoView, type ModuleId } from './ppi';

/**
 * Everything the Pro Mode IDE needs, without any browser APIs, so it can run
 * in a Web Worker and be unit tested in Node.
 *
 * A "session" owns one assembled program. Loading resets the machine, writes
 * the program and its input data, and stops at the first instruction. Running
 * happens in slices so the worker can still hear a Stop request.
 */

export type SessionStatus = 'empty' | 'ready' | 'running' | 'paused' | 'breakpoint' | 'halted' | 'error';

export const FLAG_BITS: { name: string; bit: number; title: string }[] = [
  { name: 'CF', bit: CF, title: 'Carry' },
  { name: 'PF', bit: PF, title: 'Parity' },
  { name: 'AF', bit: AF, title: 'Auxiliary carry' },
  { name: 'ZF', bit: ZF, title: 'Zero' },
  { name: 'SF', bit: SF, title: 'Sign' },
  { name: 'TF', bit: TF, title: 'Trap' },
  { name: 'IF', bit: IF, title: 'Interrupt' },
  { name: 'DF', bit: DF, title: 'Direction' },
  { name: 'OF', bit: OF, title: 'Overflow' },
];

export const MEMORY_WINDOW = 128;

export interface SessionView {
  status: SessionStatus;
  /** One-line explanation for the status bar and the LCD. */
  message: string;
  regs: number[];
  sregs: number[];
  ip: number;
  flags: number;
  /** Register, segment and flag names whose value changed in the last action. */
  changed: string[];
  /** True once the program has finished: HLT, INT 3 (the kit's "end"), or an error. Run starts again from the top. */
  ended: boolean;
  /** 1-based source line of the next instruction, if it belongs to the program. */
  line: number | null;
  instructions: number;
  canStepBack: boolean;
  memory: { segment: number; offset: number; bytes: number[]; changed: number[] };
  lcd: [string, string, string, string];
  /** The 8255-I and the board plugged into it. */
  io: IoView;
  errors: AsmError[];
  /** Program size in bytes, and where it was loaded. */
  program: { size: number; cs: number; ip: number } | null;
}

/** Instructions run per slice before the worker checks for Stop. */
export const SLICE = 25_000;
/** Watchdog: a run longer than this is treated as stuck. */
export const RUN_LIMIT = 5_000_000;
/** Steps kept for Step back. */
export const HISTORY = 20_000;

const hex = (v: number, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');
const pad20 = (s: string) => s.slice(0, 20).padEnd(20, ' ');

export class Session {
  private periph = new Peripherals();
  private machine = new Machine(this.periph);
  private lineByAddr = new Map<number, number>();
  private addrByLine = new Map<number, number>();
  private breakLines = new Set<number>();
  private breakAddrs = new Set<number>();
  private status: SessionStatus = 'empty';
  private message = 'Write a program, then press Assemble & run.';
  private errors: AsmError[] = [];
  private program: SessionView['program'] = null;
  private memSeg = 0x0000;
  private memOff = 0x5000;
  private before: { regs: number[]; sregs: number[]; ip: number; flags: number; mem: number[] } | null = null;
  private runExecuted = 0;
  private ended = false;
  private source = '';
  private inputs: MemoryInit[] = [];

  constructor() {
    this.machine.cpu.historyLimit = HISTORY;
  }

  /** Assemble `source`, reset the machine, load the program and its data, and stop at the entry point. */
  load(source: string, inputs: MemoryInit[] = []): boolean {
    this.source = source;
    this.inputs = inputs;
    const result = assemble(source);
    this.errors = result.errors;
    if (!result.ok) {
      this.status = 'error';
      const first = result.errors[0];
      this.message = first ? `Line ${first.line}: ${first.message}` : 'The program could not be assembled.';
      this.program = null;
      this.before = null;
      this.ended = false;
      return false;
    }
    this.periph.reset();
    this.machine = new Machine(this.periph);
    this.machine.cpu.historyLimit = HISTORY;
    this.machine.cpu.regs.fill(0);
    this.machine.loadProgram(result);
    for (const m of inputs) this.machine.poke(m.segment, m.offset, m.bytes);
    this.lineByAddr.clear();
    this.addrByLine.clear();
    for (const l of result.listing) {
      if (l.bytes.length === 0) continue;
      const a = physicalAddress(l.segment, l.offset);
      if (!this.lineByAddr.has(a)) this.lineByAddr.set(a, l.line);
      if (!this.addrByLine.has(l.line)) this.addrByLine.set(l.line, a);
    }
    this.refreshBreakAddrs();
    this.ended = false;
    this.program = { size: result.size, cs: result.entry.cs, ip: result.entry.ip };
    this.status = 'ready';
    this.message = `Assembled ${result.size} bytes at ${hex(result.entry.cs)}:${hex(result.entry.ip)}.`;
    this.before = null;
    return true;
  }

  setModule(m: ModuleId): void {
    this.periph.setModule(m);
  }

  setKey(code: number, down: boolean): void {
    this.periph.setKey(code, down);
  }

  setSwitches(v: number): void {
    this.periph.setSwitches(v);
  }

  /** Reload the last program from scratch (registers, memory and data). */
  reset(): boolean {
    if (!this.source) return false;
    return this.load(this.source, this.inputs);
  }

  get loaded(): boolean {
    return this.program !== null;
  }

  get isRunning(): boolean {
    return this.status === 'running';
  }

  setBreakpoints(lines: number[]): void {
    this.breakLines = new Set(lines);
    this.refreshBreakAddrs();
  }

  private refreshBreakAddrs(): void {
    this.breakAddrs = new Set();
    for (const l of this.breakLines) {
      const a = this.addrByLine.get(l);
      if (a !== undefined) this.breakAddrs.add(a);
    }
  }

  setMemoryWindow(segment: number, offset: number): void {
    this.memSeg = segment & 0xffff;
    this.memOff = offset & 0xffff;
  }

  /** Write bytes into memory (the memory editor). Not undone by Step back. */
  poke(segment: number, offset: number, bytes: number[]): void {
    this.machine.poke(segment & 0xffff, offset & 0xffff, bytes.map((b) => b & 0xff));
    // Edits become part of the program's inputs, so Reset keeps them.
    this.inputs = [...this.inputs, { segment, offset, bytes }];
  }

  /** Set a 16-bit register or segment register from the register panel. */
  setRegister(name: string, value: number): boolean {
    const cpu = this.machine.cpu;
    const v = value & 0xffff;
    const r = (REG16_NAMES as readonly string[]).indexOf(name);
    if (r >= 0) cpu.regs[r] = v;
    else {
      const s = (SEG_NAMES as readonly string[]).indexOf(name);
      if (s >= 0) cpu.sregs[s] = v;
      else if (name === 'IP') cpu.ip = v;
      else return false;
    }
    this.before = null;
    return true;
  }

  private capture(): void {
    const cpu = this.machine.cpu;
    this.before = {
      regs: Array.from(cpu.regs),
      sregs: Array.from(cpu.sregs),
      ip: cpu.ip,
      flags: cpu.getFlagsWord(),
      mem: this.machine.peek(this.memSeg, this.memOff, MEMORY_WINDOW),
    };
  }

  /** Execute one instruction. */
  step(): void {
    if (!this.loaded || this.status === 'running') return;
    if (this.ended || this.machine.cpu.halted) {
      this.message = 'The program has finished. Press Reset or Run to start again.';
      return;
    }
    this.capture();
    const r = this.machine.step();
    this.finish(r.reason, r.message, 1);
  }

  /** Undo one instruction. */
  stepBack(): void {
    if (!this.loaded || this.status === 'running') return;
    this.capture();
    if (this.machine.cpu.stepBack()) {
      this.ended = false;
      this.status = 'paused';
      this.message = 'Stepped back one instruction.';
    } else {
      this.message = 'Nothing to step back to.';
    }
  }

  /** Begin a run. Call `runSlice()` until it returns false. */
  startRun(): void {
    if (!this.loaded || this.status === 'running') return;
    if (this.machine.cpu.halted) {
      this.status = 'halted';
      this.message = 'The program has finished (HLT). Press Reset to run it again.';
      return;
    }
    this.capture();
    this.runExecuted = 0;
    this.status = 'running';
    this.message = 'Running…';
  }

  /** Run up to SLICE instructions. Returns true while the program is still running. */
  runSlice(): boolean {
    if (this.status !== 'running') return false;
    const cpu = this.machine.cpu;
    for (let i = 0; i < SLICE; i++) {
      // A breakpoint stops before its instruction runs, except the first one of a run.
      if (this.runExecuted > 0 && this.breakAddrs.has(physicalAddress(cpu.sregs[CS], cpu.ip))) {
        this.status = 'breakpoint';
        this.message = `Breakpoint on line ${this.currentLine() ?? '?'}.`;
        return false;
      }
      if (cpu.halted) {
        this.finish('halted', undefined, this.runExecuted);
        return false;
      }
      const r = this.machine.step();
      this.runExecuted++;
      if (r.reason !== 'stopped') {
        this.finish(r.reason, r.message, this.runExecuted);
        return false;
      }
      if (this.runExecuted >= RUN_LIMIT && !this.machine.ioTouched) {
        this.status = 'paused';
        this.message = `Paused after ${RUN_LIMIT.toLocaleString('en-US')} instructions: the program may be stuck in a loop.`;
        return false;
      }
    }
    return true;
  }

  /** Stop a run in progress (the Stop button). */
  stop(): void {
    if (this.status !== 'running') return;
    this.status = 'paused';
    this.message = `Stopped by you after ${this.runExecuted.toLocaleString('en-US')} instructions.`;
  }

  private finish(reason: StopReason, message: string | undefined, steps: number): void {
    this.ended = reason === 'halted' || reason === 'error' || (reason === 'breakpoint' && (message ?? '').startsWith('BREAK AT INT 03'));
    const count = `${steps.toLocaleString('en-US')} instruction${steps === 1 ? '' : 's'}`;
    switch (reason) {
      case 'breakpoint':
        this.status = 'breakpoint';
        this.message = `${message ?? 'Breakpoint'} after ${count}.`;
        break;
      case 'halted':
        this.status = 'halted';
        this.message = `Program finished (HLT) after ${count}.`;
        break;
      case 'error':
        this.status = 'error';
        this.message = message ?? 'The program stopped with an error.';
        break;
      default:
        this.status = 'paused';
        this.message = steps === 1 ? 'Stepped one instruction.' : `Paused after ${count}.`;
    }
  }

  private currentLine(): number | null {
    const cpu = this.machine.cpu;
    return this.lineByAddr.get(physicalAddress(cpu.sregs[CS], cpu.ip)) ?? null;
  }

  view(): SessionView {
    const cpu = this.machine.cpu;
    const regs = Array.from(cpu.regs);
    const sregs = Array.from(cpu.sregs);
    const flags = cpu.getFlagsWord();
    const bytes = this.machine.peek(this.memSeg, this.memOff, MEMORY_WINDOW);
    const changed: string[] = [];
    const memChanged: number[] = [];
    const b = this.before;
    if (b && this.loaded) {
      REG16_NAMES.forEach((n, i) => b.regs[i] !== regs[i] && changed.push(n));
      SEG_NAMES.forEach((n, i) => b.sregs[i] !== sregs[i] && changed.push(n));
      if (b.ip !== cpu.ip) changed.push('IP');
      for (const f of FLAG_BITS) if ((b.flags & f.bit) !== (flags & f.bit)) changed.push(f.name);
      bytes.forEach((v, i) => b.mem[i] !== v && memChanged.push(i));
    }
    return {
      status: this.status,
      message: this.message,
      regs,
      sregs,
      ip: cpu.ip,
      flags,
      changed,
      ended: this.ended,
      line: this.loaded ? this.currentLine() : null,
      instructions: cpu.instructionCount,
      canStepBack: this.loaded && cpu.historyLength > 0 && this.status !== 'running',
      memory: { segment: this.memSeg, offset: this.memOff, bytes, changed: memChanged },
      lcd: this.lcd(regs, sregs, cpu.ip),
      io: this.periph.view(),
      errors: this.errors,
      program: this.program,
    };
  }

  /** The 20×4 status LCD, in the style of the trainer kit. */
  private lcd(regs: number[], sregs: number[], ip: number): [string, string, string, string] {
    if (!this.loaded) {
      if (this.status === 'error') return [pad20('ET-86LCD'), pad20('ASSEMBLY ERROR'), pad20(this.errors[0] ? `LINE ${this.errors[0].line}` : ''), pad20('')];
      return [pad20('ET-86LCD'), pad20('INDOORLABS PRO'), pad20(''), pad20('READY')];
    }
    const status: Record<SessionStatus, string> = {
      empty: 'READY',
      ready: 'LOADED',
      running: 'RUNNING...',
      paused: 'PAUSED',
      breakpoint: this.message.startsWith('BREAK AT') ? 'BREAK AT INT 03' : 'BREAKPOINT',
      halted: 'HALTED',
      error: 'ERROR',
    };
    const { addrField, dataField } = this.machine;
    const shown = addrField !== null || dataField !== null;
    return [
      pad20(`AX=${hex(regs[AX])} BX=${hex(regs[BX])}`),
      pad20(`CX=${hex(regs[CX])} DX=${hex(regs[DX])}`),
      // A program that calls INT AE / INT AC owns this row, like the ADDR / DATA fields on the kit.
      pad20(shown ? `ADDR ${addrField === null ? '----' : hex(addrField)} DATA ${dataField === null ? '--' : hex(dataField, 2)}` : `CS:IP ${hex(sregs[CS])}:${hex(ip)}`),
      pad20(status[this.status]),
    ];
  }
}
