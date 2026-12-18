'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { assemble } from '@/emu/assembler';
import { KIT_HANDOFF_KEY } from '../kit/useKit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyBinding } from '@codemirror/view';
import { ALL_EXPERIMENTS, EXPERIMENTS, type MemoryInit, type Program } from '@/content/experiments';
import { Modules } from '../kit/Modules';
import { Editor, type EditorHandle } from './Editor';
import { Flags, Lcd, Memory, Registers } from './Panels';
import { useEmulator } from './useEmulator';
import { LabPicker } from './LabPicker';

const STORAGE_KEY = 'indoorlabs.pro.v1';

interface Saved {
  name: string;
  source: string;
  inputs: MemoryInit[];
  programId: string | null;
}

const DEFAULT_PROGRAM = EXPERIMENTS[1].programs[0];
const fromProgram = (p: Program): Saved => ({ name: `${p.id}.asm`, source: p.code, inputs: p.inputs, programId: p.id });

const CHIPS = ['MOV', 'ADD', 'SUB', 'INC', 'DEC', 'CMP', 'JNZ', 'JMP', 'LOOP', 'INT 03H', ',', '[', ']', 'H', ':', 'AX', 'BX', 'CX', 'DX', 'AL', 'SI', 'DI', ';'];

type Tab = 'code' | 'registers' | 'memory' | 'boards';

function findProgram(id: string | null): Program | null {
  for (const e of ALL_EXPERIMENTS) for (const p of e.programs) if (p.id === id) return p;
  return null;
}

