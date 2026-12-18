import { assembleOne } from './assembler';
import { disassembleAt } from './disassembler';
import { Peripherals, type IoView, type ModuleId } from './ppi';
import { CPU8086, CS, DS, ES, SS, SP, REG16_NAMES, SEG_NAMES, physicalAddress, CF, PF, AF, ZF, SF, TF, IF, DF, OF } from './cpu';

/**
 * The INDOORLABS kit monitor: the program that runs on the trainer kit's
 * EPROM. It reads commands from a PC keyboard and shows everything on the
 * 20×4 LCD, one line at a time, like the ET-8086-AD-LCD.
 *
 * Commands (numbers are hex):
 *   A [addr]        assemble, one instruction per line; empty line ends
 *   U [addr]        unassemble (Enter for more)
 *   D [addr]        display memory (Enter for more)
 *   E [addr]        examine and change memory bytes
 *   R [reg]         show registers, or change one
 *   G [addr]        run until INT 3 or HLT
 *   T [addr]        trace one instruction (the STEP key does the same)
 *   H               help
 *
 * Monitor services a program can call:
 *   INT AC  show AL in the data field as two hex digits
 *   INT AE  show AX in the address field as four hex digits
 *   INT AB  short delay (debounce); registers are kept
 *   INT 03  end the program and return to the monitor
 */

export const COLS = 20;
export const ROWS = 4;
const SCROLLBACK = 300;
export const BANNER = 'ET-86LCD';
const PROMPT = '>';

type Mode =
  | { kind: 'prompt' }
  | { kind: 'assemble'; seg: number; off: number }
  | { kind: 'examine'; seg: number; off: number }
  | { kind: 'regedit'; name: string }
  | { kind: 'more'; next: () => void }
  | { kind: 'running' };

export interface KitScreen {
  /** Exactly ROWS strings of COLS characters. */
  rows: string[];
  /** Cursor position on the LCD, or null when hidden (while running). */
  cursor: { row: number; col: number } | null;
  running: boolean;
  /** What the keys do right now, for the on-screen hint. */
  hint: string;
  /** Mode name, so the phone keypad can show instruction shortcuts in A mode. */
  mode: Mode['kind'];
  instructions: number;
  /** The full assembler message behind a short LCD error, for the help line under the board. */
  detail: string | null;
  /** The 8255-I and whatever board is plugged into it. */
  io: IoView;
}

