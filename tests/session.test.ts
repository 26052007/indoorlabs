import { describe, expect, it } from 'vitest';
import { Session, RUN_LIMIT } from '../src/emu/session';
import { EXPERIMENTS } from '../src/content/experiments';

function runToEnd(s: Session) {
  s.startRun();
  while (s.runSlice());
  return s.view();
}

const ADD = `MOV SI, 5000H
MOV AX, [SI]
INC SI
INC SI
MOV BX, [SI]
ADD AX, BX
INC SI
INC SI
MOV [SI], AX
INT 03H`;
const INPUT = [{ segment: 0, offset: 0x5000, bytes: [0x34, 0x12, 0x40, 0x51] }];

describe('Session', () => {
  it('loads, stops at the entry line and runs to INT 3', () => {
    const s = new Session();
    expect(s.load(ADD, INPUT)).toBe(true);
    let v = s.view();
    expect(v.status).toBe('ready');
    expect(v.line).toBe(1);
    v = runToEnd(s);
    expect(v.status).toBe('breakpoint');
    expect(v.regs[0]).toBe(0x6374);
    expect(v.lcd[0]).toBe('AX=6374 BX=5140     ');
    expect(v.lcd[3].trim()).toBe('BREAK AT INT 03');
    expect(v.memory.bytes.slice(4, 6)).toEqual([0x74, 0x63]);
    expect(v.memory.changed).toEqual([4, 5]);
  });

  it('steps, reports changed registers, and steps back', () => {
    const s = new Session();
    s.load(ADD, INPUT);
    s.step();
    let v = s.view();
    expect(v.line).toBe(2);
    expect(v.changed).toContain('SI');
    s.step();
    expect(s.view().regs[0]).toBe(0x1234);
    s.stepBack();
    v = s.view();
    expect(v.regs[0]).toBe(0);
    expect(v.line).toBe(2);
    expect(v.canStepBack).toBe(true);
  });

  it('stops at a source-line breakpoint', () => {
    const s = new Session();
    s.load(ADD, INPUT);
    s.setBreakpoints([6]);
    const v = runToEnd(s);
    expect(v.status).toBe('breakpoint');
    expect(v.line).toBe(6);
    expect(v.regs[3]).toBe(0x5140);
    // Continuing passes the breakpoint it is sitting on.
    expect(runToEnd(s).lcd[3].trim()).toBe('BREAK AT INT 03');
  });

  it('reports assembly errors with a line number', () => {
    const s = new Session();
    expect(s.load('MOV AX, BL')).toBe(false);
    const v = s.view();
    expect(v.status).toBe('error');
    expect(v.message).toMatch(/^Line 1:/);
  });

  it('pauses an endless loop instead of hanging', () => {
    const s = new Session();
    s.load('L: JMP L');
    const v = runToEnd(s);
    expect(v.status).toBe('paused');
    expect(v.instructions).toBe(RUN_LIMIT);
  });

  it('runs every lab program to completion', () => {
    for (const e of EXPERIMENTS)
      for (const p of e.programs) {
        const s = new Session();
        expect(s.load(p.code, p.inputs), p.id).toBe(true);
        expect(['breakpoint', 'halted'], p.id).toContain(runToEnd(s).status);
      }
  });

  it('keeps memory edits across Reset', () => {
    const s = new Session();
    s.load(ADD);
    s.poke(0, 0x5000, [1, 0, 2, 0]);
    s.reset();
    expect(runToEnd(s).regs[0]).toBe(3);
  });
});

describe('step history', () => {
  it('keeps only the newest steps once the ring buffer is full', async () => {
    const { CPU8086 } = await import('../src/emu/cpu');
    const cpu = new CPU8086();
    cpu.historyLimit = 3;
    cpu.load(0x1000, 0x100, [0x40, 0x40, 0x40, 0x40, 0x40]); // INC AX ×5
    cpu.sregs[1] = 0x1000;
    cpu.ip = 0x100;
    for (let i = 0; i < 5; i++) cpu.step();
    expect(cpu.regs[0]).toBe(5);
    expect(cpu.stepBack()).toBe(true);
    expect(cpu.stepBack()).toBe(true);
    expect(cpu.stepBack()).toBe(true);
    expect(cpu.regs[0]).toBe(2);
    expect(cpu.stepBack()).toBe(false);
    cpu.step();
    expect(cpu.regs[0]).toBe(3);
    expect(cpu.historyLength).toBe(1);
  });
});
