import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { autocompletion, type CompletionContext, type Completion } from '@codemirror/autocomplete';
import { linter, type Diagnostic } from '@codemirror/lint';
import { assemble, MNEMONICS, REGISTERS, DIRECTIVE_NAMES } from '@/emu/assembler';

const MN = new Set(MNEMONICS);
const RG = new Set(REGISTERS);
const DR = new Set(DIRECTIVE_NAMES.map((d) => d.toUpperCase()));
const TYPES = new Set(['BYTE', 'WORD', 'DWORD', 'PTR', 'FAR', 'NEAR', 'SHORT', 'OFFSET', 'DUP', 'SEG']);

/** A small tokenizer for 8086 assembly: enough for colours, not for parsing. */
export const asm8086 = StreamLanguage.define<{ sol: boolean }>({
  name: 'asm8086',
  startState: () => ({ sol: true }),
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.peek() === ';') {
      stream.skipToEnd();
      return 'comment';
    }
    const q = stream.peek();
    if (q === "'" || q === '"') {
      stream.next();
      while (!stream.eol()) if (stream.next() === q) break;
      return 'string';
    }
    // Numbers: 1234H, 0FFh, 1010B, 25, 25D, 0x1F
    if (stream.match(/^0x[0-9a-f]+\b/i) || stream.match(/^[0-9][0-9a-f]*h\b/i) || stream.match(/^[01]+b\b/i) || stream.match(/^[0-9]+d?\b/i)) return 'number';
    if (stream.match(/^[A-Za-z_.@?$][\w.@?$]*/)) {
      const w = stream.current().toUpperCase();
      if (stream.peek() === ':' && !RG.has(w)) {
        stream.next();
        return 'labelName';
      }
      if (MN.has(w)) return 'keyword';
      if (RG.has(w)) return 'variableName.special';
      if (DR.has(w)) return 'meta';
      if (TYPES.has(w)) return 'typeName';
      return 'variableName';
    }
    stream.next();
    return /[[\]]/.test(stream.current()) ? 'squareBracket' : 'punctuation';
  },
  languageData: { commentTokens: { line: ';' } },
});

export const asmHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: t.keyword, color: '#FF7A3D', fontWeight: '600' },
    { tag: t.number, color: '#9CCC65' },
    { tag: t.string, color: '#9CCC65' },
    { tag: t.comment, color: '#77776F', fontStyle: 'italic' },
    { tag: t.special(t.variableName), color: '#F2F2EC' },
    { tag: t.labelName, color: '#FFB38A' },
    { tag: t.variableName, color: '#D8D8D0' },
    { tag: t.meta, color: '#C9A6FF' },
    { tag: t.typeName, color: '#C9A6FF' },
    { tag: t.squareBracket, color: '#A8A8A0' },
    { tag: t.punctuation, color: '#A8A8A0' },
  ]),
);

const OPTIONS: Completion[] = [
  ...MNEMONICS.map((m) => ({ label: m, type: 'keyword' })),
  ...REGISTERS.map((r) => ({ label: r, type: 'variable' })),
  ...DIRECTIVE_NAMES.map((d) => ({ label: d, type: 'namespace' })),
];

function complete(ctx: CompletionContext) {
  const word = ctx.matchBefore(/[A-Za-z.][\w.]*/);
  if (!word || (word.from === word.to && !ctx.explicit)) return null;
  const line = ctx.state.doc.lineAt(ctx.pos);
  if (/;/.test(line.text.slice(0, ctx.pos - line.from))) return null;
  // Keep the case the student is typing in.
  const lower = word.text.length > 0 && word.text === word.text.toLowerCase();
  return {
    from: word.from,
    options: lower ? OPTIONS.map((o) => ({ ...o, label: o.label.toLowerCase() })) : OPTIONS,
    validFor: /^[\w.]*$/,
  };
}

export const asmCompletion = autocompletion({ override: [complete], icons: false });

/** Assembly errors as editor squiggles, using the real assembler. */
export const asmLinter = linter(
  (view) => {
    const doc = view.state.doc;
    const r = assemble(doc.toString());
    return r.errors
      .filter((e) => e.line >= 1 && e.line <= doc.lines)
      .map((e): Diagnostic => {
        const line = doc.line(e.line);
        const lead = line.text.length - line.text.trimStart().length;
        const comment = line.text.indexOf(';');
        const end = comment >= 0 ? line.from + comment : line.to;
        return { from: line.from + lead, to: Math.max(line.from + lead, end), severity: 'error', message: e.message };
      });
  },
  { delay: 400 },
);
