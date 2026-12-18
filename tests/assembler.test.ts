import { describe, expect, it } from 'vitest';
import { assemble, assembleOne } from '../src/emu/assembler';
import { Machine } from '../src/emu/machine';
import { AX, BX, CX } from '../src/emu/cpu';

const bytes = (src: string, opts = {}) => {
  const r = assemble(src, opts);
  expect(r.errors).toEqual([]);
  return r.chunks.flatMap((c) => c.bytes);
};
const hex = (b: number[]) => b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');

describe('assembler: encodings', () => {
  it('matches the ET-KB keypad listing for the ET-8086-AD-LCD kit, byte for byte', () => {
    // Program from KEYBOARD_INTERFACE.pdf, entered at 1000:0200 (kit numbers are hex).
    const src = `ORG 200
MOV DX,8807
MOV AL,90
OUT DX,AL
MOV BH,00
MOV BL,01
MOV AL,BL
MOV DX,8805
OUT DX,AL
MOV DX,8801
IN AL,DX
CALL 023E
CMP AL,08
JS 022B
ADD BH,08
CMP BH,18
JNS 0206
MOV AL,BL
RCL AL,01
MOV BL,AL
JMP 020A
OR AL,BH
MOV AH,00
INT AC
ORG 23E
OR AL,AL
JNZ 0245
MOV AL,08
RET
MOV CH,00
ROR AL,01
JC 024F
INC CH
JMP 0247
MOV AL,CH
RET`;
    const r = assemble(src, { loadSegment: 0x1000, defaultRadix: 16 });
    expect(r.errors).toEqual([]);
    const at = (off: number) => r.listing.find((l) => l.offset === off)!.bytes;
    expect(hex(at(0x200))).toBe('BA 07 88');
    expect(hex(at(0x203))).toBe('B0 90');
    expect(hex(at(0x205))).toBe('EE');
    expect(hex(at(0x206))).toBe('B7 00');
    expect(hex(at(0x20a))).toBe('88 D8');
    expect(hex(at(0x213))).toBe('EC');
    expect(hex(at(0x214))).toBe('E8 27 00');
    expect(hex(at(0x217))).toBe('3C 08');
    expect(hex(at(0x219))).toBe('78 10');
    expect(hex(at(0x21b))).toBe('80 C7 08');
    expect(hex(at(0x21e))).toBe('80 FF 18');
    expect(hex(at(0x221))).toBe('79 E3');
    expect(hex(at(0x225))).toBe('D0 D0');
    expect(hex(at(0x227))).toBe('88 C3');
    expect(hex(at(0x229))).toBe('EB DF');
    expect(hex(at(0x22b))).toBe('08 F8');
    expect(hex(at(0x22f))).toBe('CD AC');
    expect(hex(at(0x23e))).toBe('08 C0');
    expect(hex(at(0x240))).toBe('75 03');
    expect(hex(at(0x245))).toBe('B5 00');
    expect(hex(at(0x247))).toBe('D0 C8');
    expect(hex(at(0x249))).toBe('72 04');
    expect(hex(at(0x24b))).toBe('FE C5');
    expect(hex(at(0x24d))).toBe('EB F8');
    expect(hex(at(0x24f))).toBe('88 E8');
  });

  it('encodes the common lab-manual forms', () => {
    expect(hex(bytes('MOV SI, 5000H'))).toBe('BE 00 50');
    expect(hex(bytes('MOV AX, [SI]'))).toBe('8B 04');
    expect(hex(bytes('MOV [SI], AX'))).toBe('89 04');
    expect(hex(bytes('MOV AL, [5000H]'))).toBe('A0 00 50');
    expect(hex(bytes('MOV [5006H], AL'))).toBe('A2 06 50');
    expect(hex(bytes('ADD AL, [5003H]'))).toBe('02 06 03 50');
    expect(hex(bytes('ADC AL, 00H'))).toBe('14 00');
    expect(hex(bytes('MOV CL, [BP+05H]'))).toBe('8A 4E 05');
    expect(hex(bytes('MOV CL, [BP]'))).toBe('8A 4E 00');
    expect(hex(bytes('MOV CL, [BX+SI+03H]'))).toBe('8A 48 03');
    expect(hex(bytes('MOV CL, [BX][SI]'))).toBe('8A 08');
    expect(hex(bytes('MOV AX, ES:[DI]'))).toBe('26 8B 05');
    expect(hex(bytes('MOV BYTE PTR [SI], 05H'))).toBe('C6 04 05');
    expect(hex(bytes('ADD WORD PTR [BX], 1234H'))).toBe('81 07 34 12');
    expect(hex(bytes('ADD WORD PTR [BX], 5'))).toBe('83 07 05');
    expect(hex(bytes('INT 03H'))).toBe('CC');
    expect(hex(bytes('INT 21H'))).toBe('CD 21');
    expect(hex(bytes('REP MOVSB'))).toBe('F3 A4');
    expect(hex(bytes('SHL AX, CL'))).toBe('D3 E0');
    expect(hex(bytes('XCHG AX, BX'))).toBe('93');
    expect(hex(bytes('IN AL, 60H'))).toBe('E4 60');
    expect(hex(bytes("MOV AL, 'A'"))).toBe('B0 41');
    expect(hex(bytes('MOV AL, 1010B'))).toBe('B0 0A');
    expect(hex(bytes('MOV AL, 17Q'))).toBe('B0 0F');
  });

  it('picks short jumps backwards and grows forward jumps only when needed', () => {
    const near = bytes(`JMP L1\nNOP\nL1: HLT`);
    expect(hex(near)).toBe('EB 01 90 F4');
    const far = bytes(`JMP L1\nDB 200 DUP(0)\nL1: HLT`);
    expect(hex(far.slice(0, 3))).toBe('E9 C8 00');
    const back = bytes(`L0: NOP\nJMP L0`);
    expect(hex(back)).toBe('90 EB FD');
  });

  it('lays out data with DB, DW, DUP, strings and EQU', () => {
    const b = bytes(`COUNT EQU 3\nARR DB 1, 2, COUNT\nW DW 1234H, ?\nS DB 'HI', 0\nZ DB 2 DUP(0AAH)`);
    expect(hex(b)).toBe('01 02 03 34 12 00 00 48 49 00 AA AA');
  });

  it('uses variable types for operand size', () => {
    const r = assemble(`MOV AL, VAL\nINC VAL\nMOV AX, WVAL[SI]\nHLT\nVAL DB 5\nWVAL DW 7`);
    expect(r.errors).toEqual([]);
    expect(hex(r.listing[1].bytes)).toBe('FE 06 0C 01');
  });

  it('supports SEGMENT/ASSUME/END programs', () => {
    const src = `DATA SEGMENT
NUM1 DW 1234H
NUM2 DW 5140H
SUM DW ?
DATA ENDS
CODE SEGMENT
ASSUME CS:CODE, DS:DATA
START: MOV AX, DATA
MOV DS, AX
MOV AX, NUM1
ADD AX, NUM2
MOV SUM, AX
INT 03H
CODE ENDS
END START`;
    const r = assemble(src, { loadSegment: 0x2000 });
    expect(r.errors).toEqual([]);
    expect(r.entry).toEqual({ cs: 0x2001, ip: 0 });
    const m = new Machine();
    m.loadProgram(r);
    expect(m.run().reason).toBe('breakpoint');
    expect(m.peek(0x2000, 4, 2)).toEqual([0x74, 0x63]);
  });
});

