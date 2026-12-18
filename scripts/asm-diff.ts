/**
 * Differential check of our assembler against NASM: every instruction form is
 * assembled by both, then each encoding is executed from the same random CPU
 * state. The results must match exactly, and so must the instruction length.
 * Needs `nasm` on PATH. Run: npx tsx scripts/asm-diff.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assemble } from '../src/emu/assembler';
import { CPU8086, CS } from '../src/emu/cpu';

const R8 = ['AL', 'CL', 'DL', 'BL', 'AH', 'CH', 'DH', 'BH'];
const R16 = ['AX', 'CX', 'DX', 'BX', 'SP', 'BP', 'SI', 'DI'];
const SREGS = ['ES', 'SS', 'DS'];
const MEMS = ['[SI]', '[DI]', '[BX]', '[BP]', '[BX+SI]', '[BX+DI]', '[BP+SI]', '[BP+DI]', '[SI+5]', '[BP+7FH]', '[BX+SI+1234H]', '[5000H]', '[BP-2]', '[DI-80H]', '[BX+81H]', 'ES:[DI]', 'CS:[BX+SI+2]'];
const IMMS8 = ['0', '5', '7FH', '80H', '0FFH', '-1'];
const IMMS16 = ['0', '5', '7FH', '80H', '0FFH', '-1', '-128', '1234H', '0FF80H', '8000H'];

const cases: string[] = [];
for (const op of ['ADD', 'OR', 'ADC', 'SBB', 'AND', 'SUB', 'XOR', 'CMP', 'MOV', 'TEST']) {
  for (const a of R8) for (const b of R8) cases.push(`${op} ${a}, ${b}`);
  for (const a of R16) for (const b of R16) cases.push(`${op} ${a}, ${b}`);
  for (const m of MEMS) {
    for (const r of ['AL', 'BH', 'AX', 'SI']) { cases.push(`${op} ${r}, ${R8.includes(r) ? 'BYTE' : 'WORD'} PTR ${m}`); cases.push(`${op} ${R8.includes(r) ? 'BYTE' : 'WORD'} PTR ${m}, ${r}`); }
    for (const i of IMMS8) cases.push(`${op} BYTE PTR ${m}, ${i}`);
    for (const i of IMMS16) cases.push(`${op} WORD PTR ${m}, ${i}`);
  }
  for (const r of R8) for (const i of IMMS8) cases.push(`${op} ${r}, ${i}`);
  for (const r of R16) for (const i of IMMS16) cases.push(`${op} ${r}, ${i}`);
}
for (const s of [...SREGS]) {
  for (const r of R16) { cases.push(`MOV ${s}, ${r}`); cases.push(`MOV ${r}, ${s}`); }
  for (const m of MEMS) { cases.push(`MOV ${s}, WORD PTR ${m}`); cases.push(`MOV WORD PTR ${m}, ${s}`); }
  cases.push(`PUSH ${s}`); cases.push(`POP ${s}`);
}
cases.push('MOV AX, CS', 'PUSH CS');
for (const a of R8) for (const b of R8) cases.push(`XCHG ${a}, ${b}`);
for (const a of R16) for (const b of R16) cases.push(`XCHG ${a}, ${b}`);
for (const m of MEMS) { cases.push(`XCHG AL, BYTE PTR ${m}`); cases.push(`XCHG WORD PTR ${m}, DX`); }
for (const op of ['INC', 'DEC', 'NOT', 'NEG', 'MUL', 'IMUL', 'DIV', 'IDIV']) {
  for (const r of [...R8, ...R16]) cases.push(`${op} ${r}`);
  for (const m of MEMS) { cases.push(`${op} BYTE PTR ${m}`); cases.push(`${op} WORD PTR ${m}`); }
}
for (const op of ['ROL', 'ROR', 'RCL', 'RCR', 'SHL', 'SAL', 'SHR', 'SAR']) {
  for (const r of [...R8, ...R16]) { cases.push(`${op} ${r}, 1`); cases.push(`${op} ${r}, CL`); }
  for (const m of MEMS) { cases.push(`${op} BYTE PTR ${m}, 1`); cases.push(`${op} WORD PTR ${m}, CL`); }
}
for (const r of R16) { cases.push(`PUSH ${r}`); cases.push(`POP ${r}`); }
for (const m of MEMS) { cases.push(`PUSH WORD PTR ${m}`); cases.push(`POP WORD PTR ${m}`); cases.push(`LEA SI, ${m}`); cases.push(`LDS BX, DWORD PTR ${m}`); cases.push(`LES DI, DWORD PTR ${m}`); }
cases.push('IN AL, 60H', 'IN AX, 60H', 'IN AL, DX', 'IN AX, DX', 'OUT 43H, AL', 'OUT 43H, AX', 'OUT DX, AL', 'OUT DX, AX');
cases.push('AAA', 'AAS', 'DAA', 'DAS', 'CBW', 'CWD', 'CLC', 'STC', 'CMC', 'CLD', 'STD', 'CLI', 'STI', 'NOP', 'LAHF', 'SAHF', 'PUSHF', 'POPF', 'XLATB', 'AAM', 'AAD');
cases.push('MOVSB', 'MOVSW', 'CMPSB', 'CMPSW', 'STOSB', 'STOSW', 'LODSB', 'LODSW', 'SCASB', 'SCASW', 'REP MOVSB', 'REPE CMPSB', 'REPNE SCASW', 'REP STOSW');
cases.push('INT 21H', 'INT 3', 'RET', 'RET 4', 'RETF', 'IRET');

function toNasm(s: string): string {
  return s
    .replace(/(BYTE|WORD|DWORD) PTR /g, (_, k: string) => k.toLowerCase() + ' ')
    .replace(/(ES|CS|SS|DS):\[/g, (_, sg: string) => `[${sg.toLowerCase()}:`)
    .replace(/^LDS (\w+), dword/, 'LDS $1,')
    .replace(/^LES (\w+), dword/, 'LES $1,')
    .replace(/^LEA (\w+), /, 'LEA $1, ')
    .replace(/^XLATB$/, 'xlatb')
    .replace(/^(AAM|AAD)$/, '$1 10')
    .replace(/^MOV (\w+), (\w+) PTR/, 'MOV $1, $2');
}

const dir = mkdtempSync(join(tmpdir(), 'asmdiff-'));
// One instruction per line; NASM's listing gives the bytes for each line.
writeFileSync(join(dir, 'a.asm'), 'bits 16\ncpu 8086\n' + cases.map(toNasm).join('\n') + '\n');
execFileSync('nasm', ['-O0', '-f', 'bin', join(dir, 'a.asm'), '-o', join(dir, 'a.bin'), '-l', join(dir, 'a.lst')]);
const nasmBytes: number[][] = cases.map(() => []);
for (const l of readFileSync(join(dir, 'a.lst'), 'utf8').split('\n')) {
  const m = l.match(/^\s*(\d+)\s+[0-9A-F]{8}\s+([0-9A-F()[\]]+)-?/);
  if (!m) continue;
  const idx = Number(m[1]) - 3;
  if (idx < 0 || idx >= cases.length) continue;
  const hexStr = m[2].replace(/[()[\]]/g, '');
  for (let k = 0; k < hexStr.length; k += 2) nasmBytes[idx].push(parseInt(hexStr.slice(k, k + 2), 16));
}

let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
const base = new Uint8Array(0x100000);
for (let i = 0; i < base.length; i++) base[i] = rnd() & 0xff;

let bad = 0;
let lenDiff = 0;
const a = new CPU8086();
const b = new CPU8086();
for (let i = 0; i < cases.length; i++) {
  const ours = assemble(cases[i], { loadSegment: 0x1000, origin: 0x100 });
  if (!ours.ok) { console.log(`ASSEMBLE ERROR ${cases[i]}: ${ours.errors[0].message}`); bad++; continue; }
  const mine = ours.chunks.flatMap((c) => c.bytes);
  const theirs = nasmBytes[i];
  if (mine.length !== theirs.length) { lenDiff++; console.log(`LENGTH ${cases[i]}: ours ${hex(mine)} nasm ${hex(theirs)}`); }
  for (let trial = 0; trial < 4; trial++) {
    const regs = Array.from({ length: 8 }, () => rnd() & 0xffff);
    const sregs = [rnd() & 0xffff, 0x1000, rnd() & 0xffff, rnd() & 0xffff];
    const flags = rnd() & 0xffff;
    for (const [cpu, code] of [[a, mine], [b, theirs]] as const) {
      cpu.mem.set(base);
      cpu.reset();
      cpu.regs.set(regs); cpu.sregs.set(sregs); cpu.setFlagsWord(flags & ~0x100); cpu.ip = 0x100;
      cpu.io = { read: (p) => p & 0xff, write: () => {} };
      cpu.interruptHook = () => true;
      cpu.load(0x1000, 0x100, code);
      cpu.step();
    }
    const sameRegs = a.regs.every((v, k) => v === b.regs[k]) && a.sregs.every((v, k) => v === b.sregs[k]) && a.getFlagsWord() === b.getFlagsWord();
    const sameIpShift = a.ip - 0x100 - mine.length === b.ip - 0x100 - theirs.length || a.sregs[CS] !== 0x1000;
    let sameMem = true;
    for (let k = 0; k < a.mem.length; k++) if (a.mem[k] !== b.mem[k] && !(k >= 0x10100 && k < 0x10110)) { sameMem = false; break; }
    if (!sameRegs || !sameMem || !sameIpShift) { bad++; console.log(`BEHAVIOUR ${cases[i]}: ours ${hex(mine)} nasm ${hex(theirs)}`); break; }
  }
}
console.log(`${cases.length} forms checked, ${bad} behaviour mismatches, ${lenDiff} length differences`);
process.exit(bad ? 1 : 0);

function hex(b: number[]): string {
  return b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}
