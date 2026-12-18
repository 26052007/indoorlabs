'use client';

import { useRouter } from 'next/navigation';
import { ALL_EXPERIMENTS, type Program } from '@/content/experiments';
import { assemble } from '@/emu/assembler';
import { KIT_HANDOFF_KEY } from '../kit/useKit';

const PRO_KEY = 'indoorlabs.pro.v1';

export function ExperimentList() {
  const router = useRouter();

  const openInPro = (p: Program) => {
    try {
      localStorage.setItem(PRO_KEY, JSON.stringify({ name: `${p.id}.asm`, source: p.code, inputs: p.inputs, programId: p.id }));
    } catch {
      /* storage blocked: Pro opens with its sample */
    }
    router.push('/pro');
  };

  const openOnKit = (p: Program) => {
    const r = assemble(p.code);
    if (r.ok) {
      const chunks = [...r.chunks, ...p.inputs].map((c) => ({ segment: c.segment, offset: c.offset, bytes: c.bytes }));
      try {
        sessionStorage.setItem(KIT_HANDOFF_KEY, JSON.stringify({ chunks, cs: r.entry.cs, ip: r.entry.ip }));
      } catch {
        /* the kit opens empty */
      }
    }
    router.push('/kit');
  };

  return (
    <div>
      {ALL_EXPERIMENTS.map((e) => {
        const first = e.programs[0];
        return (
          <div key={e.number} className="group flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#2A2A2A] py-5">
            <span className="w-14 font-mono text-[13px] text-[#FF7A3D]">EXP {e.number}</span>
            <div className="min-w-[260px] flex-1">
              <p className="text-[19px] font-semibold leading-snug">{e.title}</p>
              <p className="mt-1 text-[14px] text-[#8C8C84]">
                {e.programs.length} program{e.programs.length === 1 ? '' : 's'}
              </p>
            </div>
            {!first.kitOnly && (
            <button type="button" onClick={() => openInPro(first)} className="rounded-full border border-[#3A3A3A] px-4 py-2.5 text-[14px] transition-colors hover:border-[#8C8C84]">
              Load in Pro
            </button>
            )}
            <button type="button" onClick={() => openOnKit(first)} className="rounded-full bg-[#EAEAE6] px-4 py-2.5 text-[14px] font-semibold text-[#0D0D0D] transition-colors hover:bg-white">
              Practice on kit
            </button>
          </div>
        );
      })}
    </div>
  );
}
