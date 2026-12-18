import { describe, expect, it } from 'vitest';
import { assemble } from '../src/emu/assembler';
import { KitMonitor } from '../src/emu/monitor';
import { Session } from '../src/emu/session';
import { AX, BX, CX, DX, SI, DI, CF, ZF, SF, OF, PF, AF, CPU8086 } from '../src/emu/cpu';
import { ALL_EXPERIMENTS, EXPERIMENTS, type Program } from '../src/content/experiments';

const REG16 = { AX, BX, CX, DX, SI, DI } as const;
const REG8 = { AL: [AX, 0], AH: [AX, 8], BL: [BX, 0], DH: [DX, 8] } as const;
const FLAGS = { CF, ZF, SF, OF, PF, AF } as const;
const hex = (v: number) => v.toString(16).toUpperCase();

function check(cpu: CPU8086, peek: (s: number, o: number, n: number) => number[], p: Program) {
  for (const [name, want] of Object.entries(p.expect.registers ?? {})) {
    const got = name in REG16 ? cpu.regs[REG16[name as keyof typeof REG16]] : (cpu.regs[REG8[name as keyof typeof REG8][0]] >> REG8[name as keyof typeof REG8][1]) & 0xff;
    expect(hex(got), name).toBe(hex(want!));
  }
  for (const [name, want] of Object.entries(p.expect.flags ?? {})) expect(cpu.getFlag(FLAGS[name as keyof typeof FLAGS]), name).toBe(want);
  for (const m of p.expect.memory ?? []) expect(peek(m.segment, m.offset, m.bytes.length).map(hex)).toEqual(m.bytes.map(hex));
}

/** Run a Pro Mode session until it stops or `maxSlices` slices have passed. */
function runPro(s: Session, maxSlices = 400) {
  s.startRun();
  for (let i = 0; i < maxSlices && s.runSlice(); i++);
}

function loadOnKit(kit: KitMonitor, p: Program) {
  const r = assemble(p.code);
  expect(r.errors).toEqual([]);
  for (const c of [...r.chunks, ...p.inputs]) kit.load(c.segment, c.offset, c.bytes);
  kit.cpu.sregs[1] = r.entry.cs;
  kit.cpu.ip = r.entry.ip;
}

function typeOnKit(kit: KitMonitor, text: string) {
  for (const ch of text) kit.key(ch === '\n' ? 'Enter' : ch);
}

function runKit(kit: KitMonitor) {
  for (let i = 0; i < 400 && kit.runSlice(20_000); i++);
}

describe('every lab-manual program, in Pro Mode and on the kit', () => {
  for (const exp of EXPERIMENTS) {
    for (const p of exp.programs) {
      it(`Pro: ${p.id}`, () => {
        const s = new Session();
        expect(s.load(p.code, p.inputs)).toBe(true);
        runPro(s);
        const v = s.view();
        expect(v.status, v.message).toBe('breakpoint');
        expect(v.lcd[3]).toContain('BREAK AT INT 03');
        check(s['machine'].cpu, (a, b, n) => s['machine'].peek(a, b, n), p);
      });

      it(`Kit: ${p.id}`, () => {
        const kit = new KitMonitor();
        loadOnKit(kit, p);
        typeOnKit(kit, 'G\n');
        runKit(kit);
        const screen = kit.screen();
        expect(screen.running).toBe(false);
        expect(screen.rows.join('|')).toContain('BREAK AT INT 03');
        check(kit.cpu, (a, b, n) => Array.from({ length: n }, (_, i) => kit.cpu.read8(a, (b + i) & 0xffff)), p);
      });
    }
  }
});

describe('Experiment 7 in Pro Mode and on the kit', () => {
  const [leds, keypad] = ALL_EXPERIMENTS[6].programs;

  it('Pro: switches drive the LEDs', () => {
    const s = new Session();
    s.setModule('leds');
    s.setSwitches(0xa5);
    s.load(leds.code, leds.inputs);
    runPro(s, 2);
    expect(s.view().io.leds).toBe(0xa5);
    s.setSwitches(0x3c);
    s.startRun();
    s.runSlice();
    expect(s.view().io.leds).toBe(0x3c);
  });

  it('Pro: a program that uses the ports is not stopped by the stuck-loop watchdog', () => {
    const s = new Session();
    s.setModule('keypad');
    s.load(keypad.code, keypad.inputs);
    s.startRun();
    for (let i = 0; i < 260; i++) expect(s.runSlice()).toBe(true); // 6.5M instructions, over the 5M limit
    expect(s.view().status).toBe('running');
    s.stop();
    expect(s.view().status).toBe('paused');
  });

  it('Pro: a plain endless loop is still stopped by the watchdog', () => {
    const s = new Session();
    s.load('HERE: JMP HERE', []);
    s.startRun();
    let n = 0;
    while (s.runSlice() && n++ < 1000);
    expect(s.view().status).toBe('paused');
    expect(s.view().message).toContain('stuck in a loop');
  });

  it('Pro: the keypad shows the key code in the DATA field', () => {
    const s = new Session();
    s.setModule('keypad');
    s.load(keypad.code, keypad.inputs);
    s.setKey(0x13, true);
    runPro(s, 2);
    const v = s.view();
    expect(v.lcd[2]).toContain('DATA 13');
    expect(v.io.control).toBe(0x90);
  });

  it('Kit: switches drive the LEDs', () => {
    const kit = new KitMonitor();
    kit.setModule('leds');
    kit.setSwitches(0x5a);
    loadOnKit(kit, leds);
    typeOnKit(kit, 'G\n');
    kit.runSlice(2000);
    expect(kit.screen().io.leds).toBe(0x5a);
  });

  it('Kit: the keypad shows the key code in the DATA field', () => {
    const kit = new KitMonitor();
    kit.setModule('keypad');
    loadOnKit(kit, keypad);
    kit.setKey(0x07, true);
    typeOnKit(kit, 'G\n');
    kit.runSlice(5000);
    expect(kit.screen().rows.join('|')).toContain('DATA 07');
  });
});
