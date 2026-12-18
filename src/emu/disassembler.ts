/**
 * 8086 disassembler for the kit monitor's "U" (unassemble) command and the
 * Pro Mode listing. Output uses the same syntax our assembler reads in kit
 * mode (hex numbers without the H suffix), so U → A round-trips.
 */

export interface Disassembled {
  /** Offset of the instruction within its segment. */
  offset: number;
  length: number;
  bytes: number[];
  /** e.g. "MOV AX,[SI+02]" */
  text: string;
}

const R8 = ['AL', 'CL', 'DL', 'BL', 'AH', 'CH', 'DH', 'BH'];
const R16 = ['AX', 'CX', 'DX', 'BX', 'SP', 'BP', 'SI', 'DI'];
const SR = ['ES', 'CS', 'SS', 'DS'];
const EA = ['BX+SI', 'BX+DI', 'BP+SI', 'BP+DI', 'SI', 'DI', 'BP', 'BX'];
const ALU = ['ADD', 'OR', 'ADC', 'SBB', 'AND', 'SUB', 'XOR', 'CMP'];
const SHIFT = ['ROL', 'ROR', 'RCL', 'RCR', 'SHL', 'SHR', 'SHL', 'SAR'];
const JCC = ['JO', 'JNO', 'JB', 'JNB', 'JZ', 'JNZ', 'JBE', 'JA', 'JS', 'JNS', 'JPE', 'JPO', 'JL', 'JGE', 'JLE', 'JG'];
const SIMPLE: Record<number, string> = {
  0x27: 'DAA', 0x2f: 'DAS', 0x37: 'AAA', 0x3f: 'AAS', 0x90: 'NOP', 0x98: 'CBW', 0x99: 'CWD', 0x9b: 'WAIT',
  0x9c: 'PUSHF', 0x9d: 'POPF', 0x9e: 'SAHF', 0x9f: 'LAHF', 0xa4: 'MOVSB', 0xa5: 'MOVSW', 0xa6: 'CMPSB',
  0xa7: 'CMPSW', 0xaa: 'STOSB', 0xab: 'STOSW', 0xac: 'LODSB', 0xad: 'LODSW', 0xae: 'SCASB', 0xaf: 'SCASW',
  0xc3: 'RET', 0xcb: 'RETF', 0xcc: 'INT 3', 0xce: 'INTO', 0xcf: 'IRET', 0xd7: 'XLAT', 0xf4: 'HLT', 0xf5: 'CMC',
  0xf8: 'CLC', 0xf9: 'STC', 0xfa: 'CLI', 0xfb: 'STI', 0xfc: 'CLD', 0xfd: 'STD',
};

