import { describe, expect, it } from 'vitest';
import { disassembleAt, disassemble } from '../src/emu/disassembler';
import { assembleOne, assemble } from '../src/emu/assembler';
import { CPU8086 } from '../src/emu/cpu';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) & 0xff;
  };
}

const dis = (bytes: number[], off = 0x100) => disassembleAt((i) => bytes[i] ?? 0, off);

describe('disassembler', () => {
  it('reads the kit keypad listing back', () => {
    expect(dis([0x88, 0xd8]).text).toBe('MOV AL,BL');
    expect(dis([0xcd, 0xac]).text).toBe('INT AC');
    expect(dis([0xfe, 0xc5]).text).toBe('INC CH');
    expect(dis([0xe8, 0x27, 0x00], 0x200).text).toBe('CALL 022A');
    expect(dis([0x79, 0xe3], 0x220).text).toBe('JNS 0205');
    expect(dis([0x8b, 0x44, 0x02]).text).toBe('MOV AX,[SI+02]');
    expect(dis([0x26, 0x8a, 0x47, 0xfe]).text).toBe('MOV AL,ES:[BX-02]');
    expect(dis([0xc6, 0x06, 0x00, 0x50, 0x12]).text).toBe('MOV BYTE PTR [5000],12');
    expect(dis([0xf3, 0xa4]).text).toBe('REP MOVSB');
    expect(dis([0xcc]).text).toBe('INT 3');
  });

  it('round-trips through the kit assembler', () => {
    const r = rng(12345);
    let checked = 0;
    const failures: string[] = [];
    for (let n = 0; n < 40000; n++) {
      const bytes = [r(), r(), r(), r(), r(), r(), r()];
      const d = dis(bytes);
      if (d.text.startsWith('DB') || d.text.includes('ESC') || d.text.startsWith('LOCK') || /^(REP|REPNZ) (?!MOVS|CMPS|STOS|LODS|SCAS)/.test(d.text)) continue;
      if (/^[A-Z]S: /.test(d.text)) continue;
      const a = assembleOne(d.text, 0x1000, 0x100);
      if ('error' in a) {
        failures.push(`${d.text}: ${a.error}`);
        continue;
      }
      // Text → bytes → text → bytes must reach a fixed point (the 8086 has
      // several encodings for some instructions, e.g. a zero-padded disp16).
      const again = dis(a.bytes).text;
      const b = assembleOne(again, 0x1000, 0x100);
      if ('error' in b || b.bytes.join() !== a.bytes.join()) failures.push(`${d.text} -> ${again}`);
      checked++;
    }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(checked).toBeGreaterThan(20000);
  });

  it('agrees with the CPU on instruction length', () => {
    const r = rng(999);
    const cpu = new CPU8086();
    cpu.interruptHook = () => true;
    let checked = 0;
    for (let n = 0; n < 30000; n++) {
      const bytes = [r(), r(), r(), r(), r(), r(), r(), r()];
      const d = dis(bytes);
      // Skip anything that changes IP on purpose.
      const t = d.text.replace(/^([A-Z]S: )?(LOCK )?/, '');
      if (/^(J|CALL|RET|LOOP|INT|IRET|HLT|DB|ESC)/.test(t) || /^(LOCK |REP |REPNZ )*(J|CALL|RET|LOOP|INT|IRET|HLT)/.test(t)) continue;
      if (/^(REP|REPNZ) /.test(t) || /(J|CALL|RET|LOOP|INT|IRET|HLT)/.test(t.split(' ').slice(0, 2).join(' '))) continue; // REP loops back while CX != 0
      cpu.reset();
      cpu.regs.fill(0);
      cpu.sregs[1] = 0x2000;
      cpu.sregs[3] = 0x3000;
      cpu.ip = 0x100;
      cpu.load(0x2000, 0x100, bytes);
      cpu.step();
      expect(cpu.ip - 0x100, d.text).toBe(d.length);
      checked++;
    }
    expect(checked).toBeGreaterThan(15000);
  });

  it('lists a whole program', () => {
    const p = assemble('MOV SI, 5000H\nMOV AX, [SI]\nADD AX, [SI+2]\nINT 03H');
    const mem = new Uint8Array(0x100000);
    for (const c of p.chunks) mem.set(c.bytes, (c.segment << 4) + c.offset);
    expect(disassemble(mem, 0x1000, 0x100, 4).map((d) => `${d.offset.toString(16)} ${d.text}`)).toEqual([
      '100 MOV SI,5000',
      '103 MOV AX,[SI]',
      '105 ADD AX,[SI+02]',
      '108 INT 3',
    ]);
  });
});
