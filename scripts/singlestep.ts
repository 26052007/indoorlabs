/**
 * Runs the SingleStepTests 8088 v2 suite (captured from a real 8088) against
 * our CPU core. The suite is not bundled; clone it and point this at v2/:
 *
 *   git clone --depth 1 https://github.com/SingleStepTests/8088 /tmp/8088
 *   npx tsx scripts/singlestep.ts /tmp/8088/v2 [testsPerFile] [filePrefix]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { CPU8086, AX, BX, CX, DX, SP, BP, SI, DI, ES, CS, SS, DS } from '../src/emu/cpu';

type Regs = Record<string, number>;
interface Test {
  name: string;
  bytes: number[];
  initial: { regs: Regs; ram: [number, number][] };
  final: { regs: Regs; ram: [number, number][] };
}

const dir = process.argv[2];
const perFile = Number(process.argv[3] ?? 0) || Infinity;
const prefix = process.argv[4] ?? '';
if (!dir) {
  console.error('usage: tsx scripts/singlestep.ts <v2 dir> [testsPerFile] [filePrefix]');
  process.exit(2);
}

const meta = JSON.parse(readFileSync(join(dir, 'metadata.json'), 'utf8'));
const REG16: Record<string, number> = { ax: AX, bx: BX, cx: CX, dx: DX, sp: SP, bp: BP, si: SI, di: DI };
const SREG: Record<string, number> = { es: ES, cs: CS, ss: SS, ds: DS };

function info(file: string): { status: string; mask: number } {
  const [op, reg] = file.replace('.json.gz', '').split('.');
  let entry = meta.opcodes[op];
  if (reg !== undefined && entry?.reg) entry = entry.reg[reg];
  return { status: entry?.status ?? 'normal', mask: entry?.['flags-mask'] ?? 0xffff };
}

const cpu = new CPU8086();
let touched: number[] = [];
let totalPass = 0;
let totalFail = 0;
const failingFiles: string[] = [];

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json.gz') && f.startsWith(prefix)).sort()) {
  const { status, mask } = info(file);
  if (status === 'prefix' || status === 'fpu' || status === 'undefined') continue;
  const tests: Test[] = JSON.parse(gunzipSync(readFileSync(join(dir, file))).toString('utf8'));
  let pass = 0;
  let fail = 0;
  let firstFailure = '';
  for (const t of tests.slice(0, perFile === Infinity ? undefined : perFile)) {
    for (const a of touched) cpu.mem[a] = 0;
    touched = [];
    cpu.reset();
    const ir = t.initial.regs;
    for (const [k, v] of Object.entries(ir)) {
      if (k in REG16) cpu.regs[REG16[k]] = v;
      else if (k in SREG) cpu.sregs[SREG[k]] = v;
    }
    cpu.ip = ir.ip;
    cpu.setFlagsWord(ir.flags);
    for (const [a, v] of t.initial.ram) { cpu.mem[a] = v; touched.push(a); }

    cpu.step();

    const want: Regs = { ...ir, ...t.final.regs };
    const problems: string[] = [];
    for (const k of Object.keys(REG16)) if (cpu.regs[REG16[k]] !== want[k]) problems.push(`${k}=${hex(cpu.regs[REG16[k]])} want ${hex(want[k])}`);
    for (const k of Object.keys(SREG)) if (cpu.sregs[SREG[k]] !== want[k]) problems.push(`${k}=${hex(cpu.sregs[SREG[k]])} want ${hex(want[k])}`);
    if (cpu.ip !== want.ip) problems.push(`ip=${hex(cpu.ip)} want ${hex(want.ip)}`);
    const gotFlags = cpu.getFlagsWord() & mask;
    if (gotFlags !== (want.flags & mask)) problems.push(`flags=${hex(cpu.getFlagsWord())} want ${hex(want.flags)} (mask ${hex(mask)})`);
    // A divide error pushes FLAGS mid-microcode; those flag bits are undefined,
    // so compare the pushed FLAGS word through the same mask.
    const exception = /^(i?div|aam)/.test(t.name) && want.sp === ((ir.sp - 6) & 0xffff);
    const flagsAddr = exception ? ((want.ss << 4) + ((want.sp + 4) & 0xffff)) & 0xfffff : -1;
    for (const [a, v] of t.final.ram) {
      touched.push(a);
      if (a === flagsAddr && (cpu.mem[a] & mask) === (v & mask)) continue;
      if (a === ((flagsAddr + 1) & 0xfffff) && (cpu.mem[a] & (mask >> 8)) === (v & (mask >> 8))) continue;
      if (cpu.mem[a] !== v) problems.push(`[${hex(a)}]=${hex(cpu.mem[a])} want ${hex(v)}`);
    }
    if (problems.length) {
      fail++;
      if (!firstFailure) firstFailure = `${t.name} (${t.bytes.map((b) => hex(b, 2)).join(' ')}): ${problems.join(', ')}`;
    } else pass++;
  }
  totalPass += pass;
  totalFail += fail;
  if (fail) {
    failingFiles.push(file);
    console.log(`FAIL ${file}: ${fail}/${pass + fail}  e.g. ${firstFailure}`);
  }
}

console.log(`\n${totalPass} passed, ${totalFail} failed${failingFiles.length ? ` in ${failingFiles.length} files` : ''}`);
process.exit(totalFail ? 1 : 0);

function hex(v: number, w = 4): string {
  return v.toString(16).toUpperCase().padStart(w, '0');
}
