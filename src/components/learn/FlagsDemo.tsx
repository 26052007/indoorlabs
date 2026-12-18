'use client';

import { useMemo, useState } from 'react';
import { assemble } from '@/emu/assembler';
import { CPU8086, AF, CF, OF, PF, SF, ZF, CS } from '@/emu/cpu';

const OPS = ['ADD', 'SUB', 'AND', 'OR', 'XOR', 'CMP'] as const;
type Op = (typeof OPS)[number];

const hex = (v: number, n: number) => v.toString(16).toUpperCase().padStart(n, '0');
const parse = (t: string, max: number): number | null => {
  const s = t.trim().replace(/h$/i, '');
  if (!/^[0-9a-f]{1,4}$/i.test(s)) return null;
  const v = parseInt(s, 16);
  return v <= max ? v : null;
};

/** Runs the real emulator: MOV, then the chosen instruction, and reads the flags back. */
function run(op: Op, bits: 8 | 16, a: number, b: number) {
  const reg = bits === 8 ? 'AL' : 'AX';
  const lit = (v: number) => `0${hex(v, bits / 4)}H`;
  const r = assemble(`MOV ${reg}, ${lit(a)}\n${op} ${reg}, ${lit(b)}\nINT 03H`);
  const cpu = new CPU8086();
  cpu.interruptHook = () => true;
  for (const c of r.chunks) cpu.load(c.segment, c.offset, c.bytes);
  cpu.sregs[CS] = r.entry.cs;
  cpu.ip = r.entry.ip;
  cpu.step();
  cpu.step();
  const f = cpu.getFlagsWord();
  return { result: bits === 8 ? cpu.regs[0] & 0xff : cpu.regs[0], flags: f };
}

const FLAGS = [
  { name: 'CF', bit: CF, title: 'Carry' },
  { name: 'PF', bit: PF, title: 'Parity' },
  { name: 'AF', bit: AF, title: 'Aux. carry' },
  { name: 'ZF', bit: ZF, title: 'Zero' },
  { name: 'SF', bit: SF, title: 'Sign' },
  { name: 'OF', bit: OF, title: 'Overflow' },
];

function explain(name: string, on: boolean, op: Op, bits: 8 | 16): string {
  const arith = op === 'ADD' || op === 'SUB' || op === 'CMP';
  const top = bits - 1;
  switch (name) {
    case 'CF':
      if (!arith) return 'Logic instructions always clear the carry flag.';
      return on ? (op === 'ADD' ? 'The unsigned sum did not fit: there was a carry out of the top bit.' : 'The second number was bigger, so a borrow was needed (unsigned result below zero).') : 'No carry or borrow out of the top bit.';
    case 'PF':
      return on ? 'The low 8 bits of the result contain an even number of 1s.' : 'The low 8 bits of the result contain an odd number of 1s.';
    case 'AF':
      if (!arith) return 'Not meaningful for logic instructions.';
      return on ? 'There was a carry (or borrow) between bit 3 and bit 4. BCD adjust instructions use this.' : 'No carry or borrow between bit 3 and bit 4.';
    case 'ZF':
      return on ? 'The result is exactly zero.' : 'The result is not zero.';
    case 'SF':
      return on ? `Bit ${top} of the result is 1, so it reads as negative when signed.` : `Bit ${top} of the result is 0, so it reads as positive when signed.`;
    default:
      if (!arith) return 'Logic instructions always clear the overflow flag.';
      return on ? 'The signed result does not fit: two numbers of the same sign gave a result of the other sign.' : 'The signed result fits.';
  }
}

