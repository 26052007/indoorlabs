import { describe, expect, it } from 'vitest';
import { Ppi8255, Peripherals, ppiRegister } from '../src/emu/ppi';
import { KitMonitor } from '../src/emu/monitor';
import { assemble } from '../src/emu/assembler';
import { INTERFACING } from '../src/content/experiments';

describe('8255', () => {
  it('maps the kit ports 8801H to 8807H and ignores other addresses', () => {
    expect([0x8801, 0x8803, 0x8805, 0x8807].map(ppiRegister)).toEqual([0, 1, 2, 3]);
    expect(ppiRegister(0x8800)).toBeNull();
    expect(ppiRegister(0x8802)).toBeNull();
    expect(ppiRegister(0x8809)).toBeNull();
    expect(ppiRegister(0x00ac)).toBeNull();
  });

  it('powers up with every port an input and obeys the mode word', () => {
    const p = new Ppi8255();
    p.pins.readA = () => 0x5a;
    expect(p.read(0)).toBe(0x5a);
    p.write(3, 0x80); // all outputs
    p.write(0, 0xa5);
    p.write(1, 0x3c);
    p.write(2, 0xf0);
    expect([p.read(0), p.read(1), p.read(2)]).toEqual([0xa5, 0x3c, 0xf0]);
    expect([p.outA, p.outB, p.outC]).toEqual([0xa5, 0x3c, 0xf0]);
    p.write(3, 0x90); // A input again: changing the mode clears the latches
    expect(p.read(0)).toBe(0x5a);
    expect(p.read(1)).toBe(0);
  });

  it('splits port C into upper and lower halves', () => {
    const p = new Ppi8255();
    p.pins.readC = () => 0xaf;
    p.write(3, 0x88); // upper input, lower output
    p.write(2, 0x05);
    expect(p.read(2)).toBe(0xa5); // upper pins 0xA, lower latch 0x5
  });

  it('bit set/reset changes one bit of port C only', () => {
    const p = new Ppi8255();
    p.write(3, 0x80);
    p.write(3, 0x0b); // set PC5
    p.write(3, 0x01); // set PC0
    expect(p.read(2)).toBe(0x21);
    p.write(3, 0x0a); // reset PC5
    expect(p.read(2)).toBe(0x01);
  });
});

describe('ET-KB keypad', () => {
  it('joins the driven row to the pressed key column', () => {
    const per = new Peripherals();
    per.write(0x8807, 0x90);
    per.setKey(0x0b, true); // row 1, column 3
    per.write(0x8805, 0x01);
    expect(per.read(0x8801)).toBe(0);
    per.write(0x8805, 0x02);
    expect(per.read(0x8801)).toBe(0x08);
    per.write(0x8805, 0x07);
    expect(per.read(0x8801)).toBe(0x08);
    per.setKey(0x0b, false);
    expect(per.read(0x8801)).toBe(0);
  });
});

function runFor(m: KitMonitor, slices: number) {
  for (let i = 0; i < slices; i++) m.runSlice(5000);
}

function loadAndGo(m: KitMonitor, code: string) {
  const r = assemble(code);
  expect(r.errors).toEqual([]);
  for (const c of r.chunks) m.load(c.segment, c.offset, c.bytes);
  for (const ch of `G ${r.entry.cs.toString(16)}:${r.entry.ip.toString(16)}\n`) m.key(ch === '\n' ? 'Enter' : ch);
}

describe('experiment 7 programs on the kit', () => {
  it('copies the switches to the LEDs', () => {
    const m = new KitMonitor();
    m.setModule('leds');
    loadAndGo(m, INTERFACING.programs[0].code);
    runFor(m, 2);
    m.setSwitches(0b1010_0110);
    runFor(m, 2);
    expect(m.screen().io.leds).toBe(0b1010_0110);
    expect(m.screen().io.control).toBe(0x90);
    m.setSwitches(0);
    runFor(m, 2);
    expect(m.screen().io.leds).toBe(0);
  });

  it('shows the code of every key of the keypad', () => {
    const m = new KitMonitor();
    m.setModule('keypad');
    loadAndGo(m, INTERFACING.programs[1].code);
    runFor(m, 3);
    expect(m.screen().rows.join('|')).not.toContain('DATA'); // no key yet
    for (let code = 0; code < 20; code++) {
      m.setKey(code, true);
      runFor(m, 3);
      expect(m.screen().rows.find((r) => r.includes('DATA'))?.trimEnd(), `key ${code}`).toBe(`ADDR       DATA ${code.toString(16).toUpperCase().padStart(2, '0')}`);
      m.setKey(code, false);
      runFor(m, 2);
    }
  });
});