const h2 = (v: number) => (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
const h4 = (v: number) => (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');

/** Wrap text into LCD rows of COLS characters. */
function wrap(line: string): string[] {
  if (line.length === 0) return [''];
  const out: string[] = [];
  for (let i = 0; i < line.length; i += COLS) out.push(line.slice(i, i + COLS));
  return out;
}

export class KitMonitor {
  readonly cpu = new CPU8086();
  readonly periph = new Peripherals();
  private lines: string[] = [];
  private input = '';
  private mode: Mode = { kind: 'prompt' };
  /** Program output fields set by INT AE / INT AC. */
  private addrField: number | null = null;
  private dataField: number | null = null;
  private lastA = { seg: 0x1000, off: 0x0100 };
  private lastU = { seg: 0x1000, off: 0x0100 };
  private lastD = { seg: 0x0000, off: 0x5000 };
  private lastE = { seg: 0x0000, off: 0x5000 };
  private stopMessage: string | null = null;
  private runCount = 0;
  private detail: string | null = null;

  constructor() {
    this.cpu.interruptHook = (cpu, vector, kind) => this.service(cpu, vector, kind);
    this.cpu.io = {
      read: (port) => this.periph.read(port),
      write: (port, value) => this.periph.write(port, value),
    };
    this.reset();
  }

  // ----------------------------------------------------------------- reset

  /** The RESET key: registers back to their defaults, memory kept, monitor restarts. */
  reset(): void {
    const cpu = this.cpu;
    this.periph.reset();
    cpu.reset();
    cpu.sregs[CS] = 0x1000;
    cpu.ip = 0x0100;
    cpu.sregs[DS] = 0x0000;
    cpu.sregs[ES] = 0x0000;
    cpu.sregs[SS] = 0x0000;
    cpu.regs[SP] = 0xfffe;
    this.lines = [BANNER];
    this.input = '';
    this.mode = { kind: 'prompt' };
    this.addrField = null;
    this.dataField = null;
    this.stopMessage = null;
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

  /** Print a line above the prompt (used when a program arrives from Pro Mode). */
  announce(text: string): void {
    this.print(text);
  }

  /** Copy bytes into kit memory (used by "Load into kit" from Pro Mode). */
  load(segment: number, offset: number, bytes: number[]): void {
    this.cpu.load(segment, offset, bytes);
  }

  // ---------------------------------------------------------------- screen

  private print(text: string): void {
    this.lines.push(text);
    if (this.lines.length > SCROLLBACK) this.lines.splice(0, this.lines.length - SCROLLBACK);
  }

  private promptText(): string {
    switch (this.mode.kind) {
      case 'prompt':
        return PROMPT;
      case 'assemble':
        return `${h4(this.mode.seg)}:${h4(this.mode.off)} `;
      case 'examine': {
        const m = this.mode;
        return `${h4(m.seg)}:${h4(m.off)} ${h2(this.cpu.read8(m.seg, m.off))}-`;
      }
      case 'regedit': {
        return `${this.mode.name}=${h4(this.regValue(this.mode.name))} :`;
      }
      case 'more':
        return '';
      case 'running':
        return '';
    }
  }

  screen(): KitScreen {
    const running = this.mode.kind === 'running';
    const rows: string[] = [];
    for (const l of this.lines) rows.push(...wrap(l));
    let cursor: KitScreen['cursor'] = null;
    if (running) {
      rows.push(this.fieldsLine() ?? 'RUNNING...');
    } else if (this.mode.kind !== 'more') {
      const live = wrap(this.promptText() + this.input);
      const full = (this.promptText() + this.input).length;
      // The cursor sits after the text; at an exact multiple of COLS it moves to a fresh row.
      if (full > 0 && full % COLS === 0) live.push('');
      rows.push(...live);
      cursor = { row: 0, col: full % COLS };
    } else {
      rows.push('ENTER=MORE  ESC=END');
    }
    const visible = rows.slice(-ROWS);
    if (cursor) cursor.row = visible.length - 1;
    while (visible.length < ROWS) visible.push('');
    return {
      rows: visible.map((r) => r.padEnd(COLS, ' ')),
      cursor,
      running,
      hint: this.hint(),
      mode: this.mode.kind,
      instructions: this.cpu.instructionCount,
      detail: this.detail,
      io: this.periph.view(),
    };
  }

  private hint(): string {
    switch (this.mode.kind) {
      case 'prompt':
        return 'Type a command: A U D E R G T, or H for help';
      case 'assemble':
        return 'Type an instruction and press Enter. Empty line to finish.';
      case 'examine':
        return 'Type a new byte. Enter or Space: next address. Minus: go back. Esc: finish.';
      case 'regedit':
        return 'Type a new hex value and press Enter, or Esc to keep it.';
      case 'more':
        return 'Enter for more, Esc to finish.';
      case 'running':
        return 'Program running. Press RESET to stop it.';
    }
  }

  private fieldsLine(): string | null {
    if (this.addrField === null && this.dataField === null) return null;
    const a = this.addrField === null ? '    ' : h4(this.addrField);
    const d = this.dataField === null ? '  ' : h2(this.dataField);
    return `ADDR ${a}  DATA ${d}`;
  }

  // ------------------------------------------------------------------ keys

  /**
   * One key from the PC keyboard or the on-screen keypad. Printable keys are
   * single characters; others use KeyboardEvent names (Enter, Backspace,
   * Escape, ArrowDown).
   */
  key(k: string): void {
    if (this.mode.kind === 'running') return;
    this.detail = null;
    if (this.mode.kind === 'more') {
      if (k === 'Enter' || k === 'ArrowDown' || k === ' ') return this.mode.next();
      this.mode = { kind: 'prompt' };
      if (k.length === 1 && /[A-Za-z?]/.test(k)) this.input = k.toUpperCase();
      return;
    }
    if (k === 'Escape') return this.escape();
    if (k === 'Backspace') {
      this.input = this.input.slice(0, -1);
      return;
    }
    if (k === 'Enter') return this.enter();
    if (this.mode.kind === 'examine' && (k === ' ' || k === '-')) return this.examineMove(k === '-' ? -1 : 1);
    if (k.length !== 1) return;
    if (this.input.length >= 60) return;
    this.input += k.toUpperCase();
  }

  /** The STEP key: trace one instruction from the prompt. */
  stepKey(): void {
    if (this.mode.kind === 'running') return;
    if (this.mode.kind !== 'prompt') this.escape();
    this.print(`${PROMPT}T`);
    this.trace();
  }

  private escape(): void {
    if (this.mode.kind === 'prompt') {
      this.input = '';
      return;
    }
    // In E mode a byte already typed is kept, so nothing the student typed is lost.
    if (this.mode.kind === 'examine' && this.input.trim()) {
      const text = this.input.trim();
      this.print(this.promptText() + this.input);
      this.input = '';
      this.writeExamined(text);
      this.mode = { kind: 'prompt' };
      return;
    }
    if (this.mode.kind !== 'more') this.print(this.promptText() + this.input);
    this.input = '';
    this.mode = { kind: 'prompt' };
  }

  private enter(): void {
    const text = this.input.trim();
    const shown = this.promptText() + this.input;
    this.input = '';
    switch (this.mode.kind) {
      case 'prompt':
        this.print(shown);
        if (text) this.command(text);
        return;
      case 'assemble':
        return this.assembleLine(text, shown);
      case 'examine':
        this.print(shown);
        if (text && !this.writeExamined(text)) return;
        return this.examineMove(1, false);
      case 'regedit': {
        this.print(shown);
        const name = this.mode.name;
        this.mode = { kind: 'prompt' };
        if (text) {
          const v = parseHex(text);
          if (v === null) this.print('ERROR: NOT HEX');
          else this.setReg(name, v);
        }
        return;
      }
    }
  }

  // -------------------------------------------------------------- commands

  private command(text: string): void {
    const m = text.match(/^([A-Z?])\s*(.*)$/);
    if (!m) return this.print('ERROR: UNKNOWN CMD');
    const [, c, rest] = m;
    const arg = rest.trim();
    switch (c) {
      case 'A': {
        const a = this.address(arg, this.lastA.seg, this.lastA);
        if (!a) return;
        this.mode = { kind: 'assemble', seg: a.seg, off: a.off };
        return;
      }
      case 'U': {
        const a = this.address(arg, this.lastU.seg, this.lastU);
        if (!a) return;
        this.lastU = a;
        return this.unassemble(3);
      }
      case 'D': {
        const a = this.address(arg, this.lastD.seg, this.lastD);
        if (!a) return;
        this.lastD = a;
        return this.dump(3);
      }
      case 'E': {
        const a = this.address(arg, this.lastE.seg, this.lastE);
        if (!a) return;
        this.mode = { kind: 'examine', seg: a.seg, off: a.off };
        return;
      }
      case 'R': {
        if (!arg) return this.registers();
        const name = arg.toUpperCase();
        if (name === 'F' || name === 'FL') this.mode = { kind: 'regedit', name: 'FL' };
        else if ((REG16_NAMES as readonly string[]).includes(name) || (SEG_NAMES as readonly string[]).includes(name) || name === 'IP') this.mode = { kind: 'regedit', name };
        else this.print('ERROR: NO REGISTER');
        return;
      }
      case 'G': {
        if (arg) {
          const a = this.address(arg, this.cpu.sregs[CS], null);
          if (!a) return;
          this.cpu.sregs[CS] = a.seg;
          this.cpu.ip = a.off;
        }
        return this.go();
      }
      case 'T': {
        if (arg) {
          const a = this.address(arg, this.cpu.sregs[CS], null);
          if (!a) return;
          this.cpu.sregs[CS] = a.seg;
          this.cpu.ip = a.off;
        }
        return this.trace();
      }
      case 'H':
      case '?':
        for (const l of ['A ADDR  ASSEMBLE', 'U ADDR  UNASSEMBLE', 'D ADDR  DUMP MEMORY', 'E ADDR  EDIT MEMORY', 'R [REG] REGISTERS', 'G ADDR  GO', 'T       TRACE 1 STEP']) this.print(l);
        return;
      default:
        this.print('ERROR: UNKNOWN CMD');
    }
  }

  /** Parse "SEG:OFF" or "OFF". With no text, use `fallback`. */
  private address(arg: string, defaultSeg: number, fallback: { seg: number; off: number } | null): { seg: number; off: number } | null {
    if (!arg) {
      if (fallback) return { ...fallback };
      return { seg: this.cpu.sregs[CS], off: this.cpu.ip };
    }
    const parts = arg.split(':');
    if (parts.length > 2) return this.bad();
    const off = parseHex(parts[parts.length - 1]);
    const seg = parts.length === 2 ? parseHex(parts[0]) : defaultSeg;
    if (off === null || seg === null) return this.bad();
    return { seg, off };
  }

  private bad(): null {
    this.print('ERROR: BAD ADDRESS');
    return null;
  }

  // ---------------------------------------------------------------- A mode

  private assembleLine(text: string, shown: string): void {
    if (this.mode.kind !== 'assemble') return;
    const m = this.mode;
    if (!text) {
      this.print(shown);
      this.lastA = { seg: m.seg, off: m.off };
      this.mode = { kind: 'prompt' };
      return;
    }
    const r = assembleOne(text, m.seg, m.off);
    if ('error' in r) {
      this.print(shown);
      this.print(`ERROR: ${shortError(r.error)}`);
      this.detail = r.error;
      return;
    }
    if (r.bytes.length === 0) {
      this.print(shown);
      return;
    }
    this.cpu.load(m.seg, m.off, r.bytes);
    this.print(shown);
    this.mode = { kind: 'assemble', seg: m.seg, off: (m.off + r.bytes.length) & 0xffff };
    this.lastA = { seg: m.seg, off: this.mode.off };
  }

  // ---------------------------------------------------------------- U mode

  private unassemble(count: number): void {
    const { seg } = this.lastU;
    let { off } = this.lastU;
    for (let n = 0; n < count; n++) {
      const base = off;
      const d = disassembleAt((i) => this.cpu.read8(seg, (base + i) & 0xffff), base);
      this.print(`${h4(base)} ${d.text}`);
      off = (off + d.length) & 0xffff;
    }
    this.lastU = { seg, off };
    this.mode = { kind: 'more', next: () => this.unassemble(1) };
  }

  // ---------------------------------------------------------------- D mode

  private dump(rows: number): void {
    const { seg } = this.lastD;
    let { off } = this.lastD;
    for (let r = 0; r < rows; r++) {
      const bytes: string[] = [];
      for (let i = 0; i < 4; i++) bytes.push(h2(this.cpu.read8(seg, (off + i) & 0xffff)));
      this.print(`${h4(off)} ${bytes.join(' ')}`);
      off = (off + 4) & 0xffff;
    }
    this.lastD = { seg, off };
    this.mode = { kind: 'more', next: () => this.dump(1) };
  }

  // ---------------------------------------------------------------- E mode

  private writeExamined(text: string): boolean {
    if (this.mode.kind !== 'examine') return false;
    const v = parseHex(text, 0xff);
    if (v === null) {
      this.print('ERROR: NOT A BYTE');
      return false;
    }
    this.cpu.write8(this.mode.seg, this.mode.off, v);
    return true;
  }

  private examineMove(dir: 1 | -1, printFirst = true): void {
    if (this.mode.kind !== 'examine') return;
    const text = this.input.trim();
    if (printFirst) {
      this.print(this.promptText() + this.input);
      this.input = '';
      if (text && !this.writeExamined(text)) return;
    }
    const off = (this.mode.off + dir) & 0xffff;
    this.mode = { kind: 'examine', seg: this.mode.seg, off };
    this.lastE = { seg: this.mode.seg, off };
  }

  // ---------------------------------------------------------------- R mode

  private regValue(name: string): number {
    const cpu = this.cpu;
    const r = (REG16_NAMES as readonly string[]).indexOf(name);
    if (r >= 0) return cpu.regs[r];
    const s = (SEG_NAMES as readonly string[]).indexOf(name);
    if (s >= 0) return cpu.sregs[s];
    if (name === 'IP') return cpu.ip;
    return cpu.getFlagsWord();
  }

  private setReg(name: string, v: number): void {
    const cpu = this.cpu;
    const r = (REG16_NAMES as readonly string[]).indexOf(name);
    if (r >= 0) cpu.regs[r] = v;
    const s = (SEG_NAMES as readonly string[]).indexOf(name);
    if (s >= 0) cpu.sregs[s] = v;
    if (name === 'IP') cpu.ip = v;
    if (name === 'FL') cpu.setFlagsWord(v);
  }

  private regLines(): string[] {
    const v = (n: string) => h4(this.regValue(n));
    return [
      `AX=${v('AX')} BX=${v('BX')}`,
      `CX=${v('CX')} DX=${v('DX')}`,
      `SP=${v('SP')} BP=${v('BP')}`,
      `SI=${v('SI')} DI=${v('DI')}`,
      `DS=${v('DS')} ES=${v('ES')}`,
      `SS=${v('SS')} CS=${v('CS')}`,
      `IP=${v('IP')} FL=${v('FL')}`,
      flagLine(this.cpu.getFlagsWord()),
    ];
  }

  private registers(): void {
    const lines = this.regLines();
    let i = 0;
    const page = (n: number) => {
      for (let k = 0; k < n && i < lines.length; k++) this.print(lines[i++]);
      this.mode = i < lines.length ? { kind: 'more', next: () => page(1) } : { kind: 'prompt' };
    };
    page(3);
  }

  // ------------------------------------------------------------ G and T

  private go(): void {
    this.addrField = null;
    this.dataField = null;
    this.stopMessage = null;
    this.runCount = 0;
    this.cpu.halted = false;
    this.mode = { kind: 'running' };
  }

  /** Run up to `n` instructions. Returns true while the program keeps running. */
  runSlice(n: number): boolean {
    if (this.mode.kind !== 'running') return false;
    const cpu = this.cpu;
    for (let i = 0; i < n; i++) {
      cpu.stopRequested = false;
      cpu.step();
      this.runCount++;
      if (this.stopMessage !== null || cpu.halted) {
        this.finishRun();
        return false;
      }
    }
    return true;
  }

  private finishRun(): void {
    const msg = this.stopMessage ?? 'HALTED';
    this.stopMessage = null;
    this.mode = { kind: 'prompt' };
    const fields = this.fieldsLine();
    if (fields) this.print(fields);
    this.print(msg);
    this.print(this.regLines()[0]);
  }

  private trace(): void {
    this.stopMessage = null;
    this.cpu.halted = false;
    this.cpu.step();
    const fields = this.fieldsLine();
    if (this.stopMessage) this.print(this.stopMessage);
    else if (fields) this.print(fields);
    this.stopMessage = null;
    const [l0, l1] = this.regLines();
    this.print(l0);
    this.print(l1);
    const cs = this.cpu.sregs[CS];
    const ip = this.cpu.ip;
    const d = disassembleAt((i) => this.cpu.read8(cs, (ip + i) & 0xffff), ip);
    this.print(`${h4(ip)} ${d.text}`);
  }

  // ----------------------------------------------------- monitor services

  private service(cpu: CPU8086, vector: number, kind: 'software' | 'exception' | 'trap'): boolean {
    if (kind === 'trap') return false;
    if (kind === 'exception' && vector === 0) {
      this.stopMessage = 'DIVIDE ERROR';
      cpu.stopRequested = true;
      return true;
    }
    switch (vector) {
      case 0x03:
        this.stopMessage = 'BREAK AT INT 03';
        cpu.stopRequested = true;
        return true;
      case 0xac:
        this.dataField = cpu.regs[0] & 0xff;
        return true;
      case 0xae:
        this.addrField = cpu.regs[0];
        return true;
      case 0xab:
        return true;
    }
    // A vector the program installed itself is honoured, like on the real chip.
    const handler = cpu.read16(0, vector * 4) | cpu.read16(0, vector * 4 + 2);
    if (handler !== 0) return false;
    this.stopMessage = `INT ${h2(vector)} NOT ON KIT`;
    cpu.stopRequested = true;
    return true;
  }

  /** Where the next instruction is, for the board's address readout. */
  get csip(): string {
    return `${h4(this.cpu.sregs[CS])}:${h4(this.cpu.ip)}`;
  }

  get physicalIp(): number {
    return physicalAddress(this.cpu.sregs[CS], this.cpu.ip);
  }
}

function flagLine(f: number): string {
  const names: [number, string][] = [
    [OF, 'O'], [DF, 'D'], [IF, 'I'], [TF, 'T'], [SF, 'S'], [ZF, 'Z'], [AF, 'A'], [PF, 'P'], [CF, 'C'],
  ];
  // Set flags in capitals, clear ones as dots: "O.I.SZ.P." style.
  return `FLAGS ${names.map(([b, n]) => (f & b ? n : '.')).join('')}`;
}

export function parseHex(text: string, max = 0xffff): number | null {
  const t = text.trim().replace(/H$/i, '');
  if (!/^[0-9A-F]{1,4}$/i.test(t)) return null;
  const v = parseInt(t, 16);
  return v <= max ? v : null;
}

/** Assembler messages are written for the IDE; squeeze them for a 20-column LCD. */
function shortError(msg: string): string {
  const m = msg.toUpperCase();
  if (m.includes('UNKNOWN INSTRUCTION') || m.includes('UNKNOWN MNEMONIC')) return 'BAD MNEMONIC';
  if (m.includes('DIFFERENT SIZES')) return 'SIZE MISMATCH';
  if (m.includes('UNDEFINED')) return 'UNKNOWN NAME';
  if (m.includes('OUT OF RANGE') || m.includes('CAN ONLY REACH')) return 'JUMP TOO FAR';
  if (m.includes('DOES NOT FIT')) return 'VALUE TOO BIG';
  return 'SYNTAX';
}