const h2 = (v: number) => (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
const h4 = (v: number) => (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');

/** Disassemble one instruction. `read(i)` returns the byte at offset+i within the segment. */
export function disassembleAt(read: (i: number) => number, offset: number): Disassembled {
  let i = 0;
  const next = () => read(i++) & 0xff;
  const next16 = () => {
    const lo = next();
    return lo | (next() << 8);
  };

  let seg = '';
  let rep = '';
  let lock = '';
  let op = next();
  // Prefixes (at most a handful; a run of them is still one instruction on the 8086).
  for (let n = 0; n < 6; n++) {
    if ((op & 0xe7) === 0x26) seg = SR[(op >> 3) & 3] + ':';
    else if (op === 0xf2) rep = 'REPNZ ';
    else if (op === 0xf3) rep = 'REP ';
    else if (op === 0xf0 || op === 0xf1) lock = 'LOCK ';
    else break;
    op = next();
  }
  const opEnd = i;

  let modrm = 0;
  const readModrm = () => (modrm = next());
  const mod = () => modrm >> 6;
  const reg = () => (modrm >> 3) & 7;
  const rm = () => modrm & 7;

  /** The r/m operand. `size` adds BYTE/WORD PTR for memory operands when the size is not implied. */
  const rmOp = (word: boolean, size = false): string => {
    if (mod() === 3) return word ? R16[rm()] : R8[rm()];
    let addr: string;
    if (mod() === 0 && rm() === 6) addr = h4(next16());
    else {
      addr = EA[rm()];
      if (mod() === 1) {
        const d = next();
        addr += d & 0x80 ? `-${h2(-((d << 24) >> 24))}` : `+${h2(d)}`;
      } else if (mod() === 2) addr += `+${h4(next16())}`;
    }
    const ptr = size ? (word ? 'WORD PTR ' : 'BYTE PTR ') : '';
    return `${ptr}${seg}[${addr}]`;
  };
  const rel8 = () => {
    const d = (next() << 24) >> 24;
    return h4(offset + i + d);
  };
  const rel16 = () => {
    const d = next16();
    return h4(offset + i + d);
  };

  let text: string;
  const w = op & 1;

  if (op < 0x40 && (op & 7) < 6) {
    // ALU r/m,reg  reg,r/m  AL,imm  AX,imm
    const name = ALU[op >> 3];
    switch (op & 7) {
      case 0:
      case 1:
        readModrm();
        text = `${name} ${rmOp(!!w)},${w ? R16[reg()] : R8[reg()]}`;
        break;
      case 2:
      case 3: {
        readModrm();
        const r = w ? R16[reg()] : R8[reg()];
        text = `${name} ${r},${rmOp(!!w)}`;
        break;
      }
      case 4:
        text = `${name} AL,${h2(next())}`;
        break;
      default:
        text = `${name} AX,${h4(next16())}`;
    }
  } else if (op < 0x20 && (op & 7) === 6) text = `PUSH ${SR[op >> 3]}`;
  else if (op < 0x20 && (op & 7) === 7 && op !== 0x0f) text = `POP ${SR[op >> 3]}`;
  else if (op in SIMPLE) text = SIMPLE[op];
  else if (op >= 0x40 && op < 0x60) text = `${['INC', 'DEC', 'PUSH', 'POP'][(op - 0x40) >> 3]} ${R16[op & 7]}`;
  else if (op >= 0x60 && op < 0x80) text = `${JCC[op & 15]} ${rel8()}`;
  else if (op >= 0x80 && op <= 0x83) {
    readModrm();
    const dst = rmOp(op !== 0x80 && op !== 0x82, true);
    const imm = op === 0x81 ? h4(next16()) : op === 0x83 ? h4((next() << 24) >> 24) : h2(next());
    text = `${ALU[reg()]} ${dst},${imm}`;
  } else if (op === 0x84 || op === 0x85 || op === 0x86 || op === 0x87) {
    readModrm();
    const r = w ? R16[reg()] : R8[reg()];
    // Our assembler puts the first register of XCHG r,r in the reg field.
    text = op >= 0x86 && mod() === 3 ? `XCHG ${r},${rmOp(!!w)}` : `${op < 0x86 ? 'TEST' : 'XCHG'} ${rmOp(!!w)},${r}`;
  } else if (op >= 0x88 && op <= 0x8b) {
    readModrm();
    const r = w ? R16[reg()] : R8[reg()];
    const m = rmOp(!!w);
    text = op & 2 ? `MOV ${r},${m}` : `MOV ${m},${r}`;
  } else if (op === 0x8e && ((read(i) >> 3) & 3) === 1) {
    // MOV CS,r/m works on a real 8086, but no assembler accepts it.
    text = 'DB 8E';
  } else if (op === 0x8c || op === 0x8e) {
    readModrm();
    const s = SR[reg() & 3];
    const m = rmOp(true);
    text = op === 0x8c ? `MOV ${m},${s}` : `MOV ${s},${m}`;
  } else if ((op === 0x8d || op === 0xc4 || op === 0xc5) && read(i) >> 6 === 3) {
    // LEA/LES/LDS with a register operand: undefined on the 8086.
    text = `DB ${h2(op)}`;
  } else if (op === 0x8d) {
    readModrm();
    text = `LEA ${R16[reg()]},${rmOp(true)}`;
  } else if (op === 0x8f) {
    readModrm();
    text = `POP ${rmOp(true, true)}`;
  } else if (op > 0x90 && op < 0x98) text = `XCHG AX,${R16[op & 7]}`;
  else if (op === 0x9a) {
    const o = next16();
    text = `CALL ${h4(next16())}:${h4(o)}`;
  } else if (op >= 0xa0 && op <= 0xa3) {
    const a = `${seg}[${h4(next16())}]`;
    const r = w ? 'AX' : 'AL';
    text = op < 0xa2 ? `MOV ${r},${a}` : `MOV ${a},${r}`;
  } else if (op === 0xa8) text = `TEST AL,${h2(next())}`;
  else if (op === 0xa9) text = `TEST AX,${h4(next16())}`;
  else if (op >= 0xb0 && op < 0xb8) text = `MOV ${R8[op & 7]},${h2(next())}`;
  else if (op >= 0xb8 && op < 0xc0) text = `MOV ${R16[op & 7]},${h4(next16())}`;
  else if (op === 0xc2 || op === 0xc0) text = `RET ${h4(next16())}`;
  else if (op === 0xc1) text = 'RET';
  else if (op === 0xc4 || op === 0xc5) {
    readModrm();
    text = `${op === 0xc4 ? 'LES' : 'LDS'} ${R16[reg()]},${rmOp(true)}`;
  } else if (op === 0xc6 || op === 0xc7) {
    readModrm();
    const dst = rmOp(!!w, true);
    text = `MOV ${dst},${w ? h4(next16()) : h2(next())}`;
  } else if (op === 0xca || op === 0xc8) text = `RETF ${h4(next16())}`;
  else if (op === 0xc9) text = 'RETF';
  else if (op === 0xcd) text = `INT ${h2(next())}`;
  else if (op >= 0xd0 && op <= 0xd3) {
    readModrm();
    const dst = rmOp(!!w, true);
    const name = reg() === 6 ? null : SHIFT[reg()];
    const count = op < 0xd2 ? '1' : 'CL';
    text = name ? `${name} ${dst},${count}` : `DB ${h2(op)},${h2(modrm)}`;
    if (!name) i = opEnd + 1;
  } else if (op === 0xd4 || op === 0xd5) {
    const b = next();
    const name = op === 0xd4 ? 'AAM' : 'AAD';
    text = b === 0x0a ? name : `${name} ${h2(b)}`;
  } else if (op >= 0xd8 && op <= 0xdf) {
    readModrm();
    text = `ESC ${h2(((op & 7) << 3) | reg())},${rmOp(true)}`;
  } else if (op >= 0xe0 && op <= 0xe3) text = `${['LOOPNZ', 'LOOPZ', 'LOOP', 'JCXZ'][op & 3]} ${rel8()}`;
  else if (op === 0xe4) text = `IN AL,${h2(next())}`;
  else if (op === 0xe5) text = `IN AX,${h2(next())}`;
  else if (op === 0xe6) text = `OUT ${h2(next())},AL`;
  else if (op === 0xe7) text = `OUT ${h2(next())},AX`;
  else if (op === 0xe8) text = `CALL ${rel16()}`;
  else if (op === 0xe9) text = `JMP ${rel16()}`;
  else if (op === 0xea) {
    const o = next16();
    text = `JMP ${h4(next16())}:${h4(o)}`;
  } else if (op === 0xeb) text = `JMP SHORT ${rel8()}`;
  else if (op === 0xec) text = 'IN AL,DX';
  else if (op === 0xed) text = 'IN AX,DX';
  else if (op === 0xee) text = 'OUT DX,AL';
  else if (op === 0xef) text = 'OUT DX,AX';
  else if (op === 0xf6 || op === 0xf7) {
    readModrm();
    const dst = rmOp(!!w, true);
    const r = reg();
    if (r < 2) text = `TEST ${dst},${w ? h4(next16()) : h2(next())}`;
    else text = `${['', '', 'NOT', 'NEG', 'MUL', 'IMUL', 'DIV', 'IDIV'][r]} ${dst}`;
  } else if (op === 0xfe || op === 0xff) {
    readModrm();
    const r = reg();
    if ((op === 0xfe && r > 1) || ((r === 3 || r === 5) && mod() === 3)) {
      text = `DB ${h2(op)}`;
      i = opEnd;
    } else if (r < 2) text = `${r ? 'DEC' : 'INC'} ${rmOp(!!w, true)}`;
    else if (r === 2) text = `CALL ${rmOp(true)}`;
    else if (r === 3) text = `CALL FAR ${rmOp(true)}`;
    else if (r === 4) text = `JMP ${rmOp(true)}`;
    else if (r === 5) text = `JMP FAR ${rmOp(true)}`;
    else text = `PUSH ${rmOp(true, true)}`;
  } else {
    // 0F (POP CS), D6 (SALC) and other bytes our assembler has no mnemonic for.
    text = `DB ${h2(op)}`;
  }

  // String instructions take REP; others keep a stray prefix visible.
  text = lock + rep + text;
  // A segment prefix on an instruction without a memory operand.
  if (seg && !text.includes('[')) text = `${seg.slice(0, 2)}: ${text}`;

  const bytes: number[] = [];
  for (let k = 0; k < i; k++) bytes.push(read(k) & 0xff);
  return { offset, length: i, bytes, text };
}

/** Disassemble `count` instructions starting at segment:offset in a flat 1 MB memory. */
export function disassemble(mem: Uint8Array, segment: number, offset: number, count: number): Disassembled[] {
  const out: Disassembled[] = [];
  let off = offset & 0xffff;
  for (let n = 0; n < count; n++) {
    const base = off;
    const d = disassembleAt((i) => mem[((segment << 4) + ((base + i) & 0xffff)) & 0xfffff], base);
    out.push(d);
    off = (off + d.length) & 0xffff;
  }
  return out;
}
