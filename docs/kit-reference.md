# Trainer kit reference (ET-8086-AD-LCD)

Notes taken from the kit video Sudhanshu supplied and from the lab manuals.
Traditional Mode is modelled on this. Where the blueprint and the real kit
differ, we follow the real kit (decided 18 Dec 2026).

![Kit top view](kit-top-view.jpg)

## What the real kit has

| Part | Detail from the video |
| --- | --- |
| Display | 20 × 4 character LCD (JHD 204A), yellow-green backlight, contrast pot beside it |
| Input | External PC keyboard over USB (the demo keyboard has red WASD and arrow caps) |
| Board keys | Two red keys: **RESET** and **STEP** |
| Power-on prompt | `ET-86LCD_` with a blinking block cursor |
| Chips | 8086 CPU, 8087 and 8088 sockets, 2 × 8255 (8255-I on J1, 8255-II), 8253 timer, 8259 PIC, 8251 USART |
| Memory | EPROM EVEN/ODD pair, RAM I–IV |
| Connectors | DB9 (J7), DB25 (J6), headers J3/J4/J5, power connector, backup battery |
| Assembler line | `1000:0100 ... MOV AL,..` (address, bytes, then source) |

## Memory and register defaults used by the emulator

| Item | Value |
| --- | --- |
| Program load address | `1000:0100` |
| DS, ES, SS | `0000` |
| SP | `FFFE` |
| Data area used by the lab programs | `0000:5000` onwards |
| Kit assembler radix | hexadecimal by default (`MOV AX,1234` means 1234H) |

## I/O ports (8255-I, from KEYBOARD_INTERFACE.pdf)

| Port | Use |
| --- | --- |
| `8801H` | Port A |
| `8803H` | Port B |
| `8805H` | Port C |
| `8807H` | Control word |

The ET-KB 20-key matrix is scanned through these ports. The keypad program in
the manual (at `1000:0200`) is reproduced byte for byte by our assembler, see
`tests/assembler.test.ts`.

## Monitor software interrupts

The real monitor ROM is not documented in the material we have, so these are
our own definitions, written to fit how the manual programs use them. They are
implemented in `src/emu/monitor.ts` and will
be documented in the downloadable user manual.

| Call | What it does in INDOORLABS |
| --- | --- |
| `INT AC` | Show AL in the DATA field as two hex digits |
| `INT AE` | Show AX in the ADDR field as four hex digits |
| `INT AB` | Short delay (keypad debounce); registers are kept |
| `INT 03` | Breakpoint: stop and show `BREAK AT INT 03` and the registers |

## Blueprint versus the real kit (decided: match the real kit)

| Blueprint says | Real kit has | Decision |
| --- | --- | --- |
| 16 × 2 green LCD | 20 × 4 yellow-green LCD | Match the real kit |
| INT key | RESET and STEP keys | Match the real kit |
| On-board hex keypad | PC keyboard | PC keyboard on desktop, kit-style keypad on phones |

## Simulated peripherals (phase 6)

`src/emu/ppi.ts` models the 8255-I in mode 0 only (modes 1 and 2 are not simulated). Reading
port A, B or C returns the pin level for input halves and the output latch for output halves.
Writing a mode word clears all three latches, as on the real chip. A module is attached to J1
at a time:

- **ET-KB keypad**: 20 keys, code = row × 8 + column (00H to 13H). A key reads back on its
  PA column bit when its row line (PC0 to PC2) is driven high. With nothing pressed, port A reads 00H.
- **LEDs and switches**: 8 LEDs show port B, 8 switches feed port A.

Sound (`src/audio/keysound.ts`) is synthesised with Web Audio, so there are no audio files. It
is muted by default; the choice is stored in `localStorage` under `indoorlabs.sound`.
