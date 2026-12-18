/**
 * Intel 8086 CPU core.
 *
 * Pure TypeScript, no DOM access, so it can run on the main thread, in a Web
 * Worker, or under Node for tests. Behaviour follows the 8086/8088 (not the
 * 80186+): shift counts are not masked, PUSH SP pushes the decremented value,
 * opcodes 60h–6Fh alias the conditional jumps, 0Fh is POP CS, and so on.
 */

export const AX = 0, CX = 1, DX = 2, BX = 3, SP = 4, BP = 5, SI = 6, DI = 7;
export const ES = 0, CS = 1, SS = 2, DS = 3;

export const REG16_NAMES = ['AX', 'CX', 'DX', 'BX', 'SP', 'BP', 'SI', 'DI'] as const;
export const REG8_NAMES = ['AL', 'CL', 'DL', 'BL', 'AH', 'CH', 'DH', 'BH'] as const;
export const SEG_NAMES = ['ES', 'CS', 'SS', 'DS'] as const;

export const CF = 0x0001;
export const PF = 0x0004;
export const AF = 0x0010;
export const ZF = 0x0040;
export const SF = 0x0080;
export const TF = 0x0100;
export const IF = 0x0200;
export const DF = 0x0400;
export const OF = 0x0800;

/** Bits of FLAGS that hold state; the rest read back as fixed values on an 8086. */
const FLAG_MASK = 0x0fd5;
/** Bits 1 and 12–15 always read as 1 on the 8086. */
const FLAG_FIXED = 0xf002;

export const MEMORY_SIZE = 0x100000;

const PARITY = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let bits = 0;
  for (let b = i; b; b >>= 1) bits += b & 1;
  PARITY[i] = bits % 2 === 0 ? 1 : 0;
}

export function physicalAddress(segment: number, offset: number): number {
  return ((segment << 4) + offset) & 0xfffff;
}

export interface IOBus {
  read(port: number, word: boolean): number;
  write(port: number, value: number, word: boolean): void;
}

/**
 * Called before the CPU dispatches an interrupt through the vector table.
 * Return true when the hook has handled it (for example the monitor treating
 * INT 3 as a breakpoint), and the CPU will not touch the stack or jump.
 */
export type InterruptHook = (cpu: CPU8086, vector: number, kind: 'software' | 'exception' | 'trap') => boolean;

export type CpuStatus = 'ready' | 'halted' | 'stopped';

export interface CpuSnapshot {
  regs: number[];
  sregs: number[];
  ip: number;
  flags: number;
  halted: boolean;
}

interface HistoryEntry {
  regs: Uint16Array;
  sregs: Uint16Array;
  ip: number;
  flags: number;
  halted: boolean;
  /** Pairs of (physical address, previous byte) for every byte written by the step. */
  writes: number[];
}

interface ModRM {
  mod: number;
  reg: number;
  rm: number;
  seg: number;
  off: number;
}

export class CPU8086 {
  readonly mem = new Uint8Array(MEMORY_SIZE);
  readonly regs = new Uint16Array(8);
  readonly sregs = new Uint16Array(4);
  ip = 0;
  flags = FLAG_FIXED;
  halted = false;
  /** Instructions executed since the last reset. */
  instructionCount = 0;

  io: IOBus | null = null;
  interruptHook: InterruptHook | null = null;
  /** Set by an interrupt hook (or anyone) to make run() return after the current instruction. */
  stopRequested = false;
  stopReason: string | null = null;

  /** Number of steps kept for stepBack(); 0 turns history off. */
  historyLimit = 0;
  /** Ring buffer of the last `historyLimit` steps (shift() on a big array is O(n) per step). */
  private history: (HistoryEntry | undefined)[] = [];
  private histStart = 0;
  private histLen = 0;
  private journal: number[] | null = null;

  // Per-instruction decode state.
  private segOverride = -1;
  private rep = 0;
  /** Offset of the first byte (including prefixes) of the instruction being executed. */
  private instrStart = 0;

  constructor() {
    this.reset();
  }

  /** Power-on reset: CS=FFFFh, IP=0, everything else cleared. Memory is left alone. */
  reset(): void {
    this.regs.fill(0);
    this.sregs.fill(0);
    this.sregs[CS] = 0xffff;
    this.ip = 0;
    this.flags = FLAG_FIXED;
    this.halted = false;
    this.instructionCount = 0;
    this.stopRequested = false;
    this.stopReason = null;
    this.clearHistory();
  }

  clearMemory(): void {
    this.mem.fill(0);
    this.clearHistory();
  }

  // ---------------------------------------------------------------- registers

  getReg8(r: number): number {
    return r < 4 ? this.regs[r] & 0xff : this.regs[r - 4] >> 8;
  }

  setReg8(r: number, v: number): void {
    if (r < 4) this.regs[r] = (this.regs[r] & 0xff00) | (v & 0xff);
    else this.regs[r - 4] = (this.regs[r - 4] & 0x00ff) | ((v & 0xff) << 8);
  }

  getFlag(mask: number): boolean {
    return (this.flags & mask) !== 0;
  }