describe('assembler: helpful errors', () => {
  const err = (src: string) => assemble(src).errors[0]?.message ?? '';
  it('asks for BYTE PTR / WORD PTR when the size is unclear', () => {
    expect(err('MOV [SI], 05H')).toMatch(/BYTE PTR or WORD PTR/);
    expect(err('INC [BX]')).toMatch(/BYTE PTR or WORD PTR/);
  });
  it('explains 8086-only restrictions', () => {
    expect(err('SHL AX, 4')).toMatch(/only SHL by 1 or by CL/);
    expect(err('MOV DS, 1000H')).toMatch(/load it into AX first/);
    expect(err('MOV [SI], [DI]')).toMatch(/memory to memory/);
    expect(err('PUSH 5')).toMatch(/cannot PUSH a number/);
    expect(err('MOV AL, BX')).toMatch(/different sizes/);
    expect(err('MOV AL, 300')).toMatch(/does not fit in a byte/);
  });
  it('reports undefined labels and out-of-range conditional jumps with line numbers', () => {
    const r = assemble('NOP\nJNZ NOWHERE');
    expect(r.errors[0]).toEqual({ line: 2, message: "Undefined symbol 'NOWHERE'" });
    const far = assemble('JZ L\nDB 200 DUP(0)\nL: HLT');
    expect(far.errors[0].message).toMatch(/can only reach/);
    expect(assemble('A: NOP\nA: NOP').errors[0].message).toMatch(/more than once/);
  });
  it('rejects unknown instructions', () => {
    expect(err('MOVE AX, BX')).toMatch(/Unknown instruction 'MOVE'/);
  });
});

describe('kit monitor single-line assembly', () => {
  it('assembles one line at a fixed address with hex numbers', () => {
    expect(assembleOne('MOV SI,5000', 0x1000, 0x100)).toEqual({ bytes: [0xbe, 0x00, 0x50] });
    expect(assembleOne('JNZ 0108', 0x1000, 0x110)).toEqual({ bytes: [0x75, 0xf6] });
    expect(assembleOne('MOV AX,', 0x1000, 0x100)).toHaveProperty('error');
  });
});

describe('machine safety', () => {
  it('stops an infinite loop with the watchdog', () => {
    const m = new Machine();
    m.loadProgram(assemble('L: JMP L'));
    const r = m.run(10_000);
    expect(r.reason).toBe('limit');
    expect(r.steps).toBe(10_000);
  });
  it('reports a divide overflow instead of crashing', () => {
    const m = new Machine();
    m.loadProgram(assemble('MOV AX, 1000H\nMOV BL, 0\nDIV BL\nINT 3'));
    expect(m.run().reason).toBe('error');
  });
  it('steps back through history (time-travel debugging)', () => {
    const m = new Machine();
    m.cpu.historyLimit = 100;
    m.loadProgram(assemble('MOV AX, 1\nMOV BX, 2\nADD AX, BX\nMOV [5000H], AX\nINT 3'));
    for (let i = 0; i < 4; i++) m.step();
    expect(m.cpu.regs[AX]).toBe(3);
    expect(m.peek(0, 0x5000, 2)).toEqual([3, 0]);
    m.cpu.stepBack();
    expect(m.peek(0, 0x5000, 2)).toEqual([0, 0]);
    m.cpu.stepBack();
    expect(m.cpu.regs[AX]).toBe(1);
    expect(m.cpu.regs[BX]).toBe(2);
    expect(m.cpu.regs[CX]).toBe(0);
  });
});
