'use client';

import { useEffect, useRef } from 'react';

interface Props {
  onKey(k: string): void;
  /** Called on each tap so the page can play a key sound. */
  onPress?(): void;
  /** Mode name from the monitor; the instruction shortcuts show while assembling. */
  mode: string;
}

type Key = { label: string; key: string; tone?: 'hex' | 'cmd' | 'ctl' | 'enter'; wide?: boolean };

const HEX: Key[] = ['C', 'D', 'E', 'F', '8', '9', 'A', 'B', '4', '5', '6', '7', '0', '1', '2', '3'].map((c) => ({ label: c, key: c, tone: 'hex' }));
const CMD: Key[] = ['U', 'G', 'R', 'T'].map((c) => ({ label: c, key: c, tone: 'cmd' }));
const CTL: Key[] = [
  { label: 'H', key: 'H', tone: 'cmd' },
  { label: 'SP', key: ' ', tone: 'ctl' },
  { label: '⌫', key: 'Backspace', tone: 'ctl' },
  { label: 'ESC', key: 'Escape', tone: 'ctl' },
];

const CHIPS = ['MOV', 'ADD', 'SUB', 'INC', 'DEC', 'CMP', 'JNZ', 'JMP', 'LOOP', 'INT', 'AX', 'BX', 'CX', 'DX', 'AL', 'SI', 'DI', ',', '[', ']', ':', 'H'];

const TONES: Record<string, string> = {
  hex: 'bg-[#EAEAE6] text-[#0D0D0D]',
  cmd: 'bg-[#2B2B2B] text-[#EAEAE6]',
  ctl: 'bg-[#3A3A3A] text-[#EAEAE6]',
  enter: 'bg-[#FF5500] text-[#0D0D0D]',
};

/** Kit-style keypad for phones: hex digits, monitor commands, and instruction shortcuts. */
export function Keypad({ onKey, onPress, mode }: Props) {
  const typing = useRef<HTMLInputElement>(null);
  const prev = useRef('');

  const press = (k: string) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(8);
    onPress?.();
    onKey(k);
  };

  // The phone's own keyboard, for typing mnemonics. Text is forwarded one
  // character at a time and the box is kept empty.
  const onInput = (value: string) => {
    const before = prev.current;
    if (value.length > before.length && value.startsWith(before)) for (const ch of value.slice(before.length)) onKey(ch);
    else if (value.length < before.length) for (let i = 0; i < before.length - value.length; i++) onKey('Backspace');
    else if (value !== before) for (const ch of value) onKey(ch);
    prev.current = value;
    if (value.length > 24) {
      prev.current = '';
      if (typing.current) typing.current.value = '';
    }
  };

  useEffect(() => {
    const el = typing.current;
    if (!el) return;
    // Backspace on an empty box fires no change event, so catch it here.
    const before = (e: InputEvent) => {
      if (e.inputType === 'deleteContentBackward' && el.value === '') {
        e.preventDefault();
        onKey('Backspace');
      }
      if (e.inputType === 'insertLineBreak') {
        e.preventDefault();
        onKey('Enter');
      }
    };
    el.addEventListener('beforeinput', before);
    return () => el.removeEventListener('beforeinput', before);
  }, [onKey]);

  const cell = (k: Key) => (
    <button
      key={k.label + k.key}
      type="button"
      onClick={() => press(k.key)}
      aria-label={k.key === ' ' ? 'Space' : k.key === 'Backspace' ? 'Backspace' : k.key === 'Escape' ? 'Escape' : k.label}
      className={`kit-key h-[50px] rounded-[7px] font-mono text-[17px] font-semibold ${TONES[k.tone ?? 'hex']}`}
    >
      {k.label}
    </button>
  );

  return (
    <div className="flex flex-col gap-2.5" role="group" aria-label="Kit keypad">
      {mode === 'assemble' && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Instruction shortcuts">
          {CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                for (const ch of /^[A-Z]{2,}$/.test(c) && !['AX', 'BX', 'CX', 'DX', 'AL', 'SI', 'DI'].includes(c) ? `${c} ` : c) onKey(ch);
              }}
              className="kit-key h-9 min-w-10 shrink-0 rounded-md bg-[#0F3D20] px-2.5 font-mono text-[13px] text-[#CFE8D6]"
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-4 gap-2">
        {HEX.map(cell)}
        {CMD.map(cell)}
        {CTL.map(cell)}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            typing.current?.focus();
          }}
          className="kit-key h-[50px] w-[84px] shrink-0 rounded-[7px] bg-[#0F3D20] font-mono text-[13px] font-semibold text-[#CFE8D6]"
        >
          ABC ⌨
        </button>
        <button type="button" onClick={() => press('Enter')} aria-label="Enter" className={`kit-key h-[50px] flex-1 rounded-[7px] font-mono text-[18px] font-bold ${TONES.enter}`}>
          ENTER ↵
        </button>
      </div>
      <input
        ref={typing}
        aria-label="Type with your phone keyboard"
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="enter"
        onChange={(e) => onInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onKey('Enter');
          }
        }}
        onBlur={(e) => {
          e.target.value = '';
          prev.current = '';
        }}
        className="pointer-events-none absolute h-px w-px opacity-0"
      />
    </div>
  );
}