  setFlag(mask: number, on: boolean): void {
    if (on) this.flags |= mask;
    else this.flags &= ~mask;
  }

  /** FLAGS as the CPU would push it. */
  getFlagsWord(): number {
    return (this.flags & FLAG_MASK) | FLAG_FIXED;
  }

  setFlagsWord(v: number): void {
    this.flags = (v & FLAG_MASK) | FLAG_FIXED;
  }

  snapshot(): CpuSnapshot {
    return {
      regs: Array.from(this.regs),
      sregs: Array.from(this.sregs),
      ip: this.ip,
      flags: this.getFlagsWord(),
      halted: this.halted,
    };
  }

  // ------------------------------------------------------------------- memory

  read8(seg: number, off: number): number {
    return this.mem[physicalAddress(seg, off)];
  }

  read16(seg: number, off: number): number {
    return this.mem[physicalAddress(seg, off)] | (this.mem[physicalAddress(seg, (off + 1) & 0xffff)] << 8);
  }

  write8(seg: number, off: number, v: number): void {
    this.writePhys(physicalAddress(seg, off), v);
  }

  write16(seg: number, off: number, v: number): void {
    this.writePhys(physicalAddress(seg, off), v & 0xff);
    this.writePhys(physicalAddress(seg, (off + 1) & 0xffff), (v >> 8) & 0xff);
  }

  writePhys(addr: number, v: number): void {
    if (this.journal) this.journal.push(addr, this.mem[addr]);
    this.mem[addr] = v & 0xff;
  }

  /** Copy bytes into memory without touching history (loading programs, monitor writes). */
  load(seg: number, off: number, bytes: ArrayLike<number>): void {
    for (let i = 0; i < bytes.length; i++) this.mem[physicalAddress(seg, (off + i) & 0xffff)] = bytes[i] & 0xff;
  }

  // ------------------------------------------------------------------ fetching

  private fetch8(): number {
    const v = this.mem[physicalAddress(this.sregs[CS], this.ip)];
    this.ip = (this.ip + 1) & 0xffff;
    return v;
  }

  private fetch16(): number {
    const lo = this.fetch8();
    return lo | (this.fetch8() << 8);
  }

  private fetchS8(): number {
    const v = this.fetch8();
    return v & 0x80 ? v - 0x100 : v;
  }

  private decodeModRM(): ModRM {
    const b = this.fetch8();
    const mod = b >> 6;
    const reg = (b >> 3) & 7;
    const rm = b & 7;
    if (mod === 3) return { mod, reg, rm, seg: 0, off: 0 };
    let off = 0;
    let stack = false;
    const r = this.regs;
    switch (rm) {
      case 0: off = r[BX] + r[SI]; break;
      case 1: off = r[BX] + r[DI]; break;
      case 2: off = r[BP] + r[SI]; stack = true; break;
      case 3: off = r[BP] + r[DI]; stack = true; break;
      case 4: off = r[SI]; break;
      case 5: off = r[DI]; break;
      case 6:
        if (mod === 0) off = this.fetch16();
        else { off = r[BP]; stack = true; }
        break;
      case 7: off = r[BX]; break;
    }
    if (mod === 1) off += this.fetchS8();
    else if (mod === 2) off += this.fetch16();
    const seg = this.segOverride >= 0 ? this.segOverride : stack ? SS : DS;
    return { mod, reg, rm, seg: this.sregs[seg], off: off & 0xffff };
  }

  private rm8(m: ModRM): number {
    return m.mod === 3 ? this.getReg8(m.rm) : this.read8(m.seg, m.off);
  }

  private rm16(m: ModRM): number {
    return m.mod === 3 ? this.regs[m.rm] : this.read16(m.seg, m.off);
  }

  private setRm8(m: ModRM, v: number): void {
    if (m.mod === 3) this.setReg8(m.rm, v);
    else this.write8(m.seg, m.off, v);
  }

  private setRm16(m: ModRM, v: number): void {
    if (m.mod === 3) this.regs[m.rm] = v;
    else this.write16(m.seg, m.off, v);
  }

  private dataSeg(): number {
    return this.sregs[this.segOverride >= 0 ? this.segOverride : DS];
  }

  // -------------------------------------------------------------------- stack

  push(v: number): void {
    this.regs[SP] = (this.regs[SP] - 2) & 0xffff;
    this.write16(this.sregs[SS], this.regs[SP], v);
  }

  pop(): number {
    const v = this.read16(this.sregs[SS], this.regs[SP]);
    this.regs[SP] = (this.regs[SP] + 2) & 0xffff;
    return v;
  }

  // --------------------------------------------------------------------- flags

  private setSZP(v: number, word: boolean): void {
    const mask = word ? 0xffff : 0xff;
    v &= mask;
    let f = this.flags & ~(SF | ZF | PF);
    if (v === 0) f |= ZF;
    if (v & (word ? 0x8000 : 0x80)) f |= SF;
    if (PARITY[v & 0xff]) f |= PF;
    this.flags = f;
  }

