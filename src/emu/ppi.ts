/**
 * Intel 8255 programmable peripheral interface, mode 0 only (basic I/O),
 * which is all the lab experiments use. Includes the bit set/reset command
 * for port C. Mode 1 and 2 control words are accepted but behave like mode 0.
 */
export interface PpiPins {
  /** Levels the outside world drives onto the input pins of each port. */
  readA(): number;
  readB(): number;
  readC(): number;
}

export class Ppi8255 {
  control = 0x9b; // after reset every port is an input
  private latchA = 0;
  private latchB = 0;
  private latchC = 0;
  pins: PpiPins = { readA: () => 0, readB: () => 0, readC: () => 0 };

  reset(): void {
    this.control = 0x9b;
    this.latchA = this.latchB = this.latchC = 0;
  }

  private get aIn() { return (this.control & 0x10) !== 0; }
  private get bIn() { return (this.control & 0x02) !== 0; }
  private get cUpperIn() { return (this.control & 0x08) !== 0; }
  private get cLowerIn() { return (this.control & 0x01) !== 0; }
  private get cOutMask() { return (this.cUpperIn ? 0 : 0xf0) | (this.cLowerIn ? 0 : 0x0f); }

  /** Levels this chip drives on its pins (inputs float low). */
  get outA(): number { return this.aIn ? 0 : this.latchA; }
  get outB(): number { return this.bIn ? 0 : this.latchB; }
  get outC(): number { return this.latchC & this.cOutMask; }

  /** reg: 0 = port A, 1 = port B, 2 = port C, 3 = control. */
  read(reg: number): number {
    switch (reg & 3) {
      case 0: return this.aIn ? this.pins.readA() & 0xff : this.latchA;
      case 1: return this.bIn ? this.pins.readB() & 0xff : this.latchB;
      case 2: {
        const out = this.cOutMask;
        return ((this.latchC & out) | (this.pins.readC() & ~out)) & 0xff;
      }
      default: return 0xff; // the control register cannot be read
    }
  }

  write(reg: number, v: number): void {
    v &= 0xff;
    switch (reg & 3) {
      case 0: this.latchA = v; break;
      case 1: this.latchB = v; break;
      case 2: this.latchC = v; break;
      default:
        if (v & 0x80) {
          this.control = v;
          this.latchA = this.latchB = this.latchC = 0; // a mode change clears the output latches
        } else {
          const bit = (v >> 1) & 7;
          if (v & 1) this.latchC |= 1 << bit;
          else this.latchC &= ~(1 << bit);
        }
    }
  }
}

/** Kit I/O map: 8255-I sits on odd addresses 8801H, 8803H, 8805H, 8807H (the upper data byte). */
export const PPI1_BASE = 0x8800;
export function ppiRegister(port: number): number | null {
  if ((port & 0xfff9) !== 0x8801) return null; // odd, 8800H to 8807H
  return (port >> 1) & 3;
}

// ------------------------------------------------------------ attached boards

export type ModuleId = 'keypad' | 'leds';

/** The ET-KB keypad: 20 keys in 3 rows of 8 columns (the last row has 4). Codes 00H to 13H. */
export const KEYPAD_KEYS = 20;

export class Peripherals {
  readonly ppi = new Ppi8255();
  module: ModuleId = 'keypad';
  keys = new Set<number>();
  /** Slide switches on the LED board, bit 0 = D0. */
  switches = 0;

  constructor() {
    this.ppi.pins = {
      readA: () => {
        if (this.module === 'leds') return this.switches;
        // The keypad drives a column high when a pressed key joins it to a driven row.
        const rows = this.ppi.outC & 7;
        let cols = 0;
        for (const k of this.keys) if (rows & (1 << (k >> 3))) cols |= 1 << (k & 7);
        return cols;
      },
      readB: () => 0,
      readC: () => 0,
    };
  }

  reset(): void {
    this.ppi.reset();
  }

  setModule(m: ModuleId): void {
    this.module = m;
    this.keys.clear();
  }

  setKey(code: number, down: boolean): void {
    if (code < 0 || code >= KEYPAD_KEYS) return;
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  setSwitches(v: number): void {
    this.switches = v & 0xff;
  }

  /** Port I/O for the CPU. */
  read(port: number): number {
    const r = ppiRegister(port);
    return r === null ? 0xff : this.ppi.read(r);
  }

  write(port: number, v: number): void {
    const r = ppiRegister(port);
    if (r !== null) this.ppi.write(r, v);
  }

  view(): IoView {
    return {
      module: this.module,
      control: this.ppi.control,
      portA: this.ppi.outA,
      portB: this.ppi.outB,
      portC: this.ppi.outC,
      leds: this.module === 'leds' ? this.ppi.outB : 0,
      switches: this.switches,
      keys: [...this.keys],
    };
  }
}

export interface IoView {
  module: ModuleId;
  control: number;
  portA: number;
  portB: number;
  portC: number;
  /** LED board: the 8 LEDs on port B (lit = 1). */
  leds: number;
  switches: number;
  keys: number[];
}
