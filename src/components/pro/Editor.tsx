'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, RangeSet, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  drawSelection,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  type DecorationSet,
  type KeyBinding,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentUnit } from '@codemirror/language';
import { closeBrackets } from '@codemirror/autocomplete';
import { asm8086, asmCompletion, asmHighlight, asmLinter } from './asm-language';

export interface EditorHandle {
  /** Insert text at the cursor, as the phone shortcut bar does. */
  insert(text: string): void;
  focus(): void;
  setDoc(text: string): void;
}

interface Props {
  initialDoc: string;
  onChange(doc: string): void;
  onBreakpoints(lines: number[]): void;
  /** 1-based line of the next instruction, or null. */
  execLine: number | null;
  execTone: 'normal' | 'stop' | 'error';
  keys: KeyBinding[];
}

// ------------------------------------------------------------- breakpoints

const toggleBreak = StateEffect.define<{ pos: number }>();
const clearBreaks = StateEffect.define<null>();

const breakMarker = new (class extends GutterMarker {
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-bp-dot';
    return el;
  }
})();

const breakField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(clearBreaks)) set = RangeSet.empty;
      if (e.is(toggleBreak)) {
        let has = false;
        set.between(e.value.pos, e.value.pos, () => {
          has = true;
        });
        set = has
          ? set.update({ filter: (from) => from !== e.value.pos })
          : set.update({ add: [breakMarker.range(e.value.pos)] });
      }
    }
    return set;
  },
});

function breakLines(state: EditorState): number[] {
  const lines: number[] = [];
  const it = state.field(breakField).iter();
  while (it.value) {
    lines.push(state.doc.lineAt(it.from).number);
    it.next();
  }
  return lines;
}

const breakGutter = [
  breakField,
  gutter({
    class: 'cm-bp-gutter',
    markers: (v) => v.state.field(breakField),
    initialSpacer: () => breakMarker,
    domEventHandlers: {
      mousedown(view, line) {
        view.dispatch({ effects: toggleBreak.of({ pos: line.from }) });
        return true;
      },
    },
  }),
];

/** F9 toggles a breakpoint on the cursor line. */
const toggleBreakAtCursor = (view: EditorView) => {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  view.dispatch({ effects: toggleBreak.of({ pos: line.from }) });
  return true;
};

// ---------------------------------------------------------- execution line

const setExec = StateEffect.define<{ line: number | null; tone: string }>();

const execField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects)
      if (e.is(setExec)) {
        const { line, tone } = e.value;
        if (line === null || line < 1 || line > tr.state.doc.lines) deco = Decoration.none;
        else deco = Decoration.set([Decoration.line({ class: `cm-exec cm-exec-${tone}` }).range(tr.state.doc.line(line).from)]);
      }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ------------------------------------------------------------------- theme

const theme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: '14px', backgroundColor: 'transparent', color: '#D8D8D0' },
    '.cm-scroller': { fontFamily: 'var(--font-mono), monospace', lineHeight: '1.85' },
    '.cm-content': { caretColor: '#FF7A3D', padding: '14px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#FF7A3D', borderLeftWidth: '2px' },
    '&.cm-focused': { outline: 'none' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgba(255,122,61,.22) !important' },
    '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: '#5E5E58' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 4px 0 0', minWidth: '24px' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,.025)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#A8A8A0' },
    '.cm-exec': { boxShadow: 'inset 3px 0 0 #FF5500' },
    '.cm-exec-normal': { backgroundColor: 'rgba(255,85,0,.13)' },
    '.cm-exec-stop': { backgroundColor: 'rgba(255,196,0,.14)', boxShadow: 'inset 3px 0 0 #FFC400' },
    '.cm-exec-error': { backgroundColor: 'rgba(214,43,30,.18)', boxShadow: 'inset 3px 0 0 #D62B1E' },
    '.cm-bp-gutter': { width: '24px', cursor: 'pointer' },
    '.cm-bp-gutter .cm-gutterElement:hover::after': { content: '""', width: '10px', height: '10px', borderRadius: '5px', background: 'rgba(214,43,30,.35)' },
    '.cm-bp-gutter .cm-gutterElement:has(.cm-bp-dot):hover::after': { display: 'none' },
    '.cm-bp-gutter .cm-gutterElement': { display: 'flex', alignItems: 'center', justifyContent: 'center' },
    '.cm-bp-dot': { display: 'block', width: '10px', height: '10px', borderRadius: '5px', background: '#D62B1E', boxShadow: '0 0 0 2px rgba(214,43,30,.25)' },
    '.cm-tooltip': { background: '#1F1F1F', border: '1px solid #3A3A3A', borderRadius: '10px', color: '#EAEAE6', overflow: 'hidden' },
    '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono), monospace', fontSize: '13px' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: '#FF5500', color: '#0D0D0D' },
    '.cm-diagnostic-error': { borderLeft: '3px solid #D62B1E' },
    '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy #FF5A4A', textUnderlineOffset: '4px' },
  },
  { dark: true },
);

// ------------------------------------------------------------------ editor

export const Editor = forwardRef<EditorHandle, Props>(function Editor({ initialDoc, onChange, onBreakpoints, execLine, execTone, keys }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // Keep the newest callbacks without rebuilding the editor.
  const cb = useRef({ onChange, onBreakpoints, keys });
  useEffect(() => {
    cb.current = { onChange, onBreakpoints, keys };
  });

  useEffect(() => {
    if (!host.current) return;
    const appKeys: KeyBinding[] = [
      { key: 'F9', run: toggleBreakAtCursor, preventDefault: true },
      // Forward app shortcuts (F5, F10…) through a stable wrapper.
      ...['F5', 'F10', 'Shift-F10', 'Shift-F5', 'Mod-Enter'].map((key) => ({
        key,
        preventDefault: true,
        run: () => {
          const k = cb.current.keys.find((b) => b.key === key);
          return k?.run ? k.run(view.current!) : false;
        },
      })),
    ];
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: initialDoc,
        extensions: [
          breakGutter,
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of('    '),
          asm8086,
          asmHighlight,
          asmCompletion,
          asmLinter,
          execField,
          keymap.of([...appKeys, indentWithTab, ...defaultKeymap, ...historyKeymap]),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': '8086 assembly code', spellcheck: 'false', autocapitalize: 'characters', autocorrect: 'off' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) cb.current.onChange(u.state.doc.toString());
            const before = u.startState.field(breakField);
            const after = u.state.field(breakField);
            if (before !== after || u.docChanged) cb.current.onBreakpoints(breakLines(u.state));
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is created once; later documents arrive through setDoc().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch({ effects: setExec.of({ line: execLine, tone: execTone }) });
    if (execLine !== null && execLine >= 1 && execLine <= v.state.doc.lines) {
      v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(execLine).from, { y: 'nearest', yMargin: 48 }) });
    }
  }, [execLine, execTone]);

  useImperativeHandle(ref, () => ({
    insert(text) {
      const v = view.current;
      if (!v) return;
      const { from, to } = v.state.selection.main;
      v.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, scrollIntoView: true });
      v.focus();
    },
    focus() {
      view.current?.focus();
    },
    setDoc(text) {
      const v = view.current;
      if (!v) return;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, effects: [clearBreaks.of(null), setExec.of({ line: null, tone: 'normal' })] });
    },
  }));

  return <div ref={host} className="h-full min-h-0 overflow-hidden [&_.cm-editor]:h-full" />;
});
