'use client';

import { useState } from 'react';

const hex = (v: number) => v.toString(16).toUpperCase().padStart(2, '0');

const MODE_BITS = [
  { bit: 7, name: 'D7', label: 'Mode set', on: '1 = mode set', off: '0 = bit set/reset' },
  { bit: 6, name: 'D6', label: 'Group A mode (high)', on: '1', off: '0' },
  { bit: 5, name: 'D5', label: 'Group A mode (low)', on: '1', off: '0' },
  { bit: 4, name: 'D4', label: 'Port A', on: 'input', off: 'output' },
  { bit: 3, name: 'D3', label: 'Port C upper', on: 'input', off: 'output' },
  { bit: 2, name: 'D2', label: 'Group B mode', on: 'mode 1', off: 'mode 0' },
  { bit: 1, name: 'D1', label: 'Port B', on: 'input', off: 'output' },
  { bit: 0, name: 'D0', label: 'Port C lower', on: 'input', off: 'output' },
];

/** Build an 8255 control word by flipping bits, and see what it means for the three ports. */
export function PpiDemo() {
  const [w, setW] = useState(0x90);
  const mode = (w >> 5) & 3;
  const set = (w & 0x80) !== 0;
  const dir = (bit: number) => ((w & (1 << bit)) !== 0 ? 'input' : 'output');
  const groupA = mode === 0 ? 'mode 0' : mode === 1 ? 'mode 1' : 'mode 2';

  return (
    <div className="rounded-[20px] bg-white p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Control word bits">
          {MODE_BITS.map((b) => {
            const on = (w & (1 << b.bit)) !== 0;
            return (
              <button
                key={b.bit}
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`${b.name}: ${b.label}`}
                onClick={() => setW(w ^ (1 << b.bit))}
                className={`flex h-[72px] w-[54px] flex-col items-center justify-between rounded-xl py-2 font-mono transition-colors sm:w-[60px] ${on ? 'bg-[#0D0D0D] text-[#EAEAE6]' : 'bg-[#E2E2DD]'}`}
              >
                <span className="text-[11px] opacity-70">{b.name}</span>
                <span className="text-[24px] font-semibold">{on ? 1 : 0}</span>
              </button>
            );
          })}
        </div>
        <div className="text-right">
          <p className="text-[14px] text-[#55554F]">Control word</p>
          <p className="font-mono text-[34px] font-semibold text-[#B83A00]" aria-live="polite">{hex(w)}H</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[0x80, 0x82, 0x90, 0x92, 0x9b].map((p) => (
          <button key={p} type="button" onClick={() => setW(p)} className="rounded-full border border-[#C9C9C0] px-3.5 py-1.5 font-mono text-[13px] hover:border-[#0D0D0D]">
            {hex(p)}H
          </button>
        ))}
        <span className="self-center text-[13px] text-[#55554F]">common words</span>
      </div>

      {set ? (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <Port name="Port A" addr="8801H" dir={dir(4)} note={`Group A is in ${groupA}`} />
            <Port name="Port B" addr="8803H" dir={dir(1)} note={`Group B is in ${w & 4 ? 'mode 1' : 'mode 0'}`} />
            <Port name="Port C" addr="8805H" dir={`upper ${dir(3)}, lower ${dir(0)}`} note="PC7 to PC4 and PC3 to PC0 are set separately" />
          </div>
          <p className="mt-4 text-[15px] leading-relaxed text-[#3A3A36]">
            Load it with <code className="rounded bg-[#EAEAE6] px-1.5 font-mono text-[14px]">MOV DX, 8807H</code>, <code className="rounded bg-[#EAEAE6] px-1.5 font-mono text-[14px]">MOV AL, {hex(w)}H</code>, <code className="rounded bg-[#EAEAE6] px-1.5 font-mono text-[14px]">OUT DX, AL</code>.
            {mode !== 0 || (w & 4) !== 0 ? ' The kit simulator runs the ports in mode 0 only; modes 1 and 2 need handshake lines it does not have.' : ''}
          </p>
        </>
      ) : (
        <p className="mt-6 text-[15px] leading-relaxed text-[#3A3A36]">
          Bit 7 is 0, so this is a <b>bit set/reset</b> command, not a mode word. It changes one bit of port C: bits D3 to D1 pick PC{(w >> 1) & 7}, and D0 = {w & 1} means <b>{w & 1 ? 'set' : 'clear'}</b> it. Other bits of port C are untouched.
        </p>
      )}
    </div>
  );
}

function Port({ name, addr, dir, note }: { name: string; addr: string; dir: string; note: string }) {
  return (
    <div className="rounded-xl bg-[#EAEAE6] p-4">
      <p className="font-mono text-[12px] text-[#55554F]">{name} · {addr}</p>
      <p className="mt-1 text-[20px] font-semibold capitalize">{dir}</p>
      <p className="mt-1 text-[13px] leading-snug text-[#55554F]">{note}</p>
    </div>
  );
}
