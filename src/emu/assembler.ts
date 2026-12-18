/**
 * Two-pass (multi-pass until stable) 8086 assembler.
 *
 * Accepts the syntax used in college lab manuals and MASM-style textbooks:
 * labels, hex/decimal/binary/octal literals (5000H, 0FFH, 1010B, 17Q, 25),
 * DB/DW/DD with DUP and strings, EQU, ORG, SEGMENT/ENDS/ASSUME, PROC/ENDP,
 * END, BYTE/WORD/DWORD PTR, segment overrides, and every 8086 addressing
 * mode. Register-to-register forms use the same encoding as the trainer-kit
 * listings (e.g. MOV AL,BL = 88 D8), so bytes match what students see on paper.
 */

export interface AsmError {
  line: number; // 1-based
  message: string;
}

export interface ListingLine {
  line: number;
  segment: number;
  offset: number;
  bytes: number[];
  source: string;
}

export interface Chunk {
  segment: number;
  offset: number;
  bytes: number[];
}

export interface AsmSymbol {
  name: string;
  kind: 'label' | 'byte' | 'word' | 'dword' | 'equ' | 'segment';
  segment: number;
  value: number;
}

export interface AsmResult {
  ok: boolean;
  errors: AsmError[];
  chunks: Chunk[];
  listing: ListingLine[];
  symbols: Map<string, AsmSymbol>;
  entry: { cs: number; ip: number };
  /** Total bytes of code and data produced. */
  size: number;
}

export interface AsmOptions {
  /** Segment the program is loaded at (CS for programs without SEGMENT directives). */
  loadSegment?: number;
  /** Starting offset for programs without SEGMENT/ORG. */
  origin?: number;
  /** 16 makes bare numbers hexadecimal, as on trainer-kit monitors. */
  defaultRadix?: 10 | 16;
}

// ------------------------------------------------------------------ registers

const REG8: Record<string, number> = { AL: 0, CL: 1, DL: 2, BL: 3, AH: 4, CH: 5, DH: 6, BH: 7 };
const REG16: Record<string, number> = { AX: 0, CX: 1, DX: 2, BX: 3, SP: 4, BP: 5, SI: 6, DI: 7 };
const SREG: Record<string, number> = { ES: 0, CS: 1, SS: 2, DS: 3 };

const ALU: Record<string, number> = { ADD: 0, OR: 1, ADC: 2, SBB: 3, AND: 4, SUB: 5, XOR: 6, CMP: 7 };
const SHIFT: Record<string, number> = { ROL: 0, ROR: 1, RCL: 2, RCR: 3, SHL: 4, SAL: 4, SHR: 5, SAR: 7 };
const GROUP3: Record<string, number> = { NOT: 2, NEG: 3, MUL: 4, IMUL: 5, DIV: 6, IDIV: 7 };
const JCC: Record<string, number> = {
  JO: 0x70, JNO: 0x71, JB: 0x72, JC: 0x72, JNAE: 0x72, JNB: 0x73, JNC: 0x73, JAE: 0x73,
  JE: 0x74, JZ: 0x74, JNE: 0x75, JNZ: 0x75, JBE: 0x76, JNA: 0x76, JA: 0x77, JNBE: 0x77,
  JS: 0x78, JNS: 0x79, JP: 0x7a, JPE: 0x7a, JNP: 0x7b, JPO: 0x7b, JL: 0x7c, JNGE: 0x7c,
  JGE: 0x7d, JNL: 0x7d, JLE: 0x7e, JNG: 0x7e, JG: 0x7f, JNLE: 0x7f,
  LOOPNE: 0xe0, LOOPNZ: 0xe0, LOOPE: 0xe1, LOOPZ: 0xe1, LOOP: 0xe2, JCXZ: 0xe3,
};
const SIMPLE: Record<string, number[]> = {
  AAA: [0x37], AAS: [0x3f], DAA: [0x27], DAS: [0x2f], CBW: [0x98], CWD: [0x99],
  CLC: [0xf8], STC: [0xf9], CMC: [0xf5], CLD: [0xfc], STD: [0xfd], CLI: [0xfa], STI: [0xfb],
  HLT: [0xf4], NOP: [0x90], LAHF: [0x9f], SAHF: [0x9e], PUSHF: [0x9c], POPF: [0x9d],
  IRET: [0xcf], INTO: [0xce], WAIT: [0x9b], XLATB: [0xd7],
  MOVSB: [0xa4], MOVSW: [0xa5], CMPSB: [0xa6], CMPSW: [0xa7], STOSB: [0xaa], STOSW: [0xab],
  LODSB: [0xac], LODSW: [0xad], SCASB: [0xae], SCASW: [0xaf],
};
const PREFIX: Record<string, number> = { REP: 0xf3, REPE: 0xf3, REPZ: 0xf3, REPNE: 0xf2, REPNZ: 0xf2, LOCK: 0xf0 };
const STRING_OPS: Record<string, number> = { MOVS: 0xa4, CMPS: 0xa6, STOS: 0xaa, LODS: 0xac, SCAS: 0xae };

const DIRECTIVES = new Set(['DB', 'DW', 'DD', 'EQU', '=', 'ORG', 'SEGMENT', 'ENDS', 'ASSUME', 'PROC', 'ENDP', 'END', 'EVEN', 'LABEL', '.MODEL', '.CODE', '.DATA', '.STACK', 'TITLE', 'PAGE', 'NAME', '.8086']);

const ALL_MNEMONICS = new Set<string>([
  ...Object.keys(ALU), ...Object.keys(SHIFT), ...Object.keys(GROUP3), ...Object.keys(JCC),
  ...Object.keys(SIMPLE), ...Object.keys(PREFIX), ...Object.keys(STRING_OPS),
  'MOV', 'XCHG', 'INC', 'DEC', 'TEST', 'PUSH', 'POP', 'LEA', 'LDS', 'LES', 'IN', 'OUT', 'INT',
  'JMP', 'CALL', 'RET', 'RETN', 'RETF', 'AAM', 'AAD', 'XLAT', 'ESC',
]);

/** Every mnemonic, register and directive name, for editor completion. */
export const MNEMONICS: readonly string[] = [...ALL_MNEMONICS].sort();
export const REGISTERS: readonly string[] = [...Object.keys(REG16), ...Object.keys(REG8), ...Object.keys(SREG)];
export const DIRECTIVE_NAMES: readonly string[] = [...DIRECTIVES].filter((d) => d !== '=');

export function isMnemonic(word: string): boolean {
  return ALL_MNEMONICS.has(word.toUpperCase());
}

