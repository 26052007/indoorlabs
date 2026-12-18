'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { assemble } from '@/emu/assembler';
import type { Program } from '@/content/experiments';
import { LabPicker } from '../pro/LabPicker';
import { KitBoard } from './KitBoard';
import { KitLcd } from './KitLcd';
import { Keypad } from './Keypad';
import { Modules } from './Modules';
import { kindFor, loadSoundPref, playKey, saveSoundPref, unlockAudio } from '@/audio/keysound';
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
  // This page only renders in the browser, so the saved choice can be read up front. Default: muted.
  const [sound, setSound] = useState(loadSoundPref);
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    saveSoundPref(next);
    if (next) {
      unlockAudio();
      playKey('big');
    }
  };
  const tap = useCallback((kind: 'key' | 'big' | 'up' = 'key') => {
    if (soundRef.current) playKey(kind);
  }, []);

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
        tap('big');
        return reset();
      }
      if (e.key === 'F8') {
        e.preventDefault();
        tap('big');
        return step();
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' && t?.closest('button, a')) return; // keep Enter working on focused buttons
      if (['Enter', 'Backspace', 'Escape', 'ArrowDown'].includes(e.key) || e.key.length === 1) {
        e.preventDefault();
        if (!e.repeat || e.key === 'Backspace') tap(kindFor(e.key));
        key(e.key);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, dialog, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (['Enter', 'Backspace', 'Escape', 'ArrowDown'].includes(e.key) || e.key.length === 1) tap('up');
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    const f = () => setFocused(document.hasFocus());
    window.addEventListener('focus', f);
    window.addEventListener('blur', f);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('focus', f);
      window.removeEventListener('blur', f);
    };
  }, [key, reset, step, tap]);

  const loadProgram = (p: Program) => {
    setPicker(false);
    // Closing the dialog hands focus back to the "Lab programs" button, where Enter would
    // reopen it. Let go of it so the next keys go to the kit.
    setTimeout(() => (document.activeElement as HTMLElement | null)?.blur(), 50);
    const r = assemble(p.code);
    if (!r.ok) return setNotice(`Could not assemble: ${r.errors[0]?.message}`);
    const chunks = [...r.chunks, ...p.inputs].map((c) => ({ segment: c.segment, offset: c.offset, bytes: c.bytes }));
    send({ type: 'load', chunks, cs: r.entry.cs, ip: r.entry.ip });
    setNotice(`${p.title} is in memory at ${r.entry.cs.toString(16).toUpperCase().padStart(4, '0')}:${r.entry.ip.toString(16).toUpperCase().padStart(4, '0')}. Type G to run it, or U to read it.`);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#0D0D0D] pb-[env(safe-area-inset-bottom)] font-body text-[#EAEAE6]" ref={area}>
      <header className="flex items-center gap-3 border-b border-[#1F1F1F] px-4 py-3 max-[359px]:gap-2 max-[359px]:px-3 lg:px-6">
        <Link href="/" className="font-display text-[18px] font-extrabold tracking-[-0.02em] max-[359px]:text-[15px]">
          INDOORLABS
        </Link>
        <span className="hidden text-[#3A3A3A] sm:inline">/</span>
        <span className="hidden font-display text-[16px] font-bold tracking-[-0.02em] sm:inline">Kit</span>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={sound}
            aria-label={sound ? 'Keyboard sound is on. Press to mute.' : 'Keyboard sound is off. Press to turn on.'}
            title={sound ? 'Mute keyboard sounds' : 'Turn on mechanical keyboard sounds'}
            className={`flex h-10 items-center gap-2 rounded-full border px-3.5 text-[14px] transition-colors ${sound ? 'border-[#FF5500] text-[#FF7A3D]' : 'border-[#3A3A3A] text-[#BDBDB5] hover:border-[#8C8C84]'}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9H4z" />
              {sound ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
            </svg>
            <span className="hidden sm:inline">{sound ? 'Sound on' : 'Sound off'}</span>
          </button>
          <button type="button" onClick={() => setPicker(true)} className="whitespace-nowrap rounded-full bg-[#EAEAE6] px-3.5 py-2 text-[14px] font-semibold text-[#0D0D0D] sm:px-4 hover:bg-white">
            <span className="sm:hidden">Programs</span>
            <span className="hidden sm:inline">Lab programs</span>
          </button>
          <Link href="/pro" className="whitespace-nowrap rounded-full border border-[#3A3A3A] px-3.5 py-2 text-[14px] hover:border-[#8C8C84] sm:px-4">
            Pro<span className="hidden sm:inline"> Mode</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-5 px-3 py-4 lg:flex-row lg:items-start lg:gap-8 lg:px-6 lg:py-8">
        {/* ----------------------------------------------- desktop board */}
        <section className="hidden min-w-0 flex-1 flex-col gap-4 lg:flex" aria-label="Trainer kit">
          <KitBoard screen={screen} onReset={() => (tap('big'), reset())} onStep={() => (tap('big'), step())} focused={focused} />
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
            <button type="button" onClick={() => (tap('big'), reset())} className="kit-key h-12 flex-1 rounded-lg bg-[#D62B1E] font-mono text-[12px] font-semibold text-white" style={{ boxShadow: '0 4px 0 #7E140C' }}>
              RESET
            </button>
            <button type="button" onClick={() => (tap('big'), step())} className="kit-key h-12 flex-1 rounded-lg bg-[#D62B1E] font-mono text-[12px] font-semibold text-white" style={{ boxShadow: '0 4px 0 #7E140C' }}>
              STEP
            </button>
          </div>
          <Keypad onKey={key} onPress={tap} mode={screen?.mode ?? 'prompt'} />
        </section>

        {/* ------------------------------------------------- side help */}
        <aside className="flex flex-col gap-4 lg:w-[360px] lg:shrink-0">
          {screen && (
            <Modules
              io={screen.io}
              onModule={(module) => send({ type: 'module', module })}
              onKey={(code, down) => send({ type: 'pin', key: code, down })}
              onSwitches={(value) => send({ type: 'switches', value })}
              onTap={() => tap('key')}
            />
          )}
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
              Type on your keyboard, like the real kit. Turn on <b className="text-[#EAEAE6]">Sound</b> at the top for mechanical keyboard clicks. <kbd className="rounded bg-[#262626] px-1.5 py-0.5 font-mono text-[12px]">F9</kbd> presses RESET and <kbd className="rounded bg-[#262626] px-1.5 py-0.5 font-mono text-[12px]">F8</kbd> presses STEP. Click the red keys with your mouse if you prefer.
            </p>
          </div>
        </aside>
      </main>

      <footer className="px-6 pb-6 text-center font-mono text-[12px] text-[#5E5E58]">Developed at IIIT Allahabad</footer>
      <LabPicker open={picker} onClose={() => setPicker(false)} onPick={loadProgram} currentId={null} />
    </div>
  );
}