  private add(a: number, b: number, carry: number, word: boolean): number {
    const mask = word ? 0xffff : 0xff;
    const sign = word ? 0x8000 : 0x80;
    const r = a + b + carry;
    const res = r & mask;
    this.setFlag(CF, r > mask);
    this.setFlag(AF, ((a ^ b ^ r) & 0x10) !== 0);
    this.setFlag(OF, ((a ^ r) & (b ^ r) & sign) !== 0);
    this.setSZP(res, word);
    return res;
  }

  private sub(a: number, b: number, borrow: number, word: boolean): number {
    const mask = word ? 0xffff : 0xff;
    const sign = word ? 0x8000 : 0x80;
    const r = a - b - borrow;
    const res = r & mask;
    this.setFlag(CF, r < 0);
    this.setFlag(AF, ((a ^ b ^ r) & 0x10) !== 0);
    this.setFlag(OF, ((a ^ b) & (a ^ r) & sign) !== 0);
    this.setSZP(res, word);
    return res;
  }

  private logic(res: number, word: boolean): number {
    this.flags &= ~(CF | OF | AF);
    this.setSZP(res, word);
    return res & (word ? 0xffff : 0xff);
  }

  /** The eight ALU operations shared by opcodes 00–3F and group 1 (80–83). Returns null for CMP. */
  private alu(op: number, a: number, b: number, word: boolean): number | null {
    const c = this.flags & CF ? 1 : 0;
    switch (op) {
      case 0: return this.add(a, b, 0, word);
      case 1: return this.logic(a | b, word);
      case 2: return this.add(a, b, c, word);
      case 3: return this.sub(a, b, c, word);
      case 4: return this.logic(a & b, word);
      case 5: return this.sub(a, b, 0, word);
      case 6: return this.logic(a ^ b, word);
      default: this.sub(a, b, 0, word); return null;
    }
  }

  private inc(v: number, word: boolean): number {
    const cf = this.flags & CF;
    const r = this.add(v, 1, 0, word);
    this.flags = (this.flags & ~CF) | cf;
    return r;
  }

  private dec(v: number, word: boolean): number {
    const cf = this.flags & CF;
    const r = this.sub(v, 1, 0, word);
    this.flags = (this.flags & ~CF) | cf;
    return r;
  }