export function isRegisterName(word: string): boolean {
  const w = word.toUpperCase();
  return w in REG8 || w in REG16 || w in SREG;
}

// ---------------------------------------------------------------- operands

type Size = 0 | 1 | 2 | 4; // 0 = unknown

interface RegOp { kind: 'reg'; size: 1 | 2; code: number; name: string }
interface SregOp { kind: 'sreg'; code: number; name: string }
interface ImmOp { kind: 'imm'; expr: string; size: Size; far?: boolean; short?: boolean; near?: boolean }
interface MemOp {
  kind: 'mem';
  base: number | null; // REG16 code of BX/BP
  index: number | null; // REG16 code of SI/DI
  disp: string; // expression, '' if none
  seg: number | null; // explicit segment override
  size: Size;
  far: boolean;
}
type Operand = RegOp | SregOp | ImmOp | MemOp;

class AsmFail extends Error {}

function fail(msg: string): never {
  throw new AsmFail(msg);
}

/** Split on commas that are not inside quotes, brackets or parentheses. */
function splitOperands(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const ch of s) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
    if (ch === '[' || ch === '(') depth++;
    if (ch === ']' || ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}

function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === ';') return line.slice(0, i);
  }
  return line;
}

// ------------------------------------------------------------- expressions

interface ExprContext {
  lookup(name: string): { value: number; known: boolean; kind?: AsmSymbol['kind']; segment?: number } | null;
  here: number;
  radix: 10 | 16;
}

interface ExprResult {
  value: number;
  known: boolean;
}

export function parseNumber(tok: string, radix: 10 | 16): number | null {
  const t = tok.toUpperCase();
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^0X([0-9A-F]+)$/))) return parseInt(m[1], 16);
  if ((m = t.match(/^([0-9][0-9A-F]*)H$/))) return parseInt(m[1], 16);
  if (radix === 16) {
    if ((m = t.match(/^([0-9A-F]+)$/)) && /^[0-9]/.test(t)) return parseInt(m[1], 16);
    if ((m = t.match(/^([0-9]+)T$/))) return parseInt(m[1], 10);
    return null;
  }
  if ((m = t.match(/^([01]+)B$/))) return parseInt(m[1], 2);
  if ((m = t.match(/^([0-7]+)[OQ]$/))) return parseInt(m[1], 8);
  if ((m = t.match(/^([0-9]+)D?$/))) return parseInt(m[1], 10);
  return null;
}

function tokenizeExpr(s: string): string[] {
  const toks: string[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if ("+-*/()".includes(ch)) { toks.push(ch); i++; continue; }
    if (ch === "'" || ch === '"') {
      const end = s.indexOf(ch, i + 1);
      if (end < 0) fail('Missing closing quote');
      toks.push(s.slice(i, end + 1));
      i = end + 1;
      continue;
    }
    let j = i;
    while (j < s.length && /[A-Za-z0-9_$@?.]/.test(s[j])) j++;
    if (j === i) fail(`Unexpected character '${ch}'`);
    toks.push(s.slice(i, j));
    i = j;
  }
  return toks;
}

