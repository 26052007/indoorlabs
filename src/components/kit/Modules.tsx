'use client';

import type { IoView, ModuleId } from '@/emu/ppi';
import { KEYPAD_KEYS } from '@/emu/ppi';

interface Props {
  io: IoView;
  onModule(m: ModuleId): void;
  onKey(code: number, down: boolean): void;
  onSwitches(v: number): void;
  onTap(): void;
}

const h2 = (v: number) => v.toString(16).toUpperCase().padStart(2, '0');

/** The boards you can plug into J1 (8255-I): the ET-KB keypad, or eight switches and eight LEDs. */
export function Modules({ io, onModule, onKey, onSwitches, onTap }: Props) {
  return (
    <section className="rounded-[18px] border border-[#242424] bg-[#141414] p-5" aria-label="Boards on the 8255">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6E6E66]">Boards on J1 · 8255-I</p>
        <span className="font-mono text-[11px] text-[#6E6E66]">CTRL {h2(io.control)}H</span>
      </div>
      <div className="mt-3 flex gap-1.5" role="tablist" aria-label="Choose a board">
        {([['keypad', 'ET-KB keypad'], ['leds', 'LEDs & switches']] as [ModuleId, string][]).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={io.module === id}
            type="button"
            onClick={() => onModule(id)}
            className={`h-10 flex-1 rounded-full text-[13px] transition-colors ${io.module === id ? 'bg-[#EAEAE6] font-bold text-[#0D0D0D]' : 'border border-[#3A3A3A] text-[#EAEAE6]'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {io.module === 'keypad' ? (
        <div className="mt-4">
          <div className="grid grid-cols-8 gap-1.5 select-none" role="group" aria-label="Keypad keys, labelled with their key code in hex">
            {Array.from({ length: KEYPAD_KEYS }, (_, code) => {
              const down = io.keys.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  aria-label={`Key ${h2(code)}`}
                  aria-pressed={down}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTap();
                    onKey(code, true);
                  }}
                  onPointerUp={() => onKey(code, false)}
                  onPointerCancel={() => onKey(code, false)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
                      e.preventDefault();
                      onKey(code, true);
                    }
                  }}
                  onKeyUp={(e) => (e.key === 'Enter' || e.key === ' ') && onKey(code, false)}
                  className={`kit-key h-11 rounded-md font-mono text-[13px] font-semibold ${down ? 'translate-y-[2px] bg-[#FF5500] text-[#0D0D0D]' : 'bg-[#EAEAE6] text-[#0D0D0D]'}`}
                  style={down ? { boxShadow: '0 1px 0 #000' } : undefined}
                >
                  {h2(code)}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-[#8C8C84]">
            Hold a key down while the scan program runs. Rows are driven by PC0 to PC2 and the columns are read on PA0 to PA7. Key codes follow the row and column of the matrix.
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <div>
            <p className="mb-2 font-mono text-[11px] text-[#8C8C84]">LEDs on port B (PB7 … PB0)</p>
            <div className="flex gap-2" role="img" aria-label={`LEDs show ${h2(io.leds)} hex`}>
              {[7, 6, 5, 4, 3, 2, 1, 0].map((b) => (
                <i key={b} className={`block h-6 flex-1 rounded-full transition-all duration-150 ${io.leds & (1 << b) ? 'bg-[#FF3B2B] shadow-[0_0_12px_#FF3B2B]' : 'bg-[#2A1512]'}`} />
              ))}
            </div>
            <p className="mt-1.5 text-right font-mono text-[12px] text-[#8C8C84]">{h2(io.leds)}H</p>
          </div>
          <div>
            <p className="mb-2 font-mono text-[11px] text-[#8C8C84]">Switches on port A (PA7 … PA0)</p>
            <div className="flex gap-2">
              {[7, 6, 5, 4, 3, 2, 1, 0].map((b) => {
                const on = (io.switches & (1 << b)) !== 0;
                return (
                  <button
                    key={b}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`Switch D${b}`}
                    onClick={() => {
                      onTap();
                      onSwitches(io.switches ^ (1 << b));
                    }}
                    className="flex h-14 flex-1 flex-col items-center justify-between rounded-md bg-[#1E5BD6] p-1.5"
                  >
                    <span className={`block h-6 w-full rounded-sm bg-white transition-transform duration-100 ${on ? '-translate-y-0' : 'translate-y-[18px]'}`} />
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-right font-mono text-[12px] text-[#8C8C84]">{h2(io.switches)}H</p>
          </div>
        </div>
      )}
    </section>
  );
}