export default function ProIDE() {
  const { view, send } = useEmulator();
  const editor = useRef<EditorHandle>(null);
  // This component only renders in the browser (see ProLoader), so storage is safe to read here.
  const [file, setFile] = useState<Saved>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as Saved) : null;
      if (saved && typeof saved.source === 'string' && Array.isArray(saved.inputs)) return saved;
    } catch {
      /* storage blocked or corrupt: start with the sample */
    }
    return fromProgram(DEFAULT_PROGRAM);
  });
  const [loadedSource, setLoadedSource] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('code');
  const [picker, setPicker] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(file));
      } catch {
        /* private mode: nothing to do */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [file]);

  const dirty = loadedSource !== file.source;
  const running = view?.status === 'running';
  const program = useMemo(() => findProgram(file.programId), [file.programId]);

  const load = useCallback(
    (run: boolean) => {
      setLoadedSource(file.source);
      send({ type: 'load', source: file.source, inputs: file.inputs, run });
    },
    [file, send],
  );

  const run = useCallback(() => {
    if (running) return;
    if (dirty || !view || view.ended || !view.program) load(true);
    else send({ type: 'run' });
  }, [dirty, view, running, load, send]);

  const step = useCallback(() => {
    if (running) return;
    if (dirty || !view?.program) load(false);
    else send({ type: 'step' });
  }, [dirty, view, running, load, send]);

  const back = useCallback(() => !running && send({ type: 'back' }), [running, send]);
  const stop = useCallback(() => send({ type: 'stop' }), [send]);
  const reset = useCallback(() => {
    if (dirty) load(false);
    else send({ type: 'reset' });
  }, [dirty, load, send]);

  const keys: KeyBinding[] = useMemo(
    () => [
      { key: 'F5', run: () => (run(), true) },
      { key: 'Mod-Enter', run: () => (run(), true) },
      { key: 'F10', run: () => (step(), true) },
      { key: 'Shift-F10', run: () => (back(), true) },
      { key: 'Shift-F5', run: () => (running ? stop() : reset(), true) },
    ],
    [run, step, back, stop, reset, running],
  );

  // The same shortcuts when focus is outside the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('.cm-editor, input, textarea, dialog')) return;
      const map: Record<string, () => void> = { F5: run, F10: step };
      if (e.key === 'F10' && e.shiftKey) {
        e.preventDefault();
        return back();
      }
      if (e.key === 'F5' && e.shiftKey) {
        e.preventDefault();
        return running ? stop() : reset();
      }
      const f = map[e.key];
      if (f) {
        e.preventDefault();
        f();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run, step, back, stop, reset, running]);

  const openProgram = (p: Program) => {
    const next = fromProgram(p);
    setFile(next);
    editor.current?.setDoc(next.source);
    setLoadedSource(null);
    setPicker(false);
    setTab('code');
  };

  const saveFile = () => {
    const blob = new Blob([file.source.replace(/\n/g, '\r\n')], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name.endsWith('.asm') ? file.name : `${file.name}.asm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const router = useRouter();
  const [sendError, setSendError] = useState<string | null>(null);
  const sendToKit = () => {
    const r = assemble(file.source);
    if (!r.ok) {
      setSendError(`Line ${r.errors[0]?.line}: ${r.errors[0]?.message}`);
      return;
    }
    const chunks = [...r.chunks, ...file.inputs].map((c) => ({ segment: c.segment, offset: c.offset, bytes: c.bytes }));
    try {
      sessionStorage.setItem(KIT_HANDOFF_KEY, JSON.stringify({ chunks, cs: r.entry.cs, ip: r.entry.ip }));
    } catch {
      /* the kit opens empty if storage is blocked */
    }
    router.push('/kit');
  };

  const openFile = async (f: File) => {
    const text = (await f.text()).replace(/\r\n?/g, '\n');
    const next: Saved = { name: f.name, source: text, inputs: [], programId: null };
    setFile(next);
    editor.current?.setDoc(text);
    setLoadedSource(null);
  };

  const newFile = () => {
    const next: Saved = { name: 'untitled.asm', source: '; Program starts at 1000:0100\n\nINT 03H\n', inputs: [], programId: null };
    setFile(next);
    editor.current?.setDoc(next.source);
    setLoadedSource(null);
  };

  const execLine = view && !dirty ? view.line : null;
  const execTone = view?.status === 'error' ? 'error' : view?.status === 'breakpoint' ? 'stop' : 'normal';
  const statusTone = !view ? 'idle' : dirty && view.program ? 'edited' : view.status;
  const lcdLines = view?.lcd ?? ['ET-86LCD            ', 'INDOORLABS PRO      ', '                    ', 'STARTING...         '];

  const runLabel = running ? 'Running…' : view?.program && !dirty && !view.ended && view.status !== 'ready' ? 'Continue' : 'Assemble & run';

  return (
    <div className="flex h-dvh flex-col bg-[#0D0D0D] font-body text-[#EAEAE6]">
      {/* ---------------------------------------------------------- top bar */}
      <header className="flex items-center gap-3 border-b border-[#1F1F1F] px-4 py-3 lg:px-6">
        <Link href="/" className="font-display text-[18px] font-extrabold tracking-[-0.02em] max-[359px]:text-[15px]">
          INDOORLABS
        </Link>
        <span className="hidden text-[#3A3A3A] sm:inline">/</span>
        <span className="hidden font-display text-[16px] font-bold tracking-[-0.02em] sm:inline">Pro</span>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => setPicker(true)} className="whitespace-nowrap rounded-full bg-[#EAEAE6] px-4 py-2 text-[14px] font-semibold text-[#0D0D0D] transition-colors hover:bg-white">
            Lab programs
          </button>
          <div className="hidden items-center gap-1 md:flex">
            <TopButton onClick={newFile}>New</TopButton>
            <TopButton onClick={() => fileInput.current?.click()}>Open</TopButton>
            <TopButton onClick={saveFile}>Save .asm</TopButton>
            <TopButton onClick={sendToKit}>Run on kit</TopButton>
          </div>
          <details className="relative md:hidden">
            <summary aria-label="File menu" className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-full border border-[#3A3A3A] [&::-webkit-details-marker]:hidden">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#EAEAE6" aria-hidden="true">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </summary>
            <div className="absolute right-0 z-20 mt-2 flex w-44 flex-col overflow-hidden rounded-xl border border-[#2A2A2A] bg-[#1A1A1A] py-1 shadow-2xl" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).removeAttribute('open')}>
              <MenuItem onClick={newFile}>New program</MenuItem>
              <MenuItem onClick={() => fileInput.current?.click()}>Open .asm file</MenuItem>
              <MenuItem onClick={saveFile}>Save as .asm</MenuItem>
              <MenuItem onClick={sendToKit}>Run on the kit</MenuItem>
            </div>
          </details>
          <Link href="/kit" className="hidden rounded-full border border-[#3A3A3A] px-4 py-2 text-[14px] transition-colors hover:border-[#8C8C84] lg:inline">
            Kit mode
          </Link>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".asm,.txt,.s,text/plain"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void openFile(f);
            e.target.value = '';
          }}
        />
      </header>

      {/* ------------------------------------------------------------- body */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row lg:gap-4 lg:p-4">
        {/* LCD on phones sits above everything */}
        <div className="lg:hidden">
          <Lcd lines={lcdLines} busy={running} />
        </div>

        <div className="flex gap-1.5 lg:hidden" role="tablist" aria-label="Panels">
          {(['code', 'registers', 'memory', 'boards'] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              type="button"
              onClick={() => setTab(t)}
              className={`h-10 flex-1 rounded-full text-[14px] capitalize transition-colors ${tab === t ? 'bg-[#EAEAE6] font-bold text-[#0D0D0D]' : 'border border-[#3A3A3A] text-[#EAEAE6]'}`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Editor card */}
        <section className={`min-h-0 flex-1 flex-col overflow-hidden rounded-[18px] border border-[#242424] bg-[#141414] lg:flex lg:min-w-0 ${tab === 'code' ? 'flex' : 'hidden'}`}>
          <div className="flex flex-wrap items-center gap-2 border-b border-[#242424] px-3 py-2.5 lg:px-4">
            <input
              aria-label="File name"
              value={file.name}
              onChange={(e) => setFile((f) => ({ ...f, name: e.target.value }))}
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent font-mono text-[13px] text-[#A8A8A0] outline-none focus:text-[#EAEAE6]"
            />
            <div className="hidden items-center gap-2 lg:flex">
              {running ? (
                <PillButton tone="primary" onClick={stop} hint="⇧F5">
                  Stop
                </PillButton>
              ) : (
                <PillButton tone="primary" onClick={run} hint="F5">
                  {runLabel}
                </PillButton>
              )}
              <PillButton onClick={step} disabled={running} hint="F10">
                Step
              </PillButton>
              <PillButton onClick={back} disabled={running || !view?.canStepBack || dirty} hint="⇧F10">
                Step back
              </PillButton>
              <PillButton onClick={reset} disabled={running}>
                Reset
              </PillButton>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <Editor
              ref={editor}
              initialDoc={file.source}
              onChange={(source) => setFile((f) => ({ ...f, source }))}
              onBreakpoints={(lines) => send({ type: 'breakpoints', lines })}
              execLine={execLine}
              execTone={execTone}
              keys={keys}
            />
          </div>
          {/* Phone shortcut bar */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-[#242424] bg-[#111] px-2 py-2 lg:hidden" aria-label="Insert">
            {CHIPS.map((c) => (
              <button
                key={c}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.current?.insert(/^[A-Z]/.test(c) && c.length > 1 && !['AX', 'BX', 'CX', 'DX', 'AL', 'SI', 'DI'].includes(c) ? `${c} ` : c)}
                className="h-9 min-w-10 shrink-0 rounded-lg bg-[#262626] px-2.5 font-mono text-[13px] active:bg-[#FF5500] active:text-[#0D0D0D]"
              >
                {c}
              </button>
            ))}
          </div>
        </section>

        {/* Machine column */}
        <aside className={`min-h-0 flex-col gap-4 overflow-y-auto lg:flex lg:w-[440px] lg:shrink-0 xl:w-[480px] ${tab === 'code' ? 'hidden' : 'flex'}`}>
          <div className="hidden shrink-0 lg:block">
            <Lcd lines={lcdLines} busy={running} />
          </div>
          {view && (
            <>
              <div className={`shrink-0 flex-col gap-4 lg:flex ${tab === 'registers' ? 'flex' : 'hidden'}`}>
                <PanelTitle>Registers</PanelTitle>
                <Registers view={view} disabled={running} onSet={(name, value) => send({ type: 'register', name, value })} />
                <PanelTitle>Flags</PanelTitle>
                <Flags view={view} />
              </div>
              <div className={`shrink-0 flex-col gap-2 lg:flex ${tab === 'memory' ? 'flex' : 'hidden'}`}>
                <PanelTitle>Memory</PanelTitle>
                <Memory
                  view={view}
                  disabled={running}
                  onGo={(segment, offset) => send({ type: 'memory', segment, offset })}
                  onPoke={(segment, offset, byte) => {
                    setFile((f) => ({ ...f, inputs: [...f.inputs, { segment, offset, bytes: [byte] }] }));
                    send({ type: 'poke', segment, offset, bytes: [byte] });
                  }}
                />
              </div>
              <div className={`shrink-0 flex-col lg:flex ${tab === 'boards' ? 'flex' : 'hidden'}`}>
                <Modules
                  io={view.io}
                  onModule={(module) => send({ type: 'module', module })}
                  onKey={(code, down) => send({ type: 'pin', key: code, down })}
                  onSwitches={(value) => send({ type: 'switches', value })}
                  onTap={() => undefined}
                />
              </div>
              {program && (
                <details className="group hidden shrink-0 rounded-xl border border-[#242424] px-4 py-3 text-[14px] leading-relaxed text-[#BDBDB5] lg:block" open>
                  <summary className="cursor-pointer list-none font-semibold text-[#EAEAE6]">
                    About this program <span className="float-right text-[#6E6E66] group-open:rotate-180">▾</span>
                  </summary>
                  <p className="mt-2">{program.summary}</p>
                </details>
              )}
            </>
          )}
        </aside>
      </div>

      {/* Phones have no status bar, so errors and run messages show here */}
      {view && (view.status === 'error' || view.status === 'paused' || view.status === 'halted') && !dirty && (
        <p role={view.status === 'error' ? 'alert' : 'status'} className={`mx-3 mb-2 rounded-lg px-3 py-2 text-[13px] lg:hidden ${view.status === 'error' ? 'bg-[rgba(214,43,30,.14)] text-[#FF9A8F]' : 'bg-[#1A1A1A] text-[#BDBDB5]'}`}>
          {view.message}
        </p>
      )}

      {/* ------------------------------------------------- phone action bar */}
      <div className="flex gap-2 border-t border-[#1F1F1F] bg-[#111] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <RoundButton label="Step back" onClick={back} disabled={running || !view?.canStepBack || dirty}>
          <path d="M11 6l-6 6 6 6M19 6l-6 6 6 6" />
        </RoundButton>
        <RoundButton label="Step one instruction" onClick={step} disabled={running}>
          <path d="M13 6l6 6-6 6M5 6l6 6-6 6" />
        </RoundButton>
        <RoundButton label="Reset" onClick={reset} disabled={running}>
          <path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" />
        </RoundButton>
        <button
          type="button"
          onClick={running ? stop : run}
          className="h-[52px] flex-1 rounded-full bg-[#FF5500] text-[16px] font-extrabold text-[#0D0D0D] transition-transform active:scale-[.98]"
        >
          {running ? 'Stop' : runLabel}
        </button>
      </div>

      {/* ------------------------------------------------------- status bar */}
      <footer className="hidden items-center gap-4 border-t border-[#1F1F1F] px-6 py-2 font-mono text-[12px] text-[#8C8C84] lg:flex" aria-live="polite">
        <StatusDot tone={statusTone} />
        <span className="truncate text-[#BDBDB5]">{dirty && view?.program ? 'Code changed. Press Assemble & run to use the new version.' : (view?.message ?? 'Starting the emulator…')}</span>
        <span className="ml-auto shrink-0">{view?.program ? `${view.instructions.toLocaleString('en-US')} instructions` : ''}</span>
        {view?.program && <span className="shrink-0">{view.program.size} bytes</span>}
        <span className="shrink-0 text-[#5E5E58]">Developed at IIIT Allahabad</span>
      </footer>

      {sendError && (
        <p role="alert" onClick={() => setSendError(null)} className="fixed inset-x-3 bottom-24 z-30 rounded-xl bg-[#3A1410] px-4 py-3 text-[14px] text-[#FF9A8F] shadow-2xl lg:bottom-12 lg:left-auto lg:right-6 lg:max-w-sm">
          Cannot send to the kit. {sendError}
        </p>
      )}
      <LabPicker open={picker} onClose={() => setPicker(false)} onPick={openProgram} currentId={file.programId} />
    </div>
  );
}

function TopButton({ children, onClick }: { children: React.ReactNode; onClick(): void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full px-3 py-2 text-[14px] text-[#BDBDB5] transition-colors hover:bg-[#1F1F1F] hover:text-[#EAEAE6]">
      {children}
    </button>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick(): void }) {
  return (
    <button type="button" onClick={onClick} className="px-4 py-3 text-left text-[15px] active:bg-[#262626]">
      {children}
    </button>
  );
}

function PillButton({ children, onClick, disabled, tone, hint }: { children: React.ReactNode; onClick(): void; disabled?: boolean; tone?: 'primary'; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-2 rounded-full px-4 py-2 text-[14px] transition-[background-color,border-color,opacity,transform] active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-35 ${
        tone === 'primary' ? 'bg-[#FF5500] font-bold text-[#0D0D0D] hover:bg-[#FF6A1F]' : 'border border-[#3A3A3A] text-[#EAEAE6] hover:border-[#8C8C84]'
      }`}
    >
      {children}
      {hint && <kbd className={`font-mono text-[11px] ${tone === 'primary' ? 'text-[#5A1E00]' : 'text-[#6E6E66]'}`}>{hint}</kbd>}
    </button>
  );
}

function RoundButton({ children, label, onClick, disabled }: { children: React.ReactNode; label: string; onClick(): void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full border border-[#3A3A3A] transition-opacity active:bg-[#1F1F1F] disabled:opacity-35"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EAEAE6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}

function PanelTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="hidden font-mono text-[11px] uppercase tracking-[0.14em] text-[#6E6E66] lg:block">{children}</h2>;
}

const TONES: Record<string, string> = {
  idle: '#5E5E58',
  empty: '#5E5E58',
  edited: '#FFC400',
  ready: '#9CCC65',
  running: '#FF5500',
  paused: '#FFC400',
  breakpoint: '#FFC400',
  halted: '#9CCC65',
  error: '#D62B1E',
};

function StatusDot({ tone }: { tone: string }) {
  return <i aria-hidden="true" className={`block h-2 w-2 shrink-0 rounded-full ${tone === 'running' ? 'animate-pulse' : ''}`} style={{ background: TONES[tone] ?? '#5E5E58' }} />;
}
