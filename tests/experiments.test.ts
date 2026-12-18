import { describe, expect, it } from 'vitest';
import { assemble } from '../src/emu/assembler';
import { Machine } from '../src/emu/machine';
import { AX, BX, CX, DX, SI, DI, CF, ZF, SF, OF, PF, AF, physicalAddress } from '../src/emu/cpu';
import { EXPERIMENTS } from '../src/content/experiments';

const REG16 = { AX, BX, CX, DX, SI, DI } as const;
const REG8 = { AL: [AX, 0], AH: [AX, 8], BL: [BX, 0], DH: [DX, 8] } as const;
const FLAGS = { CF, ZF, SF, OF, PF, AF } as const;

describe('Lab manual experiments', () => {
  for (const exp of EXPERIMENTS) {
    describe(`Experiment ${exp.number}: ${exp.title}`, () => {
      for (const prog of exp.programs) {
        it(prog.title, () => {
          const asm = assemble(prog.code);
          expect(asm.errors).toEqual([]);
          const m = new Machine();
          for (const i of prog.inputs) m.poke(i.segment, i.offset, i.bytes);
          m.loadProgram(asm);
          const run = m.run();
          expect(run.reason, run.message).toBe('breakpoint');

          const { cpu } = m;
          for (const [name, want] of Object.entries(prog.expect.registers ?? {})) {
            const got = name in REG16
              ? cpu.regs[REG16[name as keyof typeof REG16]]
              : (cpu.regs[REG8[name as keyof typeof REG8][0]] >> REG8[name as keyof typeof REG8][1]) & 0xff;
            expect(hex(got), name).toBe(hex(want!));
          }
          for (const [name, want] of Object.entries(prog.expect.flags ?? {})) {
            expect(cpu.getFlag(FLAGS[name as keyof typeof FLAGS]), name).toBe(want);
          }
          for (const mem of prog.expect.memory ?? []) {
            expect(m.peek(mem.segment, mem.offset, mem.bytes.length).map((b) => hex(b))).toEqual(mem.bytes.map((b) => hex(b)));
          }
        });
      }
    });
  }

  it('Experiment 1: physical address 2000:1000 is 21000H', () => {
    expect(physicalAddress(0x2000, 0x1000)).toBe(0x21000);
    expect(physicalAddress(0xffff, 0x0010)).toBe(0x00000); // wraps at 1 MB
  });
});

function hex(v: number): string {
  return v.toString(16).toUpperCase();
}
