'use client';

import { useEffect, useRef } from 'react';
import { ALL_EXPERIMENTS, type Program } from '@/content/experiments';

/** The lab-file index: every experiment from the manual, ready to load. */
export function LabPicker({ open, onClose, onPick, currentId, mode = 'pro' }: { open: boolean; onClose(): void; onPick(p: Program): void; currentId: string | null; mode?: 'pro' | 'kit' }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="lab-title"
      className="lab-dialog m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-hidden rounded-t-[24px] bg-[#EAEAE6] p-0 text-[#0D0D0D] backdrop:bg-black/60 sm:m-auto sm:max-h-[82dvh] sm:max-w-[760px] sm:rounded-[24px]"
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex items-start gap-4 border-b border-[#C9C9C0] px-5 pb-4 pt-5 sm:px-7 sm:pt-7">
          <div className="flex-1">
            <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-[#7E7E76]">MPIP lab manual</p>
            <h2 id="lab-title" className="mt-1 font-display text-[clamp(26px,5vw,36px)] font-extrabold leading-none tracking-[-0.04em]">
              Lab programs
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full border border-[#0D0D0D]/20 hover:bg-[#0D0D0D]/5">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-6 sm:px-7">
          {ALL_EXPERIMENTS.map((e) => ({ ...e, programs: e.programs.filter((p) => mode === 'kit' || !p.kitOnly) })).filter((e) => e.programs.length > 0).map((e) => (
            <section key={e.number} className="border-b border-[#C9C9C0] py-4 last:border-0">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-[13px] text-[#B83A00]">EXP {String(e.number).padStart(2, '0')}</span>
                <h3 className="text-[16px] font-semibold leading-snug">{e.title}</h3>
              </div>
              <ul className="mt-2 flex flex-col">
                {e.programs.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onPick(p)}
                      className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#0D0D0D] hover:text-[#EAEAE6] ${currentId === p.id ? 'bg-[#0D0D0D]/[.06]' : ''}`}
                    >
                      <span className="flex-1 text-[15px]">{p.title}</span>
                      {currentId === p.id && <span className="font-mono text-[11px] text-[#7E7E76] group-hover:text-[#A8A8A0]">OPEN</span>}
                      <span aria-hidden="true" className="text-[#B83A00] transition-transform group-hover:translate-x-1 group-hover:text-[#FF7A3D]">
                        →
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