  private shift(op: number, v: number, count: number, word: boolean): number {
    if (count === 0) return v;
    const bits = word ? 16 : 8;
    const mask = word ? 0xffff : 0xff;
    const sign = word ? 0x8000 : 0x80;
    let cf = this.flags & CF ? 1 : 0;
    const original = v;
    switch (op) {
      case 0: // ROL
        for (let i = 0; i < count; i++) { cf = v & sign ? 1 : 0; v = ((v << 1) | cf) & mask; }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, ((v & sign ? 1 : 0) ^ cf) === 1);
        return v;
      case 1: // ROR
        for (let i = 0; i < count; i++) { cf = v & 1; v = (v >> 1) | (cf << (bits - 1)); }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, ((v ^ (v << 1)) & sign) !== 0);
        return v;
      case 2: // RCL
        for (let i = 0; i < count; i++) { const out = v & sign ? 1 : 0; v = ((v << 1) | cf) & mask; cf = out; }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, ((v & sign ? 1 : 0) ^ cf) === 1);
        return v;
      case 3: // RCR
        for (let i = 0; i < count; i++) { const out = v & 1; v = (v >> 1) | (cf << (bits - 1)); cf = out; }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, ((v ^ (v << 1)) & sign) !== 0);
        return v;
      case 6: // SETMO (undocumented): result is all ones
        this.flags &= ~(CF | OF | AF);
        this.setSZP(mask, word);
        return mask;
      case 4: // SHL / SAL
        for (let i = 0; i < count; i++) { cf = v & sign ? 1 : 0; v = (v << 1) & mask; }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, ((v & sign ? 1 : 0) ^ cf) === 1);
        this.setFlag(AF, false);
        this.setSZP(v, word);
        return v;
      case 5: // SHR
        for (let i = 0; i < count; i++) { cf = v & 1; v >>= 1; }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, count === 1 ? (original & sign) !== 0 : false);
        this.setFlag(AF, false);
        this.setSZP(v, word);
        return v;
      default: // 7: SAR
        for (let i = 0; i < count; i++) { cf = v & 1; v = (v >> 1) | (v & sign); }
        this.setFlag(CF, cf === 1);
        this.setFlag(OF, false);
        this.setFlag(AF, false);
        this.setSZP(v, word);
        return v;
    }
  }

  // ---------------------------------------------------------------- interrupts

  /**
   * Raise interrupt `vector`. The hook gets the first say; otherwise FLAGS, CS
   * and IP are pushed and control moves through the vector table at 0000:0000.
   */
  interrupt(vector: number, kind: 'software' | 'exception' | 'trap' = 'software'): void {
    if (this.interruptHook && this.interruptHook(this, vector, kind)) return;
    this.push(this.getFlagsWord());
    this.flags &= ~(IF | TF);
    this.push(this.sregs[CS]);
    this.push(this.ip);
    this.ip = this.read16(0, vector * 4);
    this.sregs[CS] = this.read16(0, vector * 4 + 2);
  }

  // --------------------------------------------------------------- execution

  /** Execute instructions until HLT, a stop request, or `limit` instructions. */
  run(limit: number): { executed: number; reason: 'halted' | 'stopped' | 'limit' } {
    this.stopRequested = false;
    let n = 0;
    while (n < limit) {
      if (this.halted) return { executed: n, reason: 'halted' };
      this.step();
      n++;
      if (this.stopRequested) return { executed: n, reason: 'stopped' };
    }
    return { executed: n, reason: this.halted ? 'halted' : 'limit' };
  }

  /** Undo the most recent step. Returns false when there is no history left. */
  stepBack(): boolean {
    if (this.histLen === 0) return false;
    this.histLen--;
    const i = (this.histStart + this.histLen) % this.history.length;
    const h = this.history[i]!;
    this.history[i] = undefined;
    for (let i = h.writes.length - 2; i >= 0; i -= 2) this.mem[h.writes[i]] = h.writes[i + 1];
    this.regs.set(h.regs);
    this.sregs.set(h.sregs);
    this.ip = h.ip;
    this.flags = h.flags;
    this.halted = h.halted;
    this.instructionCount = Math.max(0, this.instructionCount - 1);
    return true;
  }

  get historyLength(): number {
    return this.histLen;
  }

  clearHistory(): void {
    this.history = new Array(this.historyLimit);
    this.histStart = 0;
    this.histLen = 0;
  }

  /** Execute one instruction (a REP-prefixed string instruction runs to completion). */
  step(): void {
    if (this.halted) return;
    let entry: HistoryEntry | null = null;
    if (this.historyLimit > 0) {
      entry = {
        regs: this.regs.slice(),
        sregs: this.sregs.slice(),
        ip: this.ip,
        flags: this.flags,
        halted: this.halted,
        writes: [],
      };
      this.journal = entry.writes;
    }
    const trapBefore = (this.flags & TF) !== 0;
    try {
      this.execute();
    } finally {
      this.journal = null;
    }
    this.instructionCount++;
    if (trapBefore && !this.halted) this.interrupt(1, 'trap');
    if (entry) {
      if (this.history.length !== this.historyLimit) this.clearHistory();
      const cap = this.history.length;
      this.history[(this.histStart + this.histLen) % cap] = entry;
      if (this.histLen === cap) this.histStart = (this.histStart + 1) % cap;
      else this.histLen++;
    }
  }

  private execute(): void {
    this.segOverride = -1;
    this.rep = 0;
    this.instrStart = this.ip;

    let op: number;
    // Prefixes.
    for (;;) {
      op = this.fetch8();
      if (op === 0x26 || op === 0x2e || op === 0x36 || op === 0x3e) this.segOverride = (op >> 3) & 3;
      else if (op === 0xf2 || op === 0xf3) this.rep = op;
      else if (op === 0xf0 || op === 0xf1) { /* LOCK: no effect here */ }
      else break;
    }

    const r = this.regs;
    const s = this.sregs;

    // 00–3F arithmetic block (except the prefix/BCD/segment slots).
    if (op < 0x40 && (op & 7) < 6) {
      const aluOp = op >> 3;
      switch (op & 7) {
        case 0: { const m = this.decodeModRM(); const v = this.alu(aluOp, this.rm8(m), this.getReg8(m.reg), false); if (v !== null) this.setRm8(m, v); return; }
        case 1: { const m = this.decodeModRM(); const v = this.alu(aluOp, this.rm16(m), r[m.reg], true); if (v !== null) this.setRm16(m, v); return; }
        case 2: { const m = this.decodeModRM(); const v = this.alu(aluOp, this.getReg8(m.reg), this.rm8(m), false); if (v !== null) this.setReg8(m.reg, v); return; }
        case 3: { const m = this.decodeModRM(); const v = this.alu(aluOp, r[m.reg], this.rm16(m), true); if (v !== null) r[m.reg] = v; return; }
        case 4: { const v = this.alu(aluOp, r[AX] & 0xff, this.fetch8(), false); if (v !== null) this.setReg8(0, v); return; }
        case 5: { const v = this.alu(aluOp, r[AX], this.fetch16(), true); if (v !== null) r[AX] = v; return; }
      }
    }

    switch (op) {
      case 0x06: case 0x0e: case 0x16: case 0x1e: this.push(s[op >> 3]); return;
      case 0x07: case 0x0f: case 0x17: case 0x1f: s[op >> 3] = this.pop(); return;

      case 0x27: this.daa(); return;
      case 0x2f: this.das(); return;
      case 0x37: this.aaa(); return;
      case 0x3f: this.aas(); return;
    }

    if (op >= 0x40 && op <= 0x47) { r[op & 7] = this.inc(r[op & 7], true); return; }
    if (op >= 0x48 && op <= 0x4f) { r[op & 7] = this.dec(r[op & 7], true); return; }
    if (op >= 0x50 && op <= 0x57) {
      // 8086 pushes the already-decremented SP for PUSH SP.
      if ((op & 7) === SP) { r[SP] = (r[SP] - 2) & 0xffff; this.write16(s[SS], r[SP], r[SP]); }
      else this.push(r[op & 7]);
      return;
    }
    if (op >= 0x58 && op <= 0x5f) { r[op & 7] = this.pop(); return; }
    if (op >= 0x60 && op <= 0x7f) {
      const disp = this.fetchS8();
      if (this.condition(op & 0x0f)) this.ip = (this.ip + disp) & 0xffff;
      return;
    }
    if (op >= 0x91 && op <= 0x97) { const t = r[AX]; r[AX] = r[op & 7]; r[op & 7] = t; return; }
    if (op >= 0xb0 && op <= 0xb7) { this.setReg8(op & 7, this.fetch8()); return; }
    if (op >= 0xb8 && op <= 0xbf) { r[op & 7] = this.fetch16(); return; }
    if (op >= 0xd8 && op <= 0xdf) { this.decodeModRM(); return; } // ESC: coprocessor, no 8087 here

    switch (op) {
      case 0x80: case 0x82: { const m = this.decodeModRM(); const v = this.alu(m.reg, this.rm8(m), this.fetch8(), false); if (v !== null) this.setRm8(m, v); return; }
      case 0x81: { const m = this.decodeModRM(); const v = this.alu(m.reg, this.rm16(m), this.fetch16(), true); if (v !== null) this.setRm16(m, v); return; }
      case 0x83: { const m = this.decodeModRM(); const v = this.alu(m.reg, this.rm16(m), this.fetchS8() & 0xffff, true); if (v !== null) this.setRm16(m, v); return; }
      case 0x84: { const m = this.decodeModRM(); this.logic(this.rm8(m) & this.getReg8(m.reg), false); return; }
      case 0x85: { const m = this.decodeModRM(); this.logic(this.rm16(m) & r[m.reg], true); return; }
      case 0x86: { const m = this.decodeModRM(); const a = this.rm8(m); this.setRm8(m, this.getReg8(m.reg)); this.setReg8(m.reg, a); return; }
      case 0x87: { const m = this.decodeModRM(); const a = this.rm16(m); this.setRm16(m, r[m.reg]); r[m.reg] = a; return; }
      case 0x88: { const m = this.decodeModRM(); this.setRm8(m, this.getReg8(m.reg)); return; }
      case 0x89: { const m = this.decodeModRM(); this.setRm16(m, r[m.reg]); return; }
      case 0x8a: { const m = this.decodeModRM(); this.setReg8(m.reg, this.rm8(m)); return; }
      case 0x8b: { const m = this.decodeModRM(); r[m.reg] = this.rm16(m); return; }
      case 0x8c: { const m = this.decodeModRM(); this.setRm16(m, s[m.reg & 3]); return; }
      case 0x8d: { const m = this.decodeModRM(); if (m.mod !== 3) r[m.reg] = m.off; return; }
      case 0x8e: { const m = this.decodeModRM(); s[m.reg & 3] = this.rm16(m); return; }
      case 0x8f: { const m = this.decodeModRM(); const v = this.pop(); this.setRm16(m, v); return; }
      case 0x90: return;
      case 0x98: r[AX] = r[AX] & 0x80 ? r[AX] | 0xff00 : r[AX] & 0x00ff; return;
      case 0x99: r[DX] = r[AX] & 0x8000 ? 0xffff : 0; return;
      case 0x9a: { const ip = this.fetch16(); const cs = this.fetch16(); this.push(s[CS]); this.push(this.ip); s[CS] = cs; this.ip = ip; return; }
      case 0x9b: return; // WAIT
      case 0x9c: this.push(this.getFlagsWord()); return;
      case 0x9d: this.setFlagsWord(this.pop()); return;
      case 0x9e: this.flags = (this.flags & 0xff00) | ((r[AX] >> 8) & 0xd5) | 0x02; return;
      case 0x9f: this.setReg8(4, (this.flags & 0xd5) | 0x02); return;
      case 0xa0: this.setReg8(0, this.read8(this.dataSeg(), this.fetch16())); return;
      case 0xa1: r[AX] = this.read16(this.dataSeg(), this.fetch16()); return;
      case 0xa2: this.write8(this.dataSeg(), this.fetch16(), r[AX]); return;
      case 0xa3: this.write16(this.dataSeg(), this.fetch16(), r[AX]); return;
      case 0xa4: case 0xa5: case 0xa6: case 0xa7:
      case 0xaa: case 0xab: case 0xac: case 0xad: case 0xae: case 0xaf:
        this.stringOp(op); return;
      case 0xa8: this.logic((r[AX] & 0xff) & this.fetch8(), false); return;
      case 0xa9: this.logic(r[AX] & this.fetch16(), true); return;
      case 0xc0: case 0xc2: { const n = this.fetch16(); this.ip = this.pop(); r[SP] = (r[SP] + n) & 0xffff; return; }
      case 0xc1: case 0xc3: this.ip = this.pop(); return;
      case 0xc4: case 0xc5: {
        const m = this.decodeModRM();
        r[m.reg] = this.read16(m.seg, m.off);
        s[op === 0xc4 ? ES : DS] = this.read16(m.seg, (m.off + 2) & 0xffff);
        return;
      }
      case 0xc6: { const m = this.decodeModRM(); this.setRm8(m, this.fetch8()); return; }
      case 0xc7: { const m = this.decodeModRM(); this.setRm16(m, this.fetch16()); return; }
      case 0xc8: case 0xca: { const n = this.fetch16(); this.ip = this.pop(); s[CS] = this.pop(); r[SP] = (r[SP] + n) & 0xffff; return; }
      case 0xc9: case 0xcb: this.ip = this.pop(); s[CS] = this.pop(); return;
      case 0xcc: this.interrupt(3); return;
      case 0xcd: this.interrupt(this.fetch8()); return;
      case 0xce: if (this.flags & OF) this.interrupt(4); return;
      case 0xcf: this.ip = this.pop(); s[CS] = this.pop(); this.setFlagsWord(this.pop()); return;
      case 0xd0: { const m = this.decodeModRM(); this.setRm8(m, this.shift(m.reg, this.rm8(m), 1, false)); return; }
      case 0xd1: { const m = this.decodeModRM(); this.setRm16(m, this.shift(m.reg, this.rm16(m), 1, true)); return; }
      case 0xd2: { const m = this.decodeModRM(); this.setRm8(m, this.shift(m.reg, this.rm8(m), r[CX] & 0xff, false)); return; }
      case 0xd3: { const m = this.decodeModRM(); this.setRm16(m, this.shift(m.reg, this.rm16(m), r[CX] & 0xff, true)); return; }
      case 0xd4: this.aam(this.fetch8()); return;
      case 0xd5: this.aad(this.fetch8()); return;
      case 0xd6: this.setReg8(0, this.flags & CF ? 0xff : 0); return; // SALC (undocumented)
      case 0xd7: this.setReg8(0, this.read8(this.dataSeg(), (r[BX] + (r[AX] & 0xff)) & 0xffff)); return;
      case 0xe0: case 0xe1: case 0xe2: case 0xe3: {
        const disp = this.fetchS8();
        let jump: boolean;
        if (op === 0xe3) jump = r[CX] === 0;
        else {
          r[CX] = (r[CX] - 1) & 0xffff;
          jump = r[CX] !== 0;
          if (op === 0xe0) jump = jump && !(this.flags & ZF);
          if (op === 0xe1) jump = jump && (this.flags & ZF) !== 0;
        }
        if (jump) this.ip = (this.ip + disp) & 0xffff;
        return;
      }
      case 0xe4: this.setReg8(0, this.portIn(this.fetch8(), false)); return;
      case 0xe5: r[AX] = this.portIn(this.fetch8(), true); return;
      case 0xe6: this.portOut(this.fetch8(), r[AX] & 0xff, false); return;
      case 0xe7: this.portOut(this.fetch8(), r[AX], true); return;
      case 0xe8: { const d = this.fetch16(); this.push(this.ip); this.ip = (this.ip + d) & 0xffff; return; }
      case 0xe9: { const d = this.fetch16(); this.ip = (this.ip + d) & 0xffff; return; }
      case 0xea: { const ip = this.fetch16(); s[CS] = this.fetch16(); this.ip = ip; return; }
      case 0xeb: { const d = this.fetchS8(); this.ip = (this.ip + d) & 0xffff; return; }
      case 0xec: this.setReg8(0, this.portIn(r[DX], false)); return;
      case 0xed: r[AX] = this.portIn(r[DX], true); return;
      case 0xee: this.portOut(r[DX], r[AX] & 0xff, false); return;
      case 0xef: this.portOut(r[DX], r[AX], true); return;
      case 0xf4: this.halted = true; return;
      case 0xf5: this.flags ^= CF; return;
      case 0xf6: this.group3(false); return;
      case 0xf7: this.group3(true); return;
      case 0xf8: this.flags &= ~CF; return;
      case 0xf9: this.flags |= CF; return;
      case 0xfa: this.flags &= ~IF; return;
      case 0xfb: this.flags |= IF; return;
      case 0xfc: this.flags &= ~DF; return;
      case 0xfd: this.flags |= DF; return;
      case 0xfe: {
        const m = this.decodeModRM();
        if (m.reg === 0) this.setRm8(m, this.inc(this.rm8(m), false));
        else if (m.reg === 1) this.setRm8(m, this.dec(this.rm8(m), false));
        else this.group5(m, false);
        return;
      }
      case 0xff: { const m = this.decodeModRM(); this.group5(m, true); return; }
    }
    // Every byte value is covered above; this line is unreachable.
  }

  private condition(cc: number): boolean {
    const f = this.flags;
    let res: boolean;
    switch (cc >> 1) {
      case 0: res = (f & OF) !== 0; break; // JO
      case 1: res = (f & CF) !== 0; break; // JB/JC
      case 2: res = (f & ZF) !== 0; break; // JE/JZ
      case 3: res = (f & (CF | ZF)) !== 0; break; // JBE
      case 4: res = (f & SF) !== 0; break; // JS
      case 5: res = (f & PF) !== 0; break; // JP
      case 6: res = ((f & SF) !== 0) !== ((f & OF) !== 0); break; // JL
      default: res = (f & ZF) !== 0 || ((f & SF) !== 0) !== ((f & OF) !== 0); break; // JLE
    }
    return cc & 1 ? !res : res;
  }

  private portIn(port: number, word: boolean): number {
    if (!this.io) return word ? 0xffff : 0xff;
    return this.io.read(port & 0xffff, word) & (word ? 0xffff : 0xff);
  }

  private portOut(port: number, value: number, word: boolean): void {
    this.io?.write(port & 0xffff, value & (word ? 0xffff : 0xff), word);
  }

  private stringOp(op: number): void {
    const word = (op & 1) === 1;
    const delta = (this.flags & DF ? -1 : 1) * (word ? 2 : 1);
    const r = this.regs;
    const s = this.sregs;
    const kind = op & 0xfe;
    const once = () => {
      switch (kind) {
        case 0xa4: // MOVS
          if (word) this.write16(s[ES], r[DI], this.read16(this.dataSeg(), r[SI]));
          else this.write8(s[ES], r[DI], this.read8(this.dataSeg(), r[SI]));
          r[SI] = (r[SI] + delta) & 0xffff; r[DI] = (r[DI] + delta) & 0xffff;
          break;
        case 0xa6: // CMPS
          if (word) this.sub(this.read16(this.dataSeg(), r[SI]), this.read16(s[ES], r[DI]), 0, true);
          else this.sub(this.read8(this.dataSeg(), r[SI]), this.read8(s[ES], r[DI]), 0, false);
          r[SI] = (r[SI] + delta) & 0xffff; r[DI] = (r[DI] + delta) & 0xffff;
          break;
        case 0xaa: // STOS
          if (word) this.write16(s[ES], r[DI], r[AX]); else this.write8(s[ES], r[DI], r[AX]);
          r[DI] = (r[DI] + delta) & 0xffff;
          break;
        case 0xac: // LODS
          if (word) r[AX] = this.read16(this.dataSeg(), r[SI]); else this.setReg8(0, this.read8(this.dataSeg(), r[SI]));
          r[SI] = (r[SI] + delta) & 0xffff;
          break;
        case 0xae: // SCAS
          if (word) this.sub(r[AX], this.read16(s[ES], r[DI]), 0, true);
          else this.sub(r[AX] & 0xff, this.read8(s[ES], r[DI]), 0, false);
          r[DI] = (r[DI] + delta) & 0xffff;
          break;
      }
    };
    if (!this.rep) { once(); return; }
    const compares = kind === 0xa6 || kind === 0xae;
    while (r[CX] !== 0) {
      once();
      r[CX] = (r[CX] - 1) & 0xffff;
      if (compares) {
        const z = (this.flags & ZF) !== 0;
        if (this.rep === 0xf3 && !z) break; // REPE stops on mismatch
        if (this.rep === 0xf2 && z) break; // REPNE stops on match
      }
    }
  }

  private group3(word: boolean): void {
    const m = this.decodeModRM();
    const r = this.regs;
    const v = word ? this.rm16(m) : this.rm8(m);
    switch (m.reg) {
      case 0: case 1: // TEST
        this.logic(v & (word ? this.fetch16() : this.fetch8()), word);
        return;
      case 2: // NOT
        if (word) this.setRm16(m, ~v & 0xffff); else this.setRm8(m, ~v & 0xff);
        return;
      case 3: { // NEG
        const res = this.sub(0, v, 0, word);
        if (word) this.setRm16(m, res); else this.setRm8(m, res);
        return;
      }
      case 4: { // MUL
        if (word) {
          const p = r[AX] * v;
          r[AX] = p & 0xffff;
          r[DX] = Math.floor(p / 0x10000) & 0xffff;
          this.setFlag(CF, r[DX] !== 0); this.setFlag(OF, r[DX] !== 0);
          this.setSZP(r[DX], true);
        } else {
          const p = (r[AX] & 0xff) * v;
          r[AX] = p & 0xffff;
          this.setFlag(CF, (p & 0xff00) !== 0); this.setFlag(OF, (p & 0xff00) !== 0);
          this.setSZP(p >> 8, false);
        }
        return;
      }
      case 5: { // IMUL
        if (word) {
          const p = toS16(r[AX]) * toS16(v);
          r[AX] = p & 0xffff;
          r[DX] = (p >> 16) & 0xffff;
          const fits = p >= -0x8000 && p <= 0x7fff;
          this.setFlag(CF, !fits); this.setFlag(OF, !fits);
          this.setSZP(r[DX], true);
        } else {
          const p = toS8(r[AX] & 0xff) * toS8(v);
          r[AX] = p & 0xffff;
          const fits = p >= -0x80 && p <= 0x7f;
          this.setFlag(CF, !fits); this.setFlag(OF, !fits);
          this.setSZP(r[AX] >> 8, false);
        }
        return;
      }
      case 6: { // DIV
        if (v === 0) { this.divideError(); return; }
        if (word) {
          const n = r[DX] * 0x10000 + r[AX];
          const q = Math.floor(n / v);
          if (q > 0xffff) { this.divideError(); return; }
          r[DX] = n % v; r[AX] = q;
        } else {
          const n = r[AX];
          const q = Math.floor(n / v);
          if (q > 0xff) { this.divideError(); return; }
          r[AX] = ((n % v) << 8) | q;
        }
        return;
      }
      default: { // IDIV
        if (v === 0) { this.divideError(); return; }
        if (word) {
          const n = (r[DX] << 16) | r[AX]; // signed 32-bit via JS int
          const d = toS16(v);
          const q = Math.trunc(n / d);
          if (q > 0x7fff || q < -0x7fff) { this.divideError(); return; }
          // Hardware quirk: a REP prefix makes the 8086 negate the IDIV quotient.
          r[AX] = (this.rep ? -q : q) & 0xffff; r[DX] = (n - q * d) & 0xffff;
        } else {
          const n = toS16(r[AX]);
          const d = toS8(v);
          const q = Math.trunc(n / d);
          if (q > 0x7f || q < -0x7f) { this.divideError(); return; }
          r[AX] = (((n - q * d) & 0xff) << 8) | ((this.rep ? -q : q) & 0xff);
        }
        return;
      }
    }
  }

  private divideError(): void {
    // The 8086 pushes the address of the instruction after DIV/IDIV.
    this.interrupt(0, 'exception');
  }

  private group5(m: ModRM, word: boolean): void {
    const r = this.regs;
    const s = this.sregs;
    switch (m.reg) {
      case 0: if (word) this.setRm16(m, this.inc(this.rm16(m), true)); return;
      case 1: if (word) this.setRm16(m, this.dec(this.rm16(m), true)); return;
      case 2: { const t = this.rm16(m); this.push(this.ip); this.ip = t; return; }
      case 3: { const ip = this.read16(m.seg, m.off); const cs = this.read16(m.seg, (m.off + 2) & 0xffff); this.push(s[CS]); this.push(this.ip); s[CS] = cs; this.ip = ip; return; }
      case 4: this.ip = this.rm16(m); return;
      case 5: { this.ip = this.read16(m.seg, m.off); s[CS] = this.read16(m.seg, (m.off + 2) & 0xffff); return; }
      default: {
        if (m.mod === 3 && m.rm === SP) { r[SP] = (r[SP] - 2) & 0xffff; this.write16(s[SS], r[SP], r[SP]); return; }
        this.push(this.rm16(m));
        return;
      }
    }
  }

  // ------------------------------------------------------------ BCD / ASCII

  // DAA/DAS follow the NMOS 8086/8088: with AF set, the high-digit check is
  // against 9Fh rather than 99h (verified against hardware captures).
  private daa(): void {
    const al = this.regs[AX] & 0xff;
    const cf = (this.flags & CF) !== 0;
    const af = (this.flags & AF) !== 0;
    let v = al;
    if ((al & 0x0f) > 9 || af) { v += 6; this.flags |= AF; } else this.flags &= ~AF;
    if (al > (af ? 0x9f : 0x99) || cf) { v += 0x60; this.flags |= CF; } else this.flags &= ~CF;
    this.setReg8(0, v);
    this.setSZP(v & 0xff, false);
  }

  private das(): void {
    const al = this.regs[AX] & 0xff;
    const cf = (this.flags & CF) !== 0;
    const af = (this.flags & AF) !== 0;
    let v = al;
    if ((al & 0x0f) > 9 || af) { v -= 6; this.flags |= AF; } else this.flags &= ~AF;
    if (al > (af ? 0x9f : 0x99) || cf) { v -= 0x60; this.flags |= CF; } else this.flags &= ~CF;
    this.setReg8(0, v);
    this.setSZP(v & 0xff, false);
  }

  private aaa(): void {
    const r = this.regs;
    if ((r[AX] & 0x0f) > 9 || this.flags & AF) {
      const al = ((r[AX] & 0xff) + 6) & 0x0f;
      const ah = ((r[AX] >> 8) + 1) & 0xff;
      r[AX] = (ah << 8) | al;
      this.flags |= AF | CF;
    } else {
      r[AX] &= 0xff0f;
      this.flags &= ~(AF | CF);
    }
  }

  private aas(): void {
    const r = this.regs;
    if ((r[AX] & 0x0f) > 9 || this.flags & AF) {
      const al = ((r[AX] & 0xff) - 6) & 0x0f;
      const ah = ((r[AX] >> 8) - 1) & 0xff;
      r[AX] = (ah << 8) | al;
      this.flags |= AF | CF;
    } else {
      r[AX] &= 0xff0f;
      this.flags &= ~(AF | CF);
    }
  }

  private aam(base: number): void {
    if (base === 0) { this.setSZP(0, false); this.divideError(); return; }
    const al = this.regs[AX] & 0xff;
    this.regs[AX] = (Math.floor(al / base) << 8) | (al % base);
    this.setSZP(al % base, false);
  }

  private aad(base: number): void {
    const r = this.regs;
    const al = ((r[AX] & 0xff) + (r[AX] >> 8) * base) & 0xff;
    r[AX] = al;
    this.setSZP(al, false);
  }

  /** Offset of the instruction currently (or most recently) executing. */
  get currentInstructionOffset(): number {
    return this.instrStart;
  }
}

function toS8(v: number): number {
  return v & 0x80 ? v - 0x100 : v;
}

function toS16(v: number): number {
  return v & 0x8000 ? v - 0x10000 : v;
}
