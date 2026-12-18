'use client';

import { useState } from 'react';

const hex = (v: number, n: number) => v.toString(16).toUpperCase().padStart(n, '0');

function parse(t: string): number | null {
  const s = t.trim().replace(/h$/i, '');
  return /^[0-9a-f]{1,4}$/i.test(s) ? parseInt(s, 16) : null;
}

/** BIU: physical address = segment × 10H + offset, with the 20-bit result drawn out. */
export function AddressDemo() {
  const [seg, setSeg] = useState('2000');
  const [off, setOff] = useState('1000');
  const s = parse(seg);
  const o = parse(off);
  const ok = s !== null && o !== null;
  const raw = ok ? s * 16 + o : 0;
  const phys = raw & 0xfffff;
  const wrapped = ok && raw > 0xfffff;
  // A different pair that reaches the same address, to show that addresses overlap.
  const altSeg = ok ? ((phys >> 4) - 0x100 + 0x10000) & 0xffff : 0;
  const altOff = ok ? (phys - altSeg * 16) & 0xffff : 0;
  const altOk = ok && altSeg * 16 + altOff === phys && (altSeg !== s || altOff !== o);

  return (
    <div className="rounded-[20px] bg-white p-6 lg:p-8">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field id="seg" label="Segment register (CS, DS, SS or ES)" value={seg} onChange={setSeg} invalid={s === null} />
        <Field id="off" label="Offset (IP, SI, BX …)" value={off} onChange={setOff} invalid={o === null} />
      </div>
      <div className="mt-8 font-mono text-[15px] leading-loose" aria-live="polite">
        {ok ? (
          <>
            <Row label="Segment × 10H" value={`${hex(s, 4)}0`} note="shift left by 4 bits" />
            <Row label="+ Offset" value={hex(o, 5)} />
            <div className="my-1 border-t-2 border-[#0D0D0D]" />
            <Row label="Physical address" value={hex(phys, 5)} accent />
          </>
        ) : (
          <p className="text-[#B83A00]">Type up to four hex digits in each box.</p>
        )}
      </div>
      {ok && (
        <>
          <div className="mt-6" aria-hidden="true">
            <div className="mb-1.5 flex justify-between font-mono text-[11px] text-[#55554F]">
              <span>A19</span>
              <span>A0</span>
            </div>
            <div className="flex gap-[3px]">
              {Array.from({ length: 20 }, (_, i) => {
                const bit = 19 - i;
                return (
                  <span key={bit} className={`grid h-8 flex-1 place-items-center rounded-[3px] font-mono text-[11px] ${phys & (1 << bit) ? 'bg-[#0D0D0D] text-[#EAEAE6]' : 'bg-[#E2E2DD] text-[#8C8C84]'}`}>
                    {phys & (1 << bit) ? 1 : 0}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="mt-5 space-y-2 text-[15px] leading-relaxed text-[#3A3A36]">
            {wrapped && <p><b>Wrapped around:</b> the sum went past 20 bits, and the 8086 simply drops the extra bit (this is why FFFF:0010 is address 00000).</p>}
            {altOk && <p>The same byte can be reached by other pairs too, for example <b className="font-mono">{hex(altSeg, 4)}:{hex(altOff, 4)}</b>. Segments overlap every 16 bytes.</p>}
          </div>
        </>
      )}
    </div>
  );
}

function Field({ id, label, value, onChange, invalid }: { id: string; label: string; value: string; onChange(v: string): void; invalid: boolean }) {
  return (
    <div>
      <label htmlFor={id} className="text-[14px] text-[#55554F]">{label}</label>
      <input
        id={id}
        value={value}
        maxLength={5}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        aria-invalid={invalid}
        className={`mt-1.5 block w-full rounded-xl bg-[#EAEAE6] px-4 py-3 font-mono text-[22px] outline-none ring-2 transition-shadow ${invalid ? 'ring-[#D62B1E]' : 'ring-transparent focus:ring-[#FF5500]'}`}
      />
    </div>
  );
}

function Row({ label, value, note, accent }: { label: string; value: string; note?: string; accent?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6">
      <span className="text-[#55554F]">{label}{note && <span className="ml-3 text-[12px] text-[#8C8C84]">{note}</span>}</span>
      <span className={`text-[26px] font-semibold tracking-wider ${accent ? 'text-[#B83A00]' : ''}`}>{value}H</span>
    </div>
  );
}