function evalExpr(expr: string, ctx: ExprContext): ExprResult {
  const toks = tokenizeExpr(expr);
  let pos = 0;
  let known = true;
  const peek = () => toks[pos];
  const next = () => toks[pos++];

  function primary(): number {
    const t = next();
    if (t === undefined) fail('Expression is incomplete');
    if (t === '(') { const v = sum(); if (next() !== ')') fail('Missing )'); return v; }
    if (t === '-') return -primary();
    if (t === '+') return primary();
    if (t[0] === "'" || t[0] === '"') {
      const body = t.slice(1, -1);
      if (body.length === 0 || body.length > 2) fail('Character constant must be 1 or 2 characters');
      return body.length === 1 ? body.charCodeAt(0) : (body.charCodeAt(0) << 8) | body.charCodeAt(1);
    }
    const up = t.toUpperCase();
    if (up === '$') return ctx.here;
    if (up === 'OFFSET') return primary();
    if (up === 'SEG') {
      const name = next();
      const s = ctx.lookup(name);
      if (!s) fail(`Undefined symbol '${name}'`);
      if (!s.known) known = false;
      return s.segment ?? 0;
    }
    const n = parseNumber(t, ctx.radix);
    if (n !== null) return n;
    if (ctx.radix === 16 && /^[A-F][0-9A-F]*$/.test(up) && !ctx.lookup(t)) return parseInt(up, 16);
    if (up in REG8 || up in REG16 || up in SREG) fail(`Register ${up} cannot be used here`);
    const s = ctx.lookup(t);
    if (!s) { known = false; return 0; }
    if (!s.known) known = false;
    return s.value;
  }
  function product(): number {
    let v = primary();
    while (peek() === '*' || peek() === '/') {
      const op = next();
      const r = primary();
      if (op === '*') v *= r;
      else { if (r === 0) { if (known) fail('Division by zero'); v = 0; } else v = Math.trunc(v / r); }
    }
    return v;
  }
  function sum(): number {
    let v = product();
    while (peek() === '+' || peek() === '-') {
      const op = next();
      const r = product();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const v = sum();
  if (pos < toks.length) fail(`Unexpected '${toks[pos]}' in expression`);
  return { value: v, known };
}

// --------------------------------------------------------------- line model

interface Line {
  no: number;
  source: string;
  label: string | null; // "NAME:" label
  name: string | null; // "NAME DB/EQU/SEGMENT/PROC/LABEL"
  op: string; // upper-case mnemonic/directive, '' if none
  prefixes: number[];
  args: string[];
  rawArgs: string;
}

interface LineState {
  longJump: boolean;
  wideDisp: boolean[];
  wideImm: boolean;
}

function parseLine(src: string, no: number): Line {
  let text = stripComment(src).trim();
  const line: Line = { no, source: src, label: null, name: null, op: '', prefixes: [], args: [], rawArgs: '' };
  if (!text) return line;
  // "LABEL:" (but not "ES:[DI]" style operands - labels come first on the line).
  const lm = text.match(/^([A-Za-z_?@$.][A-Za-z0-9_?@$.]*)\s*:(?!\[)\s*(.*)$/);
  if (lm && !isRegisterName(lm[1])) {
    line.label = lm[1];
    text = lm[2].trim();
  }
  if (!text) return line;
  let words = text.match(/^(\S+)(?:\s+(.*))?$/);
  if (!words) return line;
  let first = words[1];
  let rest = (words[2] ?? '').trim();
  // "NAME DB ..." / "NAME EQU ..." / "NAME SEGMENT" / "NAME PROC"
  const second = rest.match(/^(\S+)(?:\s+(.*))?$/);
  if (second && !isMnemonic(first) && !DIRECTIVES.has(first.toUpperCase())) {
    const d = second[1].toUpperCase();
    if (DIRECTIVES.has(d) || d === '=') {
      line.name = first;
      first = second[1];
      rest = (second[2] ?? '').trim();
    }
  } else if (first.includes('=') && !isMnemonic(first)) {
    const [n, v] = first.split('=');
    line.name = n; first = '='; rest = (v + ' ' + rest).trim();
  }
  let op = first.toUpperCase();
  // Prefixes such as "REP MOVSB" or "LOCK XCHG".
  while (op in PREFIX && rest) {
    line.prefixes.push(PREFIX[op]);
    words = rest.match(/^(\S+)(?:\s+(.*))?$/);
    if (!words) break;
    op = words[1].toUpperCase();
    rest = (words[2] ?? '').trim();
  }
  line.op = op;
  line.rawArgs = rest;
  line.args = rest ? splitOperands(rest) : [];
  return line;
}

// --------------------------------------------------------------- assembler

interface SegmentInfo {
  name: string;
  paragraph: number; // relative paragraph from load segment
  size: number; // bytes, including ORG gap
}

export function assemble(source: string, options: AsmOptions = {}): AsmResult {
  const loadSegment = options.loadSegment ?? 0x1000;
  const origin = options.origin ?? 0x0100;
  const radix = options.defaultRadix ?? 10;
  const lines = source.split(/\r?\n/).map((s, i) => parseLine(s, i + 1));
  const states: LineState[] = lines.map(() => ({ longJump: false, wideDisp: [false, false], wideImm: false }));

  const usesSegments = lines.some((l) => l.op === 'SEGMENT' || l.op === '.CODE' || l.op === '.DATA');

  // Symbol kinds are fixed up front so forward references parse correctly.
  const kinds = new Map<string, AsmSymbol['kind']>();
  for (const l of lines) {
    if (l.label) kinds.set(l.label.toUpperCase(), 'label');
    if (l.name) {
      const n = l.name.toUpperCase();
      if (l.op === 'DB') kinds.set(n, 'byte');
      else if (l.op === 'DW') kinds.set(n, 'word');
      else if (l.op === 'DD') kinds.set(n, 'dword');
      else if (l.op === 'EQU' || l.op === '=') kinds.set(n, 'equ');
      else if (l.op === 'SEGMENT') kinds.set(n, 'segment');
      else if (l.op === 'PROC') kinds.set(n, 'label');
      else if (l.op === 'LABEL') {
        const t = l.args[0]?.toUpperCase();
        kinds.set(n, t === 'BYTE' ? 'byte' : t === 'WORD' ? 'word' : t === 'DWORD' ? 'dword' : 'label');
      }
    }
  }
  if (lines.some((l) => l.op === '.DATA')) kinds.set('@DATA', 'segment');

  let symbols = new Map<string, AsmSymbol>();
  let prevSymbols: Map<string, AsmSymbol> | null = null;
  let result: AsmResult | null = null;

  for (let pass = 0; pass < 30; pass++) {
    const candidate: boolean = pass > 0 && prevSymbols !== null && sameSymbols(prevSymbols, symbols);
    const before = JSON.stringify(states);
    const out = runPass(candidate);
    const settled = JSON.stringify(states) === before;
    result = out;
    if ((candidate && settled) || out.errors.some((e) => e.message.startsWith('!'))) break;
    prevSymbols = candidate && !settled ? null : symbols;
    symbols = out.symbols;
  }
  if (result) result.errors = result.errors.map((e) => ({ ...e, message: e.message.replace(/^!/, '') }));
  return result!;

  function runPass(final: boolean): AsmResult {
    const errors: AsmError[] = [];
    const listing: ListingLine[] = [];
    const chunks: Chunk[] = [];
    const newSymbols = new Map<string, AsmSymbol>();
    const segments: SegmentInfo[] = [];
    let segIndex = -1;
    const segStack: number[] = [];
    let offset = usesSegments ? 0 : origin;
    let curSeg = loadSegment;
    let entry: { cs: number; ip: number } | null = null;
    let entryName: string | null = null;
    let assumeCs: string | null = null;
    let total = 0;
    let firstCodeSeg = -1;
    let ended = false;

    function define(name: string, kind: AsmSymbol['kind'], value: number, seg: number, lineNo: number) {
      const key = name.toUpperCase();
      if (newSymbols.has(key) && kind !== 'segment') {
        errors.push({ line: lineNo, message: `!Symbol '${name}' is defined more than once` });
        return;
      }
      if (isRegisterName(key) || isMnemonic(key)) {
        errors.push({ line: lineNo, message: `!'${name}' is a reserved word and cannot be a label` });
        return;
      }
      newSymbols.set(key, { name, kind, segment: seg, value });
    }

    const ctx = (): ExprContext => ({
      here: offset,
      radix,
      lookup(name: string) {
        const key = name.toUpperCase();
        const s = newSymbols.get(key) ?? symbols.get(key);
        if (!s) return null;
        return { value: s.value, known: true, kind: s.kind, segment: s.segment };
      },
    });

    function openSegment(name: string) {
      // Re-opening a segment continues it only if it is the current one; keep it simple.
      const paragraphsUsed = segments.reduce((a, s) => a + Math.ceil(s.size / 16), 0);
      const info: SegmentInfo = { name, paragraph: paragraphsUsed, size: 0 };
      segments.push(info);
      segIndex = segments.length - 1;
      curSeg = loadSegment + paragraphsUsed;
      define(name, 'segment', curSeg, curSeg, 0);
      offset = 0;
    }

    function closeSegment() {
      if (segIndex >= 0) segments[segIndex].size = Math.max(segments[segIndex].size, offset);
    }

    function emit(line: Line, bytes: number[]) {
      if (bytes.length === 0) return;
      const last = chunks[chunks.length - 1];
      if (last && last.segment === curSeg && last.offset + last.bytes.length === offset) last.bytes.push(...bytes);
      else chunks.push({ segment: curSeg, offset, bytes: [...bytes] });
      listing.push({ line: line.no, segment: curSeg, offset, bytes, source: line.source });
      offset = (offset + bytes.length) & 0xffff;
      total += bytes.length;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (ended) break;
      try {
        if (line.label) define(line.label, 'label', offset, curSeg, line.no);
        const op = line.op;
        if (!op) {
          if (line.label) listing.push({ line: line.no, segment: curSeg, offset, bytes: [], source: line.source });
          continue;
        }
        switch (op) {
          case 'SEGMENT':
            if (!line.name) fail('SEGMENT needs a name, e.g. DATA SEGMENT');
            closeSegment();
            segStack.push(segIndex);
            openSegment(line.name);
            continue;
          case '.CODE':
          case '.DATA':
          case '.STACK':
            closeSegment();
            openSegment(op === '.DATA' ? '@DATA' : op === '.CODE' ? '_TEXT' : '_STACK');
            if (op === '.STACK') { offset = evalNumber(line.args[0] ?? '400H', ctx(), true); }
            continue;
          case 'ENDS':
            closeSegment();
            segStack.pop();
            continue;
          case 'ASSUME':
            for (const a of line.args) {
              const m = a.match(/^\s*CS\s*:\s*(\S+)\s*$/i);
              if (m) assumeCs = m[1].toUpperCase();
            }
            continue;
          case 'PROC':
            if (line.name) define(line.name, 'label', offset, curSeg, line.no);
            continue;
          case 'ENDP': case '.MODEL': case 'TITLE': case 'PAGE': case 'NAME': case '.8086':
            continue;
          case 'END':
            if (line.args[0]) entryName = line.args[0].toUpperCase();
            ended = true;
            continue;
          case 'EQU':
          case '=': {
            if (!line.name) fail(`${op} needs a name, e.g. COUNT EQU 10`);
            const v = evalExpr(line.rawArgs, ctx());
            define(line.name, 'equ', v.value, curSeg, line.no);
            continue;
          }
          case 'ORG':
            offset = evalNumber(line.rawArgs, ctx(), true) & 0xffff;
            continue;
          case 'EVEN':
            if (offset & 1) emit(line, [0x90]);
            continue;
          case 'LABEL': {
            if (!line.name) fail('LABEL needs a name');
            const t = line.args[0]?.toUpperCase();
            define(line.name, t === 'BYTE' ? 'byte' : t === 'WORD' ? 'word' : t === 'DWORD' ? 'dword' : 'label', offset, curSeg, line.no);
            continue;
          }
          case 'DB':
          case 'DW':
          case 'DD': {
            const unit = op === 'DB' ? 1 : op === 'DW' ? 2 : 4;
            if (line.name) define(line.name, unit === 1 ? 'byte' : unit === 2 ? 'word' : 'dword', offset, curSeg, line.no);
            const bytes: number[] = [];
            for (const item of line.args) dataItem(item, unit, bytes, ctx(), final);
            emit(line, bytes);
            continue;
          }
        }
        if (line.name && !line.label) {
          // "NAME MOV ..." is not valid; treat NAME as a label for friendliness.
          define(line.name, 'label', offset, curSeg, line.no);
        }
        if (firstCodeSeg < 0) firstCodeSeg = curSeg;
        const bytes = encodeInstruction(line, states[i], ctx(), final, kinds, curSeg);
        emit(line, [...line.prefixes, ...bytes]);
      } catch (e) {
        if (e instanceof AsmFail) {
          if (final || !/^Undefined symbol/.test(e.message)) errors.push({ line: line.no, message: (final ? '' : '') + e.message });
          // Keep the layout stable: an erroring line contributes nothing.
        } else throw e;
      }
    }
    closeSegment();

    // Entry point.
    if (entryName) {
      const s = newSymbols.get(entryName);
      if (s) entry = { cs: s.segment, ip: s.value };
      else errors.push({ line: lines.length, message: `END names '${entryName}', which is not defined` });
    }
    if (!entry && assumeCs) {
      const s = newSymbols.get(assumeCs);
      if (s && s.kind === 'segment') entry = { cs: s.value, ip: 0 };
    }
    if (!entry) entry = usesSegments ? { cs: firstCodeSeg >= 0 ? firstCodeSeg : loadSegment, ip: 0 } : { cs: loadSegment, ip: origin };

    // Undefined symbols only matter once layout has settled.
    const finalErrors = final ? errors : errors.filter((e) => e.message.startsWith('!'));
    return {
      ok: finalErrors.length === 0,
      errors: finalErrors,
      chunks,
      listing,
      symbols: newSymbols,
      entry,
      size: total,
    };
  }
}

function sameSymbols(a: Map<string, AsmSymbol>, b: Map<string, AsmSymbol>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const w = b.get(k);
    if (!w || w.value !== v.value || w.segment !== v.segment) return false;
  }
  return true;
}

function evalNumber(expr: string, ctx: ExprContext, mustKnow: boolean): number {
  const r = evalExpr(expr, ctx);
  if (!r.known && mustKnow) fail(`Undefined symbol in '${expr}'`);
  return r.value;
}

function dataItem(item: string, unit: number, out: number[], ctx: ExprContext, final: boolean): void {
  const t = item.trim();
  if (!t) fail('Empty value in data list');
  const dup = t.match(/^(.+?)\s+DUP\s*\((.*)\)$/i);
  if (dup) {
    const count = evalNumber(dup[1], ctx, true);
    if (count < 0 || count > 0x10000) fail('DUP count out of range');
    const inner: number[] = [];
    for (const part of splitOperands(dup[2])) dataItem(part, unit, inner, ctx, final);
    for (let i = 0; i < count; i++) out.push(...inner);
    return;
  }
  if (t === '?') { for (let i = 0; i < unit; i++) out.push(0); return; }
  if (unit === 1 && (t[0] === "'" || t[0] === '"') && t[t.length - 1] === t[0] && t.length > 3) {
    for (const ch of t.slice(1, -1)) out.push(ch.charCodeAt(0) & 0xff);
    return;
  }
  const r = evalExpr(t, ctx);
  if (!r.known && final) fail(`Undefined symbol in '${t}'`);
  const v = r.value;
  const max = unit === 1 ? 0xff : unit === 2 ? 0xffff : 0xffffffff;
  const min = unit === 1 ? -0x80 : unit === 2 ? -0x8000 : -0x80000000;
  if (r.known && (v > max || v < min)) fail(`Value ${t} does not fit in ${unit === 1 ? 'a byte' : unit === 2 ? 'a word' : 'a double word'}`);
  for (let i = 0; i < unit; i++) out.push(Math.floor(v / 2 ** (8 * i)) & 0xff);
}

// ------------------------------------------------------------- operand parse

function parseOperand(text: string, kinds: Map<string, AsmSymbol['kind']>): Operand {
  let t = text.trim();
  if (!t) fail('Missing operand');
  const up = t.toUpperCase();
  if (up in REG8) return { kind: 'reg', size: 1, code: REG8[up], name: up };
  if (up in REG16) return { kind: 'reg', size: 2, code: REG16[up], name: up };
  if (up in SREG) return { kind: 'sreg', code: SREG[up], name: up };

  let size: Size = 0;
  let far = false;
  let short = false;
  let near = false;
  let m: RegExpMatchArray | null;
  for (;;) {
    if ((m = t.match(/^(BYTE|WORD|DWORD|FAR|NEAR)\s+PTR\s+(.*)$/i))) {
      const k = m[1].toUpperCase();
      if (k === 'BYTE') size = 1;
      else if (k === 'WORD') size = 2;
      else if (k === 'DWORD') size = 4;
      else if (k === 'FAR') far = true;
      else near = true;
      t = m[2].trim();
      continue;
    }
    if ((m = t.match(/^SHORT\s+(.*)$/i))) { short = true; t = m[1].trim(); continue; }
    if ((m = t.match(/^(FAR|NEAR)\s+(.*)$/i))) { if (m[1].toUpperCase() === 'FAR') far = true; else near = true; t = m[2].trim(); continue; }
    break;
  }

  // A far address literal such as 1000:0200 (JMP/CALL only).
  if (/^[^[\]:]+:[^[\]:]+$/.test(t) && !/^(ES|CS|SS|DS)\s*:/i.test(t)) return { kind: 'imm', expr: t, size, far, short, near };

  let seg: number | null = null;
  if ((m = t.match(/^(ES|CS|SS|DS)\s*:\s*(.*)$/i))) {
    seg = SREG[m[1].toUpperCase()];
    t = m[2].trim();
  }

  // Break the remaining text into additive terms, pulling registers out of brackets.
  const hasBracket = t.includes('[');
  const flat = t.replace(/\]\s*\[/g, '+').replace(/[[\]]/g, (c) => (c === '[' ? '+' : '')).replace(/^\+/, '');
  let base: number | null = null;
  let index: number | null = null;
  const dispParts: string[] = [];
  let usesVariable: AsmSymbol['kind'] | null = null;
  // Split at top-level + and - keeping the sign with the term.
  const terms: string[] = [];
  let depth = 0;
  let cur = '';
  let quote = '';
  for (const ch of flat) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if ((ch === '+' || ch === '-') && depth === 0 && cur.trim() && !/[*/]\s*$/.test(cur)) { terms.push(cur.trim()); cur = ch; continue; }
    cur += ch;
  }
  if (cur.trim()) terms.push(cur.trim());
  for (const term of terms) {
    const sign = term[0] === '-' ? '-' : '+';
    const body = term.replace(/^[+-]\s*/, '').trim();
    const b = body.toUpperCase();
    if (b === 'BX' || b === 'BP') {
      if (sign === '-') fail(`Cannot subtract register ${b}`);
      if (base !== null) fail('Only one base register (BX or BP) is allowed');
      base = REG16[b];
      continue;
    }
    if (b === 'SI' || b === 'DI') {
      if (sign === '-') fail(`Cannot subtract register ${b}`);
      if (index !== null) fail('Only one index register (SI or DI) is allowed');
      index = REG16[b];
      continue;
    }
    if (b in REG8 || b in REG16 || b in SREG) fail(`${b} cannot be used for addressing; use BX, BP, SI or DI`);
    const k = kinds.get(b);
    if (k === 'byte' || k === 'word' || k === 'dword') usesVariable = k;
    dispParts.push(`${sign}(${body})`);
  }
  const disp = dispParts.join('').replace(/^\+/, '');

  if (hasBracket || base !== null || index !== null || usesVariable || seg !== null) {
    if (!size && usesVariable) size = usesVariable === 'byte' ? 1 : usesVariable === 'word' ? 2 : 4;
    return { kind: 'mem', base, index, disp, seg, size, far: far || size === 4 };
  }
  return { kind: 'imm', expr: disp || t, size, far, short, near };
}

// ------------------------------------------------------------- encoding

function encodeInstruction(
  line: Line,
  st: LineState,
  ctx: ExprContext,
  final: boolean,
  kinds: Map<string, AsmSymbol['kind']>,
  curSeg: number,
): number[] {
  const op = line.op;
  const ops = line.args.map((a) => parseOperand(a, kinds));
  const n = ops.length;

  const value = (expr: string): ExprResult => {
    const r = evalExpr(expr, ctx);
    if (!r.known && final) {
      const sym = tokenizeExpr(expr).find((t) => /^[A-Za-z_?@.]/.test(t) && !parseNumber(t, ctx.radix) && t.toUpperCase() !== 'OFFSET' && t.toUpperCase() !== 'SEG');
      fail(`Undefined symbol '${sym ?? expr}'`);
    }
    return r;
  };

  const expect = (count: number) => {
    if (n !== count) fail(`${op} takes ${count === 0 ? 'no operands' : count === 1 ? 'one operand' : `${count} operands`}`);
  };

  /** ModR/M (+ displacement) for a memory or register r/m operand. */
  const modrm = (rm: RegOp | MemOp, reg: number, slot = 0): number[] => {
    if (rm.kind === 'reg') return [0xc0 | (reg << 3) | rm.code];
    const d = rm.disp ? value(rm.disp) : { value: 0, known: true };
    const dv = d.value;
    let rmCode: number;
    const { base, index } = rm;
    if (base === null && index === null) {
      const v = dv & 0xffff;
      return [(reg << 3) | 6, v & 0xff, v >> 8];
    }
    if (base === 3 && index === 6) rmCode = 0;
    else if (base === 3 && index === 7) rmCode = 1;
    else if (base === 5 && index === 6) rmCode = 2;
    else if (base === 5 && index === 7) rmCode = 3;
    else if (base === null && index === 6) rmCode = 4;
    else if (base === null && index === 7) rmCode = 5;
    else if (base === 5 && index === null) rmCode = 6;
    else rmCode = 7; // BX
    const needDisp = rm.disp !== '';
    if (!needDisp && rmCode !== 6) return [(reg << 3) | rmCode];
    if (d.known && dv === 0 && rmCode !== 6 && !st.wideDisp[slot]) return [(reg << 3) | rmCode];
    const fits8 = dv >= -128 && dv <= 127;
    if (!d.known || !fits8 || st.wideDisp[slot]) {
      if (d.known && !fits8) st.wideDisp[slot] = true;
      if (!d.known && !final) { /* guess 8-bit until known */ }
      if (!d.known && !st.wideDisp[slot]) return [0x40 | (reg << 3) | rmCode, 0];
      const v = dv & 0xffff;
      return [0x80 | (reg << 3) | rmCode, v & 0xff, v >> 8];
    }
    return [0x40 | (reg << 3) | rmCode, dv & 0xff];
  };

  const segPrefix = (o: Operand): number[] => {
    if (o.kind !== 'mem' || o.seg === null) return [];
    return [0x26 | (o.seg << 3)];
  };

  const imm = (o: ImmOp, size: 1 | 2): number[] => {
    const r = value(o.expr);
    const v = r.value;
    if (r.known) {
      if (size === 1 && (v > 0xff || v < -0x80)) fail(`Value ${o.expr} does not fit in a byte`);
      if (size === 2 && (v > 0xffff || v < -0x8000)) fail(`Value ${o.expr} does not fit in a word`);
    }
    return size === 1 ? [v & 0xff] : [v & 0xff, (v >> 8) & 0xff];
  };

  const memSize = (m: MemOp, what: string): 1 | 2 => {
    if (m.size === 1 || m.size === 2) return m.size;
    if (m.size === 4) fail(`${what} cannot use a DWORD operand`);
    fail(`Operand size is unclear: write BYTE PTR or WORD PTR (for example ${op} BYTE PTR [SI])`);
  };

  const relTarget = (o: Operand): number => {
    if (o.kind !== 'imm') fail(`${op} needs a label or address`);
    return value(o.expr).value & 0xffff;
  };

  // --------------------------------------------------------------- simple
  if (op in SIMPLE) { expect(0); return [...SIMPLE[op]]; }

  if (op in STRING_OPS) {
    // MOVS/CMPS/... with explicit operands: size from the operands, override from the source.
    if (n === 0) fail(`${op} needs operands or use ${op}B / ${op}W`);
    let size: Size = 0;
    let prefix: number[] = [];
    for (const o of ops) {
      if (o.kind === 'mem') { if (o.size) size = o.size; if (o.seg !== null && o.seg !== 0) prefix = segPrefix(o); }
      if (o.kind === 'reg') size = o.size;
    }
    if (size !== 1 && size !== 2) fail(`Operand size is unclear: use ${op}B or ${op}W`);
    return [...prefix, STRING_OPS[op] | (size === 2 ? 1 : 0)];
  }

  switch (op) {
    case 'XLAT': return [0xd7];
    case 'AAM':
    case 'AAD': {
      const base = n ? value((ops[0] as ImmOp).expr).value : 10;
      return [op === 'AAM' ? 0xd4 : 0xd5, base & 0xff];
    }
    case 'RET': case 'RETN': case 'RETF': {
      const far = op === 'RETF';
      if (n === 0) return [far ? 0xcb : 0xc3];
      const o = ops[0];
      if (o.kind !== 'imm') fail('RET takes an optional number of bytes to pop');
      return [far ? 0xca : 0xc2, ...imm(o, 2)];
    }
    case 'INT': {
      expect(1);
      const o = ops[0];
      if (o.kind !== 'imm') fail('INT needs an interrupt number, e.g. INT 03H');
      const v = value(o.expr).value;
      if (v < 0 || v > 255) fail('Interrupt number must be 0–255');
      return v === 3 ? [0xcc] : [0xcd, v];
    }
    case 'ESC': {
      expect(2);
      const code = value((ops[0] as ImmOp).expr).value & 0x3f;
      const m = ops[1];
      if (m.kind !== 'mem' && m.kind !== 'reg') fail('ESC needs a memory operand');
      return [...segPrefix(m), 0xd8 | (code >> 3), ...modrm(m as MemOp | RegOp, code & 7)];
    }
  }

  // ------------------------------------------------------------------ jumps
  if (op in JCC) {
    expect(1);
    const target = relTarget(ops[0]);
    const here = (ctx.here + 2) & 0xffff;
    const rel = signed16(target - here);
    if (final && (rel < -128 || rel > 127)) {
      fail(`Jump target is ${Math.abs(rel)} bytes away; ${op} can only reach 127 forward or 128 back. Invert the condition and use JMP.`);
    }
    return [JCC[op], rel & 0xff];
  }

  if (op === 'JMP' || op === 'CALL') {
    expect(1);
    const o = ops[0];
    const isCall = op === 'CALL';
    if (o.kind === 'reg') {
      if (o.size !== 2) fail(`${op} through a register needs a 16-bit register`);
      return [0xff, ...modrm(o, isCall ? 2 : 4)];
    }
    if (o.kind === 'mem') {
      const far = o.far || o.size === 4;
      return [...segPrefix(o), 0xff, ...modrm(o, isCall ? (far ? 3 : 2) : far ? 5 : 4)];
    }
    if (o.kind === 'sreg') fail(`Cannot ${op} to a segment register`);
    // seg:off literal
    const segOff = o.expr.match(/^(.+?)\s*:\s*(.+)$/);
    if (segOff || o.far) {
      let segV: number;
      let offV: number;
      if (segOff) { segV = value(segOff[1]).value; offV = value(segOff[2]).value; }
      else {
        offV = value(o.expr).value;
        const sym = ctx.lookup(o.expr.trim());
        segV = sym?.segment ?? curSeg;
      }
      return [isCall ? 0x9a : 0xea, offV & 0xff, (offV >> 8) & 0xff, segV & 0xff, (segV >> 8) & 0xff];
    }
    const target = relTarget(o);
    if (isCall) {
      const rel = (target - ((ctx.here + 3) & 0xffff)) & 0xffff;
      return [0xe8, rel & 0xff, rel >> 8];
    }
    const r = evalExpr(o.expr, ctx);
    const shortRel = signed16(target - ((ctx.here + 2) & 0xffff));
    const canShort = r.known && shortRel >= -128 && shortRel <= 127;
    if (o.short) {
      if (final && !canShort) fail('JMP SHORT target is out of range (more than 127 bytes away)');
      return [0xeb, shortRel & 0xff];
    }
    if (!o.near && !st.longJump) {
      if (!r.known) return [0xeb, 0];
      if (canShort) return [0xeb, shortRel & 0xff];
      st.longJump = true;
    }
    const rel = (target - ((ctx.here + 3) & 0xffff)) & 0xffff;
    return [0xe9, rel & 0xff, rel >> 8];
  }

  // ------------------------------------------------------------------- MOV
  if (op === 'MOV') {
    expect(2);
    const [d, s] = ops;
    if (d.kind === 'imm') fail('The destination of MOV cannot be a number');
    if (d.kind === 'mem' && s.kind === 'mem') fail('MOV cannot copy memory to memory; go through a register');
    if (d.kind === 'sreg') {
      if (d.code === 1) fail('MOV cannot load CS; use a far JMP instead');
      if (s.kind === 'imm') fail(`Cannot MOV a number into ${d.name}; load it into AX first, then MOV ${d.name}, AX`);
      if (s.kind === 'sreg') fail('Cannot MOV between segment registers; go through AX');
      if (s.kind === 'reg' && s.size !== 2) fail(`${d.name} needs a 16-bit source`);
      return [...segPrefix(s), 0x8e, ...modrm(s as RegOp | MemOp, d.code)];
    }
    if (s.kind === 'sreg') {
      if (d.kind === 'reg' && d.size !== 2) fail(`${s.name} needs a 16-bit destination`);
      return [...segPrefix(d), 0x8c, ...modrm(d as RegOp | MemOp, s.code)];
    }
    if (d.kind === 'reg' && s.kind === 'reg') {
      if (d.size !== s.size) fail(`${d.name} and ${s.name} are different sizes`);
      return [0x88 | (d.size === 2 ? 1 : 0), 0xc0 | (s.code << 3) | d.code];
    }
    if (d.kind === 'reg' && s.kind === 'mem') {
      if (s.size && s.size !== d.size && s.size !== 4) fail(`${d.name} is ${d.size === 1 ? '8' : '16'}-bit but the memory operand is not`);
      const w = d.size === 2 ? 1 : 0;
      if (d.code === 0 && s.base === null && s.index === null) {
        const v = value(s.disp || '0').value & 0xffff;
        return [...segPrefix(s), 0xa0 | w, v & 0xff, v >> 8];
      }
      return [...segPrefix(s), 0x8a | w, ...modrm(s, d.code)];
    }
    if (d.kind === 'mem' && s.kind === 'reg') {
      if (d.size && d.size !== s.size && d.size !== 4) fail(`${s.name} is ${s.size === 1 ? '8' : '16'}-bit but the memory operand is not`);
      const w = s.size === 2 ? 1 : 0;
      if (s.code === 0 && d.base === null && d.index === null) {
        const v = value(d.disp || '0').value & 0xffff;
        return [...segPrefix(d), 0xa2 | w, v & 0xff, v >> 8];
      }
      return [...segPrefix(d), 0x88 | w, ...modrm(d, s.code)];
    }
    if (d.kind === 'reg' && s.kind === 'imm') {
      return [(d.size === 2 ? 0xb8 : 0xb0) | d.code, ...imm(s, d.size)];
    }
    if (d.kind === 'mem' && s.kind === 'imm') {
      const size = d.size || (s.size === 1 || s.size === 2 ? s.size : 0);
      const sz = memSize({ ...d, size: size as Size }, 'MOV');
      return [...segPrefix(d), 0xc6 | (sz === 2 ? 1 : 0), ...modrm(d, 0), ...imm(s, sz)];
    }
    fail('Unsupported MOV operands');
  }

  // ------------------------------------------------------------- ALU group
  if (op in ALU) {
    expect(2);
    const code = ALU[op];
    const [d, s] = ops;
    if (d.kind === 'imm') fail(`The destination of ${op} cannot be a number`);
    if (d.kind === 'sreg' || s.kind === 'sreg') fail(`${op} cannot use segment registers`);
    if (d.kind === 'mem' && s.kind === 'mem') fail(`${op} cannot use two memory operands; load one into a register first`);
    if (d.kind === 'reg' && s.kind === 'reg') {
      if (d.size !== s.size) fail(`${d.name} and ${s.name} are different sizes`);
      return [(code << 3) | (d.size === 2 ? 1 : 0), 0xc0 | (s.code << 3) | d.code];
    }
    if (d.kind === 'reg' && s.kind === 'mem') {
      if (s.size && s.size !== d.size) fail(`${d.name} is ${d.size === 1 ? '8' : '16'}-bit but the memory operand is not`);
      return [...segPrefix(s), (code << 3) | 2 | (d.size === 2 ? 1 : 0), ...modrm(s, d.code)];
    }
    if (d.kind === 'mem' && s.kind === 'reg') {
      if (d.size && d.size !== s.size) fail(`${s.name} is ${s.size === 1 ? '8' : '16'}-bit but the memory operand is not`);
      return [...segPrefix(d), (code << 3) | (s.size === 2 ? 1 : 0), ...modrm(d, s.code)];
    }
    if (s.kind === 'imm') {
      const size: 1 | 2 = d.kind === 'reg' ? d.size : memSize(d as MemOp, op);
      if (d.kind === 'reg' && d.code === 0) return [(code << 3) | (size === 2 ? 5 : 4), ...imm(s, size)];
      if (size === 1) return [...segPrefix(d), 0x80, ...modrm(d as RegOp | MemOp, code), ...imm(s, 1)];
      const r = value(s.expr);
      const small = r.known && (r.value >= -128 && r.value <= 127 || (r.value >= 0xff80 && r.value <= 0xffff));
      if (r.known && !small) st.wideImm = true;
      if (!st.wideImm && (small || !r.known)) return [...segPrefix(d), 0x83, ...modrm(d as RegOp | MemOp, code), r.value & 0xff];
      return [...segPrefix(d), 0x81, ...modrm(d as RegOp | MemOp, code), ...imm(s, 2)];
    }
    fail(`Unsupported ${op} operands`);
  }

  if (op === 'TEST') {
    expect(2);
    let [d, s] = ops;
    if (d.kind === 'imm') [d, s] = [s, d];
    if (d.kind === 'sreg' || s.kind === 'sreg') fail('TEST cannot use segment registers');
    if (s.kind === 'imm') {
      const size: 1 | 2 = d.kind === 'reg' ? d.size : memSize(d as MemOp, 'TEST');
      if (d.kind === 'reg' && d.code === 0) return [size === 2 ? 0xa9 : 0xa8, ...imm(s, size)];
      return [...segPrefix(d), size === 2 ? 0xf7 : 0xf6, ...modrm(d as RegOp | MemOp, 0), ...imm(s, size)];
    }
    if (d.kind === 'mem' && s.kind === 'mem') fail('TEST cannot use two memory operands');
    const reg = (d.kind === 'reg' ? (s.kind === 'reg' ? s : d) : s) as RegOp;
    const rm = (reg === s ? d : s) as RegOp | MemOp;
    if (rm.kind === 'reg' && rm.size !== reg.size) fail('TEST operands are different sizes');
    return [...segPrefix(rm), reg.size === 2 ? 0x85 : 0x84, ...modrm(rm, reg.code)];
  }

  if (op === 'XCHG') {
    expect(2);
    const [a, b] = ops;
    if (a.kind === 'reg' && b.kind === 'reg') {
      if (a.size !== b.size) fail(`${a.name} and ${b.name} are different sizes`);
      if (a.size === 2 && (a.code === 0 || b.code === 0)) return [0x90 | (a.code === 0 ? b.code : a.code)];
      return [a.size === 2 ? 0x87 : 0x86, 0xc0 | (a.code << 3) | b.code];
    }
    const reg = (a.kind === 'reg' ? a : b) as Operand;
    const mem = (a.kind === 'reg' ? b : a) as Operand;
    if (reg.kind !== 'reg' || mem.kind !== 'mem') fail('XCHG needs a register and a register or memory operand');
    return [...segPrefix(mem), reg.size === 2 ? 0x87 : 0x86, ...modrm(mem, reg.code)];
  }

  if (op === 'INC' || op === 'DEC') {
    expect(1);
    const o = ops[0];
    const sub = op === 'INC' ? 0 : 1;
    if (o.kind === 'reg') {
      if (o.size === 2) return [(op === 'INC' ? 0x40 : 0x48) | o.code];
      return [0xfe, 0xc0 | (sub << 3) | o.code];
    }
    if (o.kind !== 'mem') fail(`${op} needs a register or memory operand`);
    const size = memSize(o, op);
    return [...segPrefix(o), size === 2 ? 0xff : 0xfe, ...modrm(o, sub)];
  }

  if (op in GROUP3) {
    expect(1);
    const o = ops[0];
    if (o.kind === 'imm') fail(`${op} cannot take a number; put it in a register first`);
    if (o.kind === 'sreg') fail(`${op} cannot use a segment register`);
    const size = o.kind === 'reg' ? o.size : memSize(o, op);
    return [...segPrefix(o), size === 2 ? 0xf7 : 0xf6, ...modrm(o, GROUP3[op])];
  }

  if (op in SHIFT) {
    if (n === 1) ops.push({ kind: 'imm', expr: '1', size: 0 });
    if (ops.length !== 2) fail(`${op} takes a destination and a count (1 or CL)`);
    const [d, c] = ops;
    if (d.kind === 'imm' || d.kind === 'sreg') fail(`${op} needs a register or memory destination`);
    const size = d.kind === 'reg' ? d.size : memSize(d, op);
    let opcode: number;
    if (c.kind === 'reg' && c.name === 'CL') opcode = size === 2 ? 0xd3 : 0xd2;
    else if (c.kind === 'imm' && value(c.expr).value === 1) opcode = size === 2 ? 0xd1 : 0xd0;
    else fail(`The 8086 can only ${op} by 1 or by CL. Put the count in CL: MOV CL, n then ${op} ${line.args[0]}, CL`);
    return [...segPrefix(d), opcode, ...modrm(d, SHIFT[op])];
  }

  if (op === 'PUSH' || op === 'POP') {
    expect(1);
    const o = ops[0];
    const push = op === 'PUSH';
    if (o.kind === 'reg') {
      if (o.size !== 2) fail(`${op} works on 16-bit registers only`);
      return [(push ? 0x50 : 0x58) | o.code];
    }
    if (o.kind === 'sreg') {
      if (!push && o.code === 1) fail('POP CS is not allowed');
      return [(push ? 0x06 : 0x07) | (o.code << 3)];
    }
    if (o.kind === 'imm') fail(`The 8086 cannot ${op} a number; MOV it into a register first`);
    if (o.size === 1) fail(`${op} works on words, not bytes`);
    return [...segPrefix(o), push ? 0xff : 0x8f, ...modrm(o, push ? 6 : 0)];
  }

  if (op === 'LEA' || op === 'LDS' || op === 'LES') {
    expect(2);
    const [d, s] = ops;
    if (d.kind !== 'reg' || d.size !== 2) fail(`${op} needs a 16-bit register destination`);
    if (s.kind !== 'mem') fail(`${op} needs a memory operand, e.g. ${op} SI, [BX+2]`);
    const opcode = op === 'LEA' ? 0x8d : op === 'LDS' ? 0xc5 : 0xc4;
    return [...segPrefix(s), opcode, ...modrm(s, d.code)];
  }

  if (op === 'IN') {
    expect(2);
    const [a, p] = ops;
    if (a.kind !== 'reg' || a.code !== 0) fail('IN reads into AL or AX');
    if (p.kind === 'reg' && p.name === 'DX') return [a.size === 2 ? 0xed : 0xec];
    if (p.kind !== 'imm') fail('IN needs a port number (0–FFh) or DX');
    const v = value(p.expr).value;
    if (v < 0 || v > 0xff) fail('Port numbers above FFh must be in DX: MOV DX, port then IN AL, DX');
    return [a.size === 2 ? 0xe5 : 0xe4, v];
  }

  if (op === 'OUT') {
    expect(2);
    const [p, a] = ops;
    if (a.kind !== 'reg' || a.code !== 0) fail('OUT writes from AL or AX');
    if (p.kind === 'reg' && p.name === 'DX') return [a.size === 2 ? 0xef : 0xee];
    if (p.kind !== 'imm') fail('OUT needs a port number (0–FFh) or DX');
    const v = value(p.expr).value;
    if (v < 0 || v > 0xff) fail('Port numbers above FFh must be in DX: MOV DX, port then OUT DX, AL');
    return [a.size === 2 ? 0xe7 : 0xe6, v];
  }

  if (op in PREFIX) return [];

  fail(`Unknown instruction '${line.op}'`);
}

function signed16(v: number): number {
  v &= 0xffff;
  return v & 0x8000 ? v - 0x10000 : v;
}

/**
 * Assemble one instruction at a fixed address, as the kit monitor's "A"
 * command does. Numbers default to hexadecimal; jump targets are offsets in
 * the current code segment.
 */
export function assembleOne(text: string, segment: number, offset: number): { bytes: number[] } | { error: string } {
  const res = assemble(`ORG ${offset.toString(16)}H\n${text}`, { loadSegment: segment, origin: offset, defaultRadix: 16 });
  if (!res.ok) return { error: res.errors[0]?.message ?? 'Syntax error' };
  return { bytes: res.chunks.flatMap((c) => c.bytes) };
}
