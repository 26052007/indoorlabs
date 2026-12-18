import { describe, expect, it } from 'vitest';
import { KitMonitor } from '../src/emu/monitor';

function type(m: KitMonitor, text: string) {
  for (const ch of text) m.key(ch === '\n' ? 'Enter' : ch);
}
function run(m: KitMonitor) {
  let n = 0;
  while (m.runSlice(1000) && n++ < 1000);
}
const rows = (m: KitMonitor) => m.screen().rows.map((r) => r.trimEnd());

describe('kit monitor', () => {
  it('starts with the ET-86LCD banner and a prompt', () => {
    const m = new KitMonitor();
    expect(rows(m)).toEqual(['ET-86LCD', '>', '', '']);
    expect(m.screen().cursor).toEqual({ row: 1, col: 1 });
  });

  it('runs the 16-bit addition the way a student types it on the kit', () => {
    const m = new KitMonitor();
    type(m, 'A 1000:0100\n');
    const cur = (mm: KitMonitor) => rows(mm)[mm.screen().cursor!.row];
    expect(cur(m)).toBe('1000:0100');
    type(m, 'MOV SI,5000\nMOV AX,[SI]\nINC SI\nINC SI\nMOV BX,[SI]\nADD AX,BX\nINC SI\nINC SI\nMOV [SI],AX\nINT 3\n\n');
    type(m, 'E 5000\n34 12 40 51');
    m.key('Escape');
    type(m, 'G 1000:0100\n');
    expect(m.screen().running).toBe(true);
    run(m);
    const r = rows(m);
    expect(r).toContain('BREAK AT INT 03');
    expect(r).toContain('AX=6374 BX=5140');
    type(m, 'D 5000\n');
    expect(rows(m).slice(0, 3)).toEqual(['5000 34 12 40 51', '5004 74 63 00 00', '5008 00 00 00 00']);
  });

  it('unassembles and pages with Enter', () => {
    const m = new KitMonitor();
    type(m, 'A\nMOV AL,BL\nINT AC\nINC CH\n\nU 100\n');
    expect(rows(m).slice(0, 3)).toEqual(['0100 MOV AL,BL', '0102 INT AC', '0104 INC CH']);
    expect(rows(m)[3]).toBe('ENTER=MORE  ESC=END');
  });

  it('shows short assembler errors and keeps the address', () => {
    const m = new KitMonitor();
    type(m, 'A\nMOV AX,BL\n');
    expect(rows(m).slice(-2)).toEqual(['ERROR: SIZE MISMATCH', '1000:0100']);
    expect(m.screen().detail).toMatch(/different sizes/);
  });

  it('traces with the STEP key and edits registers', () => {
    const m = new KitMonitor();
    type(m, 'A\nMOV AL,12\nADD AL,30\n\n');
    m.stepKey();
    expect(rows(m)).toEqual(['AX=0012 BX=0000', 'CX=0000 DX=0000', '0102 ADD AL,30', '>']);
    type(m, 'R BX\n');
    expect(rows(m).at(-1)).toBe('BX=0000 :');
    type(m, '1234\nR\n');
    expect(rows(m).slice(0, 3)).toEqual(['AX=0012 BX=1234', 'CX=0000 DX=0000', 'SP=FFFE BP=0000']);
  });

  it('runs a program that never ends until RESET, keeping memory', () => {
    const m = new KitMonitor();
    type(m, 'A\nMOV AX,1234\nINT AE\nMOV AL,5A\nINT AC\nINT AB\nJMP 0105\n\nG\n');
    for (let i = 0; i < 20; i++) expect(m.runSlice(5000)).toBe(true);
    expect(rows(m)[3]).toBe('ADDR 1234  DATA 5A');
    m.reset();
    expect(rows(m)).toEqual(['ET-86LCD', '>', '', '']);
    type(m, 'U 100\n');
    expect(rows(m)[0]).toBe('0100 MOV AX,1234');
  });

  it('stops on an interrupt the kit does not provide', () => {
    const m = new KitMonitor();
    type(m, 'A\nINT 21\n\nG\n');
    run(m);
    expect(rows(m)).toContain('INT 21 NOT ON KIT');
  });
});
