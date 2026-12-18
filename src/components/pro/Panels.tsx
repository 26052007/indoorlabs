'use client';

import { useState } from 'react';
import { FLAG_BITS, type SessionView } from '@/emu/session';
import { REG16_NAMES, SEG_NAMES } from '@/emu/cpu';

export const hex = (v: number, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

/** Parse a hex value typed by a student ("5000", "5000H", "0x5000"). */
export function parseHex(text: string, max = 0xffff): number | null {
  const t = text.trim().replace(/^0x/i, '').replace(/h$/i, '');
  if (!/^[0-9a-f]{1,4}$/i.test(t)) return null;
  const v = parseInt(t, 16);
  return v <= max ? v : null;
}

// --------------------------------------------------------------------- LCD

export function Lcd({ lines, busy }: { lines: string[]; busy?: boolean }) {
  return (
    <div className="lcd-bezel rounded-[14px] p-2.5">
      <div
        role="status"
        aria-live="polite"
        aria-label="Kit display"
        className={`lcd-glass relative overflow-hidden rounded-[6px] px-3 py-2.5 font-lcd text-[clamp(15px,4.6vw,21px)] leading-[1.18] lg:text-[19px] xl:text-[21px] ${busy ? 'lcd-busy' : ''}`}
      >
        {lines.map((l, i) => (
          <div key={i} className="whitespace-pre">
            {l}
          </div>
        ))}
      </div>
    </div>
  );
}

// --------------------------------------------------------------- registers

const GENERAL = ['AX', 'BX', 'CX', 'DX', 'SP', 'BP', 'SI', 'DI'] as const;
const SEGMENT = ['CS', 'DS', 'SS', 'ES'] as const;

export function Registers({ view, onSet, disabled }: { view: SessionView; onSet(name: string, value: number): void; disabled: boolean }) {
  const value = (n: string) => {
    const r = (REG16_NAMES as readonly string[]).indexOf(n);
    if (r >= 0) return view.regs[r];
    const s = (SEG_NAMES as readonly string[]).indexOf(n);
    if (s >= 0) return view.sregs[s];
    return view.ip;
  };
  return (
    <section aria-label="Registers" className="flex flex-col gap-2">
      <div className="grid grid-cols-4 gap-2">
        {GENERAL.map((n) => (
          <RegTile key={n} name={n} value={value(n)} changed={view.changed.includes(n)} onSet={onSet} disabled={disabled} split={n.endsWith('X')} />
        ))}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {[...SEGMENT, 'IP'].map((n) => (
          <RegTile key={n} name={n} value={value(n)} changed={view.changed.includes(n)} onSet={onSet} disabled={disabled} />
        ))}
      </div>
    </section>
  );
}

function RegTile({ name, value, changed, onSet, disabled, split }: { name: string; value: number; changed: boolean; onSet(n: string, v: number): void; disabled: boolean; split?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const commit = () => {
    const v = parseHex(text);
    if (v !== null) onSet(name, v);
    setEditing(false);
  };
  const low = name[0];
  return (
    <div
      className={`group relative rounded-lg bg-[#1C1C1C] px-2.5 py-2 font-mono transition-[box-shadow,background-color] duration-300 ${changed ? 'reg-changed' : 'shadow-[inset_0_0_0_1px_#262626]'}`}
    >
      <div className="flex items-baseline justify-between text-[11px] tracking-wide text-[#8C8C84]">
        <span>{name}</span>
        {split && <span className="hidden text-[10px] text-[#5E5E58] sm:inline">{low}H {low}L</span>}
      </div>
      {editing ? (
        <input
          autoFocus
          value={text}
          maxLength={6}
          aria-label={`New value for ${name} in hex`}
          onChange={(e) => setText(e.target.value.toUpperCase())}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="mt-0.5 w-full rounded bg-[#0D0D0D] px-1 text-[16px] text-[#EAEAE6] outline-none ring-1 ring-[#FF5500]"
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          title={`${name} = ${hex(value)}H = ${value} decimal. Click to change.`}
          onClick={() => {
            setText(hex(value));
            setEditing(true);
          }}
          className={`mt-0.5 block w-full text-left text-[16px] tabular-nums tracking-wide disabled:cursor-default ${changed ? 'text-[#FF7A3D]' : 'text-[#EAEAE6]'}`}
        >
          {split ? (
            <>
              {hex(value >> 8, 2)}
              <span className="opacity-75">{hex(value & 0xff, 2)}</span>
            </>
          ) : (
            hex(value)
          )}
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------- flags

export function Flags({ view }: { view: SessionView }) {
  return (
    <section aria-label="Flags" className="grid grid-cols-9 gap-1">
      {FLAG_BITS.map((f) => {
        const on = (view.flags & f.bit) !== 0;
        const changed = view.changed.includes(f.name);
        return (
          <div
            key={f.name}
            title={`${f.title} flag: ${on ? 1 : 0}`}
            className={`flex flex-col items-center gap-1 rounded-md py-1.5 font-mono text-[11px] transition-colors duration-300 ${changed ? 'bg-[rgba(255,85,0,.12)]' : ''}`}
          >
            <i className={`block h-2 w-2 rounded-full transition-all duration-300 ${on ? 'bg-[#FF5500] shadow-[0_0_8px_#FF5500]' : 'bg-[#333]'}`} />
            <span className={on ? 'font-semibold text-[#EAEAE6]' : 'text-[#8C8C84]'}>{f.name}</span>
            <span className="sr-only">{on ? 'set' : 'clear'}</span>
          </div>
        );
      })}
    </section>
  );
}

// ------------------------------------------------------------------ memory

export function Memory({ view, onGo, onPoke, disabled }: { view: SessionView; onGo(seg: number, off: number): void; onPoke(seg: number, off: number, byte: number): void; disabled: boolean }) {
  const { segment, offset, bytes, changed } = view.memory;
  const [edit, setEdit] = useState<number | null>(null);
  const [text, setText] = useState('');
  const commit = (i: number) => {
    const v = parseHex(text, 0xff);
    if (v !== null) onPoke(segment, (offset + i) & 0xffff, v);
    setEdit(null);
  };
  const rows: number[][] = [];
  for (let i = 0; i < bytes.length; i += 8) rows.push(bytes.slice(i, i + 8));

  return (
    <section aria-label="Memory" className="flex min-h-0 flex-col gap-2">
      <AddressBar key={`${segment}:${offset}`} segment={segment} offset={offset} onGo={onGo} />
      <div className="min-h-0 overflow-auto rounded-lg bg-[#1C1C1C] px-3 py-2 font-mono text-[13px] leading-[1.75] shadow-[inset_0_0_0_1px_#262626]">
        {rows.map((row, r) => (
          <div key={r} className="flex items-center gap-3 whitespace-pre">
            <span className="text-[#6E6E66]">{hex((offset + r * 8) & 0xffff)}</span>
            <span className="flex gap-[6px]">
              {row.map((b, c) => {
                const i = r * 8 + c;
                if (edit === i)
                  return (
                    <input
                      key={c}
                      autoFocus
                      value={text}
                      maxLength={2}
                      aria-label={`New byte at offset ${hex((offset + i) & 0xffff)}`}
                      onChange={(e) => setText(e.target.value.toUpperCase())}
                      onBlur={() => commit(i)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commit(i);
                        if (e.key === 'Escape') setEdit(null);
                      }}
                      className="w-[2.2ch] bg-[#0D0D0D] text-center text-[#EAEAE6] outline-none ring-1 ring-[#FF5500]"
                    />
                  );
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={disabled}
                    title={`${hex(segment)}:${hex((offset + i) & 0xffff)} = ${hex(b, 2)}H. Click to change.`}
                    onClick={() => {
                      setText(hex(b, 2));
                      setEdit(i);
                    }}
                    className={`rounded-sm transition-colors duration-300 hover:bg-[#2A2A2A] ${changed.includes(i) ? 'bg-[rgba(255,85,0,.16)] text-[#FF7A3D]' : b === 0 ? 'text-[#5E5E58]' : 'text-[#D8D8D0]'}`}
                  >
                    {hex(b, 2)}
                  </button>
                );
              })}
            </span>
            <span className="hidden text-[#5E5E58] sm:inline">{row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '·')).join('')}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function AddressBar({ segment, offset, onGo }: { segment: number; offset: number; onGo(seg: number, off: number): void }) {
  const [addr, setAddr] = useState(`${hex(segment)}:${hex(offset)}`);
  const [bad, setBad] = useState(false);
  const go = () => {
    const m = addr.trim().split(':');
    const seg = m.length === 2 ? parseHex(m[0]) : segment;
    const off = parseHex(m[m.length - 1]);
    if (seg === null || off === null) return setBad(true);
    setBad(false);
    onGo(seg, off);
  };
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
    >
      <label htmlFor="mem-addr" className="text-[12px] text-[#8C8C84]">
        Address
      </label>
      <input
        id="mem-addr"
        value={addr}
        onChange={(e) => setAddr(e.target.value.toUpperCase())}
        spellCheck={false}
        aria-invalid={bad}
        className={`w-[118px] rounded-md bg-[#0D0D0D] px-2 py-1.5 font-mono text-[14px] text-[#EAEAE6] outline-none ring-1 ${bad ? 'ring-[#D62B1E]' : 'ring-[#2E2E2E] focus:ring-[#FF5500]'}`}
      />
      <button type="submit" className="rounded-full border border-[#3A3A3A] px-3 py-1.5 text-[13px] hover:border-[#8C8C84]">
        Go
      </button>
      <div className="ml-auto flex gap-1">
        <button type="button" aria-label="Previous 128 bytes" onClick={() => onGo(segment, (offset - 128) & 0xffff)} className="h-8 w-8 rounded-full border border-[#3A3A3A] text-[15px] hover:border-[#8C8C84]">
          ↑
        </button>
        <button type="button" aria-label="Next 128 bytes" onClick={() => onGo(segment, (offset + 128) & 0xffff)} className="h-8 w-8 rounded-full border border-[#3A3A3A] text-[15px] hover:border-[#8C8C84]">
          ↓
        </button>
      </div>
    </form>
  );
}
