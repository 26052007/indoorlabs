/**
 * The six experiments from the MPIP lab manual, as preloaded programs.
 * Each one carries sample input data and the result the kit should show, so
 * the same definitions drive the app's "Load" buttons and the automated tests.
 */

export interface MemoryInit {
  /** Segment:offset as on the kit, e.g. 0000:5000. */
  segment: number;
  offset: number;
  bytes: number[];
}

export interface Expectation {
  registers?: Partial<Record<'AX' | 'BX' | 'CX' | 'DX' | 'SI' | 'DI' | 'AL' | 'AH' | 'BL' | 'DH', number>>;
  flags?: Partial<Record<'CF' | 'ZF' | 'SF' | 'OF' | 'PF' | 'AF', boolean>>;
  memory?: MemoryInit[];
}

export interface Program {
  id: string;
  title: string;
  /** What the student should look at after running. */
  summary: string;
  code: string;
  inputs: MemoryInit[];
  expect: Expectation;
  /** Needs the kit's 8255 and boards, so it only runs on the kit and loops until RESET. */
  kitOnly?: boolean;
}

export interface Experiment {
  number: number;
  title: string;
  aim: string;
  programs: Program[];
}

const DATA = 0x0000;

export const EXPERIMENTS: Experiment[] = [
  {
    number: 1,
    title: 'Internal architecture of 8086 (BIU & EU)',
    aim: 'Study the Bus Interface Unit and Execution Unit, and how the BIU forms a 20-bit physical address from a segment and an offset.',
    programs: [
      {
        id: 'exp1-physical-address',
        title: 'Physical address from CS:IP',
        summary: 'With CS = 2000H and IP = 1000H the BIU fetches from 2000H × 10H + 1000H = 21000H. The program reads the byte stored there.',
        code: `; Physical address = Segment x 10H + Offset
; 2000:1000 -> 20000H + 1000H = 21000H
MOV AX, 2000H
MOV DS, AX        ; DS = 2000H
MOV SI, 1000H     ; offset 1000H
MOV AL, [SI]      ; reads physical address 21000H
MOV BX, 0000H
MOV DS, BX        ; back to DS = 0000H
MOV [5000H], AL   ; copy the byte to 0000:5000
INT 03H`,
        inputs: [{ segment: 0x2000, offset: 0x1000, bytes: [0x5a] }],
        expect: { registers: { AL: 0x5a }, memory: [{ segment: DATA, offset: 0x5000, bytes: [0x5a] }] },
      },
    ],
  },
  {
    number: 2,
    title: 'Addressing modes & 16-bit addition (memory method)',
    aim: 'Understand the addressing modes and the instructions MOV, XCHG, LAHF, SAHF, PUSH, POP, IN and OUT, then add two 16-bit numbers stored in memory.',
    programs: [
      {
        id: 'exp2-16bit-add',
        title: '16-bit addition using memory',
        summary: 'Adds the words at 5000H and 5002H and stores the sum at 5004H.',
        code: `MOV SI, 5000H   ; SI points to the first number
MOV AX, [SI]    ; AX = first 16-bit number
INC SI
INC SI          ; SI = 5002H
MOV BX, [SI]    ; BX = second 16-bit number
ADD AX, BX      ; AX = AX + BX
INC SI
INC SI          ; SI = 5004H
MOV [SI], AX    ; store the sum
INT 03H         ; breakpoint: back to the monitor`,
        inputs: [{ segment: DATA, offset: 0x5000, bytes: [0x34, 0x12, 0x40, 0x51] }],
        expect: {
          registers: { AX: 0x6374, BX: 0x5140, SI: 0x5004 },
          memory: [{ segment: DATA, offset: 0x5004, bytes: [0x74, 0x63] }],
        },
      },
      {
        id: 'exp2-addressing-modes',
        title: 'Addressing modes, XCHG, LAHF/SAHF, PUSH/POP',
        summary: 'Walks through immediate, register, direct, register-indirect, based and indexed addressing.',
        code: `MOV CL, 34H            ; immediate
MOV CX, 2000H          ; immediate (16-bit)
MOV BX, 5000H          ; BX = base
MOV DL, BL             ; register
MOV AL, [5000H]        ; direct
MOV AH, [BX]           ; register indirect
MOV DH, [BX+01H]       ; register relative
MOV SI, 0002H
MOV DL, [BX+SI]        ; based indexed
MOV CH, [BX+SI+01H]    ; based indexed + displacement
XCHG AL, AH            ; exchange
STC
LAHF                   ; AH = low byte of FLAGS
PUSH AX
POP DX                 ; DX = AX via the stack
INT 03H`,
        inputs: [{ segment: DATA, offset: 0x5000, bytes: [0x11, 0x22, 0x33, 0x44] }],
        expect: { registers: { AL: 0x11, CX: 0x4400, BX: 0x5000, SI: 0x0002 } },
      },
    ],
  },
  {
    number: 3,
    title: 'Arithmetic instructions & 24-bit addition',
    aim: 'Study ADD, ADC, SUB, SBB, INC, DEC, MUL, IMUL, DIV, IDIV, NEG, CMP, CBW and CWD, then add two 24-bit numbers using the memory method.',
    programs: [
      {
        id: 'exp3-24bit-add',
        title: '24-bit addition using memory',
        summary: 'Adds the 3-byte numbers at 5000H and 5003H. The sum goes to 5006H–5008H and the final carry to 5009H.',
        code: `MOV AL, [5000H]   ; LSB of 1st number
ADD AL, [5003H]   ; + LSB of 2nd number
MOV [5006H], AL   ; store LSB of result
MOV AL, [5001H]   ; middle byte of 1st number
ADC AL, [5004H]   ; + middle byte with carry
MOV [5007H], AL   ; store middle byte
MOV AL, [5002H]   ; MSB of 1st number
ADC AL, [5005H]   ; + MSB with carry
MOV [5008H], AL   ; store MSB
MOV AL, 00H       ; clear AL (MOV keeps the carry)
ADC AL, 00H       ; AL = final carry
MOV [5009H], AL   ; store carry
INT 03H`,
        inputs: [{ segment: DATA, offset: 0x5000, bytes: [0xff, 0xee, 0xdd, 0x22, 0x33, 0x44] }],
        // DDEEFF + 443322 = 1222221
        expect: { memory: [{ segment: DATA, offset: 0x5006, bytes: [0x21, 0x22, 0x22, 0x01] }] },
      },
      {
        id: 'exp3-mul-div',
        title: 'MUL, DIV, NEG, CMP',
        summary: 'Unsigned multiply and divide on bytes and words.',
        code: `MOV AL, 12H
MOV BL, 10H
MUL BL          ; AX = 0120H
MOV CX, AX
MOV AX, 0064H   ; 100
MOV BL, 07H
DIV BL          ; AL = 0EH (14), AH = 02H (remainder)
MOV DX, AX
MOV AL, 05H
NEG AL          ; AL = FBH (-5)
MOV AH, 20H
CMP AH, 10H     ; 20H > 10H: CF = 0
INT 03H`,
        inputs: [],
        expect: { registers: { CX: 0x0120, DX: 0x020e, AL: 0xfb }, flags: { CF: false, ZF: false } },
      },
    ],
  },
  {
    number: 4,
    title: 'Logical, shift & adjustment instructions, 32-bit addition',
    aim: 'Study NOT, AND, OR, XOR, SHL, SHR, SAR and the ASCII adjust instructions AAA, AAS, AAM, AAD, then add two 32-bit numbers.',
    programs: [
      {
        id: 'exp4-32bit-add',
        title: '32-bit addition using memory',
        summary: 'Adds the 4-byte numbers at 5000H and 5004H. The sum goes to 5008H–500BH and the carry to 500CH.',
        code: `MOV AL, [5000H]
ADD AL, [5004H]
MOV [5008H], AL
MOV AL, [5001H]
ADC AL, [5005H]
MOV [5009H], AL
MOV AL, [5002H]
ADC AL, [5006H]
MOV [500AH], AL
MOV AL, [5003H]
ADC AL, [5007H]
MOV [500BH], AL
MOV AL, 00H
ADC AL, 00H
MOV [500CH], AL
INT 03H`,
        inputs: [{ segment: DATA, offset: 0x5000, bytes: [0x78, 0x56, 0x34, 0x92, 0x88, 0xa9, 0xcb, 0x8d] }],
        // 92345678 + 8DCBA988 = 1 20000000
        expect: { memory: [{ segment: DATA, offset: 0x5008, bytes: [0x00, 0x00, 0x00, 0x20, 0x01] }] },
      },
      {
        id: 'exp4-logic-shift',
        title: 'Logical and shift instructions',
        summary: 'NOT, AND, OR, XOR, SHL, SHR and SAR on sample values.',
        code: `MOV AL, 0F0H
NOT AL          ; AL = 0FH
MOV BL, 3CH
AND BL, 0FH     ; BL = 0CH
MOV CL, 30H
OR CL, 05H      ; CL = 35H
MOV DL, 0AAH
XOR DL, 0FFH    ; DL = 55H
MOV AH, 81H
SHL AH, 1       ; AH = 02H, CF = 1
MOV BH, 81H
SHR BH, 1       ; BH = 40H
MOV DH, 81H
SAR DH, 1       ; DH = C0H (sign kept)
INT 03H`,
        inputs: [],
        expect: { registers: { AL: 0x0f, BL: 0x0c, CX: 0x0035, DX: 0xc055, AH: 0x02, BX: 0x400c } },
      },
      {
        id: 'exp4-ascii-adjust',
        title: 'AAA, AAS, AAM, AAD',
        summary: 'Unpacked BCD arithmetic: 9 + 5, 4 − 7, 6 × 7 and 72 ÷ 8.',
        code: `MOV AX, 0009H
ADD AL, 05H
AAA             ; AX = 0104H (14)
MOV BX, AX
MOV AX, 0004H
SUB AL, 07H
AAS             ; AX = FF07H, CF = 1 (borrow)
MOV CX, AX
MOV AL, 06H
MOV DL, 07H
MUL DL
AAM             ; AX = 0402H (42)
MOV DX, AX
MOV AX, 0702H   ; unpacked 72
AAD             ; AX = 0048H (72)
MOV DH, 08H
DIV DH          ; AL = 09H
INT 03H`,
        inputs: [],
        expect: { registers: { BX: 0x0104, CX: 0xff07, AL: 0x09 } },
      },
    ],
  },
  {
    number: 5,
    title: 'Rotate instructions & packed BCD (DAA / DAS)',
    aim: 'Study ROL, ROR, RCL and RCR, and the decimal adjust instructions DAA and DAS.',
    programs: [
      {
        id: 'exp5-rotate',
        title: 'ROL, ROR, RCL, RCR on DH = 47H',
        summary: 'DH = 01000111. ROL gives 10001110, ROR gives 10100011, RCL (with CF = 1) gives 10001111.',
        code: `MOV DH, 47H
ROL DH, 1       ; DH = 8EH, CF = 0
MOV AL, DH
MOV DH, 47H
ROR DH, 1       ; DH = A3H, CF = 1
MOV AH, DH
MOV DH, 47H
STC             ; CF = 1
RCL DH, 1       ; DH = 8FH, CF = 0
MOV BL, DH
MOV DH, 47H
CLC
RCR DH, 1       ; DH = 23H, CF = 1
INT 03H`,
        inputs: [],
        expect: { registers: { AL: 0x8e, AH: 0xa3, BL: 0x8f, DH: 0x23 }, flags: { CF: true } },
      },
      {
        id: 'exp5-daa-das',
        title: 'DAA and DAS',
        summary: '25 + 37 = 62 in packed BCD (DAA), and 62 − 37 = 25 (DAS).',
        code: `MOV AL, 25H
MOV BL, 37H
ADD AL, BL      ; AL = 5CH
DAA             ; AL = 62H
MOV CL, AL
SUB AL, BL      ; AL = 2BH
DAS             ; AL = 25H
INT 03H`,
        inputs: [],
        expect: { registers: { AL: 0x25 }, flags: { CF: false } },
      },
    ],
  },
  {
    number: 6,
    title: 'Branch, loop, CALL/RET & array reversal',
    aim: 'Study unconditional and conditional jumps, LOOP, CALL and RET, and reverse an array of numbers in memory.',
    programs: [
      {
        id: 'exp6-reverse-array',
        title: 'Reverse an array',
        summary: 'Reverses the 5 bytes at 5000H–5004H in place.',
        code: `MOV CH, 02H        ; 5 bytes: 2 swaps
MOV SI, 5000H      ; first element
MOV DI, 5004H      ; last element
AGAIN:
MOV AL, [SI]
MOV BL, [DI]
MOV [SI], BL
MOV [DI], AL
INC SI
DEC DI
DEC CH
JNZ AGAIN
INT 03H`,
        inputs: [{ segment: DATA, offset: 0x5000, bytes: [0x01, 0x02, 0x03, 0x04, 0x05] }],
        expect: { memory: [{ segment: DATA, offset: 0x5000, bytes: [0x05, 0x04, 0x03, 0x02, 0x01] }] },
      },
      {
        id: 'exp6-loop',
        title: 'LOOP: sum 1 to 5',
        summary: 'CX counts down; AL collects 1 + 2 + 3 + 4 + 5.',
        code: `MOV CX, 05H
MOV AL, 00H
MOV BL, 01H
AGAIN:
ADD AL, BL
INC BL
LOOP AGAIN
INT 03H`,
        inputs: [],
        expect: { registers: { AL: 0x0f, CX: 0 } },
      },
      {
        id: 'exp6-call-ret',
        title: 'CALL and RET',
        summary: 'Calls a subroutine that adds BL to AL.',
        code: `MOV AL, 05H
MOV BL, 03H
CALL ADDITION
INT 03H

ADDITION:
ADD AL, BL
RET`,
        inputs: [],
        expect: { registers: { AL: 0x08 } },
      },
      {
        id: 'exp6-conditional',
        title: 'JC, JNC and JZ',
        summary: 'Adding 0FFH + 01H sets the carry, so control reaches CARRY_FOUND.',
        code: `MOV AL, 0FFH
ADD AL, 01H
JC CARRY_FOUND
MOV BL, 00H
JMP EXIT
CARRY_FOUND:
MOV BL, 0FFH
EXIT:
MOV AL, 05H
SUB AL, 05H
JZ ZERO_FOUND
MOV BH, 00H
INT 03H
ZERO_FOUND:
MOV BH, 0FFH
INT 03H`,
        inputs: [],
        expect: { registers: { BX: 0xffff } },
      },
    ],
  },
];

