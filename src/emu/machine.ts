import { CPU8086, CS, DS, ES, SS, SP, physicalAddress } from './cpu';
import type { AsmResult } from './assembler';
import { Peripherals } from './ppi';

export type StopReason = 'breakpoint' | 'halted' | 'limit' | 'stopped' | 'error';

export interface RunResult {
  reason: StopReason;
  steps: number;
  message?: string;
}

export interface MachineDefaults {
  ds: number;
  es: number;
  ss: number;
  sp: number;
}

/**
 * Segment defaults when a program starts. They match the trainer-kit habit of
 * code at 1000:0100 and data at 0000:5000 (DS = 0000).
 */
export const KIT_DEFAULTS: MachineDefaults = { ds: 0x0000, es: 0x0000, ss: 0x0000, sp: 0xfffe };

/**
 * A CPU plus the "monitor" glue a student expects: INT 3 stops the program
 * like a breakpoint, a divide overflow is reported instead of crashing, and an
 * interrupt with no vector set stops with a clear message.
 */
export class Machine {
  readonly cpu = new CPU8086();
  private stop: { reason: StopReason; message?: string } | null = null;
  /** What the program last showed with INT AE (address field) and INT AC (data field), as on the kit's LCD. */
  addrField: number | null = null;
  dataField: number | null = null;
  /** True once the program has used a port. Such programs (waiting for keys or switches) are meant to loop, so the stuck-loop watchdog leaves them alone. */
  ioTouched = false;

  /** `periph` is the 8255 and its boards; the session owns it so a board stays selected across reloads. */
  constructor(readonly periph: Peripherals = new Peripherals()) {
    this.cpu.io = {
      read: (port) => ((this.ioTouched = true), this.periph.read(port)),
      write: (port, value) => {
        this.ioTouched = true;
        this.periph.write(port, value);
      },
    };
    this.cpu.interruptHook = (cpu, vector, kind) => {
      // The same monitor services the kit offers, so every program runs in both modes.
      if (kind === 'software') {
        if (vector === 0xac) return ((this.dataField = cpu.regs[0] & 0xff), true);
        if (vector === 0xae) return ((this.addrField = cpu.regs[0]), true);
        if (vector === 0xab) return true;
      }
      if (vector === 3) {
        this.stop = { reason: 'breakpoint', message: 'BREAK AT INT 03' };
        cpu.stopRequested = true;
        return true;
      }
      if (kind === 'exception' && vector === 0) {
        this.stop = { reason: 'error', message: 'Divide overflow (INT 0): the quotient does not fit or the divisor is zero' };
        cpu.stopRequested = true;
        return true;
      }
      if (kind === 'trap') return false;
      const handler = cpu.read16(0, vector * 4) | cpu.read16(0, vector * 4 + 2);
      if (handler === 0) {
        this.stop = { reason: 'error', message: `INT ${vector.toString(16).toUpperCase().padStart(2, '0')}H has no handler on this kit` };
        cpu.stopRequested = true;
        return true;
      }
      return false;
    };
  }

  /** Copy an assembled program into memory and point CS:IP at its entry. */
  loadProgram(program: AsmResult, defaults: MachineDefaults = KIT_DEFAULTS): void {
    for (const c of program.chunks) this.cpu.load(c.segment, c.offset, c.bytes);
    this.prepare(program.entry.cs, program.entry.ip, defaults);
  }

  prepare(cs: number, ip: number, defaults: MachineDefaults = KIT_DEFAULTS): void {
    const { cpu } = this;
    cpu.sregs[CS] = cs;
    cpu.ip = ip;
    cpu.sregs[DS] = defaults.ds;
    cpu.sregs[ES] = defaults.es;
    cpu.sregs[SS] = defaults.ss;
    cpu.regs[SP] = defaults.sp;
    cpu.halted = false;
    cpu.clearHistory();
    this.stop = null;
    this.addrField = null;
    this.dataField = null;
  }

  poke(segment: number, offset: number, bytes: number[]): void {
    this.cpu.load(segment, offset, bytes);
  }

  peek(segment: number, offset: number, length: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < length; i++) out.push(this.cpu.mem[physicalAddress(segment, (offset + i) & 0xffff)]);
    return out;
  }

  /** Run until INT 3, HLT, an error, or `limit` instructions (the infinite-loop watchdog). */
  run(limit = 100_000): RunResult {
    this.stop = null;
    const r = this.cpu.run(limit);
    const stop = this.pendingStop();
    if (stop) return { reason: stop.reason, steps: r.executed, message: stop.message };
    if (r.reason === 'halted') return { reason: 'halted', steps: r.executed };
    if (r.reason === 'stopped') return { reason: 'stopped', steps: r.executed };
    return { reason: 'limit', steps: r.executed, message: `Stopped after ${limit.toLocaleString('en-US')} instructions: the program may be stuck in a loop` };
  }

  private pendingStop(): { reason: StopReason; message?: string } | null {
    return this.stop;
  }

  /** Execute one instruction. */
  step(): RunResult {
    this.stop = null;
    this.cpu.step();
    const stop = this.pendingStop();
    if (stop) return { reason: stop.reason, steps: 1, message: stop.message };
    return { reason: this.cpu.halted ? 'halted' : 'stopped', steps: 1 };
  }
}