export function FlagsDemo() {
  const [op, setOp] = useState<Op>('ADD');
  const [bits, setBits] = useState<8 | 16>(8);
  const [a, setA] = useState('F0');
  const [b, setB] = useState('20');
  const max = bits === 8 ? 0xff : 0xffff;
  const av = parse(a, max);
  const bv = parse(b, max);
  const out = useMemo(() => (av !== null && bv !== null ? run(op, bits, av, bv) : null), [op, bits, av, bv]);
  const signed = out ? (bits === 8 ? (out.result << 24) >> 24 : (out.result << 16) >> 16) : 0;

  return (
    <div className="rounded-[20px] bg-white p-6 lg:p-8">
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div role="radiogroup" aria-label="Instruction" className="flex flex-wrap gap-1.5">
          {OPS.map((o) => (
            <button key={o} type="button" role="radio" aria-checked={op === o} onClick={() => setOp(o)} className={`h-10 rounded-full px-4 font-mono text-[14px] font-semibold transition-colors ${op === o ? 'bg-[#0D0D0D] text-[#EAEAE6]' : 'border border-[#C9C9C0] hover:border-[#0D0D0D]'}`}>
              {o}
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Size" className="flex gap-1.5">
          {([8, 16] as const).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={bits === n}
              onClick={() => {
                setBits(n);
                setA(n === 8 ? 'F0' : 'F000');
                setB(n === 8 ? '20' : '2000');
              }}
              className={`h-10 rounded-full px-4 text-[14px] font-semibold transition-colors ${bits === n ? 'bg-[#FF5500]' : 'border border-[#C9C9C0] hover:border-[#0D0D0D]'}`}
            >
              {n}-bit
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid items-end gap-4 sm:grid-cols-[1fr_auto_1fr_auto_auto]">
        <Num id="fa" label={`${bits === 8 ? 'AL' : 'AX'} (first number, hex)`} value={a} onChange={setA} bad={av === null} />
        <span className="hidden pb-3 font-mono text-[22px] sm:block">{op === 'ADD' ? '+' : op === 'SUB' || op === 'CMP' ? '−' : op}</span>
        <Num id="fb" label="Second number, hex" value={b} onChange={setB} bad={bv === null} />
        <span className="hidden pb-3 font-mono text-[22px] sm:block">=</span>
        <div className="pb-1">
          <p className="text-[14px] text-[#55554F]">{op === 'CMP' ? 'Result (not stored)' : 'Result'}</p>
          <p className="font-mono text-[28px] font-semibold text-[#B83A00]" aria-live="polite">{out ? `${hex(out.result, bits / 4)}H` : '—'}</p>
        </div>
      </div>
      {out && (
        <p className="mt-1 font-mono text-[13px] text-[#55554F]">
          unsigned {out.result} · signed {signed}
        </p>
      )}

      {out ? (
        <ul className="mt-6 divide-y divide-[#E2E2DD] border-t border-[#E2E2DD]">
          {FLAGS.map((f) => {
            const on = (out.flags & f.bit) !== 0;
            return (
              <li key={f.name} className="flex items-start gap-4 py-3">
                <span className={`mt-0.5 grid h-9 w-12 shrink-0 place-items-center rounded-lg font-mono text-[14px] font-semibold ${on ? 'bg-[#FF5500]' : 'bg-[#E2E2DD] text-[#55554F]'}`}>{f.name}</span>
                <div>
                  <p className="text-[15px] font-semibold">{f.title} flag = {on ? 1 : 0}</p>
                  <p className="text-[14px] leading-snug text-[#55554F]">{explain(f.name, on, op, bits)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 text-[#B83A00]">Type up to {bits / 4} hex digits in each box.</p>
      )}
    </div>
  );
}

function Num({ id, label, value, onChange, bad }: { id: string; label: string; value: string; onChange(v: string): void; bad: boolean }) {
  return (
    <div>
      <label htmlFor={id} className="text-[14px] text-[#55554F]">{label}</label>
      <input
        id={id}
        value={value}
        maxLength={5}
        spellCheck={false}
        aria-invalid={bad}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className={`mt-1.5 block w-full rounded-xl bg-[#EAEAE6] px-4 py-3 font-mono text-[22px] outline-none ring-2 transition-shadow ${bad ? 'ring-[#D62B1E]' : 'ring-transparent focus:ring-[#FF5500]'}`}
      />
    </div>
  );
}