/**
 * Extra lab beyond the six in the manual: interfacing the 8255 with the
 * ET-KB keypad and an LED/switch board. These need the kit's peripherals,
 * so they run on the kit only, and they loop until RESET.
 */
export const INTERFACING: Experiment = {
  number: 7,
  title: 'Interfacing with the 8255: switches, LEDs and the ET-KB keypad',
  aim: 'Program the 8255 (8255-I on the kit, ports 8801H to 8807H) and use it to read switches, drive LEDs, and scan a 20-key matrix keypad.',
  programs: [
    {
      id: 'exp7-switches-leds',
      title: 'Switches to LEDs',
      summary: 'Port A reads eight switches and port B shows them on eight LEDs. Select "LEDs & switches" under Modules, run with G, and flip the switches.',
      kitOnly: true,
      code: `; 8255-I: port A = input (switches), port B = output (LEDs)
MOV DX, 8807H     ; control register
MOV AL, 90H       ; mode 0, A in, B out, C out
OUT DX, AL
AGAIN:
MOV DX, 8801H     ; port A
IN AL, DX         ; read the switches
MOV DX, 8803H     ; port B
OUT DX, AL        ; show them on the LEDs
JMP AGAIN`,
      inputs: [],
      expect: {},
    },
    {
      id: 'exp7-keypad',
      title: 'Show the key code of the ET-KB keypad',
      summary: 'Scans the 3 × 8 key matrix through ports C and A and shows the key code (00H to 13H) in the DATA field with INT AC. Select "Keypad" under Modules, run with G, and press keys.',
      kitOnly: true,
      code: `; Keypad scan, from the ET-KB interface manual
MOV DX, 8807H
MOV AL, 90H       ; A in (columns), C out (rows)
OUT DX, AL
INIT:
MOV BH, 00H       ; row base
MOV BL, 01H       ; row pattern: PC0 high
SCAN:
MOV AL, BL
MOV DX, 8805H
OUT DX, AL        ; drive one row
MOV DX, 8801H
IN AL, DX         ; read the columns
CALL ENCODE       ; column number, or 8 if no key
CMP AL, 08H
JS DISP           ; a key was found
ADD BH, 08H       ; next row base
CMP BH, 18H
JNS INIT          ; all three rows done: start again
MOV AL, BL
RCL AL, 1         ; next row pattern
MOV BL, AL
JMP SCAN
DISP:
OR AL, BH         ; key code = column + row base
MOV AH, 00H
INT 0ACH          ; show AL in the DATA field
INT 0ABH          ; short delay
JMP INIT
ENCODE:
OR AL, AL
JNZ FOUND
MOV AL, 08H
RET
FOUND:
MOV CH, 00H
NEXT:
ROR AL, 1
JC DONE
INC CH
JMP NEXT
DONE:
MOV AL, CH
RET`,
      inputs: [],
      expect: {},
    },
  ],
};

/** Everything the lab pickers list. */
export const ALL_EXPERIMENTS: Experiment[] = [...EXPERIMENTS, INTERFACING];
