'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { assemble } from '@/emu/assembler';
import type { Program } from '@/content/experiments';
import { LabPicker } from '../pro/LabPicker';
import { KitBoard } from './KitBoard';
import { KitLcd } from './KitLcd';
import { Keypad } from './Keypad';
import { useKit } from './useKit';

const COMMANDS: [string, string][] = [
  ['A 1000:0100', 'Type a program, one instruction per line'],
  ['U 1000:0100', 'Read the program back (Enter for more)'],
  ['E 5000', 'Put data in memory, byte by byte'],
  ['D 5000', 'Look at memory'],
  ['G 1000:0100', 'Run until INT 3'],
  ['T', 'Run one instruction (or press STEP)'],
  ['R / R AX', 'Show or change registers'],
];

export default function KitMode() {
  const { screen, send } = useKit();
  const [picker, setPicker] = useState(false);
  const [focused, setFocused] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const area = useRef<HTMLDivElement>(null);

  const key = useCallback((k: string) => send({ type: 'key', key: k }), [send]);
  const reset = useCallback(() => send({ type: 'reset' }), [send]);
  const step = useCallback(() => send({ type: 'step' }), [send]);

  // The PC keyboard types straight into the kit, as on the real board.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, dialog, select')) return;
      if (e.key === 'F9') {
        e.preventDefault();
        return reset();
      }
      if (e.key === 'F8') {
        e.preventDefault();
        return step();
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' && t?.closest('button, a')) return; // keep Enter working on focused buttons
      if (['Enter', 'Backspace', 'Escape', 'ArrowDown'].includes(e.key) || e.key.length === 1) {
        e.preventDefault();
        key(e.key);
      }
    };
    window.addEventListener('keydown', onKey);
    const f = () => setFocused(document.hasFocus());
    window.addEventListener('focus', f);
    window.addEventListener('blur', f);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('focus', f);
      window.removeEventListener('blur', f);
    };
  }, [key, reset, step]);

  const loadProgram = (p: Program) => {
    setPicker(false);
    const r = assemble(p.code);
    if (!r.ok) return setNotice(`Could not assemble: ${r.errors[0]?.message}`);
    const chunks = [...r.chunks, ...p.inputs].map((c) => ({ segment: c.segment, offset: c.offset, bytes: c.bytes }));
    send({ type: 'load', chunks, cs: r.entry.cs, ip: r.entry.ip });
    setNotice(`${p.title} is in memory at ${r.entry.cs.toString(16).toUpperCase().padStart(4, '0')}:${r.entry.ip.toString(16).toUpperCase().padStart(4, '0')}. Type G to run it, or U to read it.`);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#0D0D0D] font-body text-[#EAEAE6]" ref={area}>
      <header className="flex items-center gap-3 border-b border-[#1F1F1F] px-4 py-3 lg:px-6">
        <Link href="/" className="font-display text-[18px] font-extrabold tracking-[-0.02em]">
          INDOORLABS
        </Link>
        <span className="text-[#3A3A3A]">/</span>
        <span className="font-display text-[16px] font-bold tracking-[-0.02em]">Kit</span>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => setPicker(true)} className="whitespace-nowrap rounded-full bg-[#EAEAE6] px-4 py-2 text-[14px] font-semibold text-[#0D0D0D] hover:bg-white">
            Lab programs
          </button>
          <Link href="/pro" className="whitespace-nowrap rounded-full border border-[#3A3A3A] px-4 py-2 text-[14px] hover:border-[#8C8C84]">
            Pro<span className="hidden sm:inline"> Mode</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-5 px-3 py-4 lg:flex-row lg:items-start lg:gap-8 lg:px-6 lg:py-8">
        {/* ----------------------------------------------- desktop board */}
        <section className="hidden min-w-0 flex-1 flex-col gap-4 lg:flex" aria-label="Trainer kit">
          <KitBoard screen={screen} onReset={reset} onStep={step} focused={focused} />
          <p className="min-h-[1.5em] text-[15px] text-[#BDBDB5]" aria-live="polite">
            {screen?.detail ?? screen?.hint ?? ''}
          </p>
        </section>

        {/* -------------------------------------------------- phone kit */}
        <section className="flex flex-col gap-4 rounded-[18px] bg-[#1E6A3A] p-4 shadow-[inset_0_0_0_8px_#C89A5C] lg:hidden" aria-label="Trainer kit">
          <div className="flex items-center gap-2 px-1 pt-1">
            <span className="flex-1 font-mono text-[11px] text-[#CFE8D6]">IL-8086 · INDOORLABS</span>
            <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#CFE8D6]">
              <span className="kit-led block h-2 w-2 rounded-full" /> POWER
            </span>
          </div>
          <div className="rounded-[8px] bg-[#0F3D20] p-2">
            <KitLcd screen={screen} className="text-[clamp(14px,4.4vw,20px)]" />
          </div>
          <p className="min-h-[2.6em] px-1 text-[12px] leading-snug text-[#CFE8D6]" aria-live="polite">
            {screen?.detail ?? screen?.hint ?? ''}
          </p>
          <div className="flex gap-2.5">
            <button type="button" onClick={reset} className="kit-key h-12 flex-1 rounded-lg bg-[#D62B1E] font-mono text-[12px] font-semibold text-white" style={{ boxShadow: '0 4px 0 #7E140C' }}>
              RESET
            </button>
            <button type="button" onClick={step} className="kit-key h-12 flex-1 rounded-lg bg-[#D62B1E] font-mono text-[12px] font-semibold text-white" style={{ boxShadow: '0 4px 0 #7E140C' }}>
              STEP
            </button>
          </div>
          <Keypad onKey={key} mode={screen?.mode ?? 'prompt'} />
        </section>

        {/* ------------------------------------------------- side help */}
        <aside className="flex flex-col gap-4 lg:w-[360px] lg:shrink-0">
          {notice && (
            <p role="status" className="rounded-xl border border-[#2A2A2A] bg-[#161616] px-4 py-3 text-[14px] leading-relaxed text-[#EAEAE6]">
              {notice}
            </p>
          )}
          <div className="rounded-[18px] border border-[#242424] bg-[#141414] p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6E6E66]">Monitor commands</p>
            <ul className="mt-3 flex flex-col">
              {COMMANDS.map(([c, d]) => (
                <li key={c} className="flex items-baseline gap-3 border-t border-[#242424] py-2.5 first:border-0">
                  <code className="w-[106px] shrink-0 font-mono text-[13px] text-[#FF7A3D]">{c}</code>
                  <span className="text-[14px] leading-snug text-[#BDBDB5]">{d}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-[#242424] pt-3 text-[13px] leading-relaxed text-[#8C8C84]">
              Numbers are in hex, as on the real kit. Programs can call <code className="font-mono text-[#EAEAE6]">INT AC</code> to show AL, <code className="font-mono text-[#EAEAE6]">INT AE</code> to show AX and <code className="font-mono text-[#EAEAE6]">INT 03</code> to stop.
            </p>
          </div>
          <div className="hidden rounded-[18px] border border-[#242424] bg-[#141414] p-5 text-[14px] leading-relaxed text-[#BDBDB5] lg:block">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6E6E66]">Keys</p>
            <p className="mt-2">
              Type on your keyboard, like the real kit. <kbd className="rounded bg-[#262626] px-1.5 py-0.5 font-mono text-[12px]">F9</kbd> presses RESET and <kbd className="rounded bg-[#262626] px-1.5 py-0.5 font-mono text-[12px]">F8</kbd> presses STEP. Click the red keys with your mouse if you prefer.
            </p>
          </div>
        </aside>
      </main>

      <footer className="px-6 pb-6 text-center font-mono text-[12px] text-[#5E5E58]">Developed at IIIT Allahabad</footer>
      <LabPicker open={picker} onClose={() => setPicker(false)} onPick={loadProgram} currentId={null} />
    </div>
  );
}
