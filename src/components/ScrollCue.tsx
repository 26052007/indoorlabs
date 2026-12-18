'use client';

import { useId } from 'react';

const ARROW = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4v16M5.5 13.5 12 20l6.5-6.5" />
  </svg>
);

/**
 * "Scroll down" cue. `ring` is the round button with slowly turning text that sits beside
 * the kit on wide screens; `pill` is the compact version for narrower ones.
 */
export function ScrollCue({ href, variant, visible = true }: { href: string; variant: 'ring' | 'pill'; visible?: boolean }) {
  const id = useId().replace(/:/g, '');
  const state = visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0';

  if (variant === 'pill') {
    return (
      <a
        href={href}
        aria-hidden={!visible}
        tabIndex={visible ? 0 : -1}
        className={`flex h-11 items-center gap-2 rounded-full border border-[#0D0D0D] bg-[#EAEAE6]/70 px-5 text-[14px] font-semibold backdrop-blur transition-[opacity,transform,background-color,color] duration-700 hover:bg-[#0D0D0D] hover:text-[#EAEAE6] ${state}`}
      >
        Scroll down
        <span className="cue-bob">{ARROW}</span>
      </a>
    );
  }

  return (
    <a
      href={href}
      aria-label="Scroll down"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`group relative grid h-[104px] w-[104px] place-items-center transition-[opacity,transform] duration-700 ${state}`}
    >
      <svg viewBox="0 0 104 104" className="cue-spin absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <path id={`ring-${id}`} d="M52 52m-38 0a38 38 0 1 1 76 0a38 38 0 1 1-76 0" />
        </defs>
        <text fontFamily="var(--font-mono)" fontSize="10" fontWeight="600" fill="#0D0D0D">
          <textPath href={`#ring-${id}`} textLength="236" lengthAdjust="spacing">
            SCROLL DOWN · SCROLL DOWN ·{' '}
          </textPath>
        </text>
      </svg>
      <span className="relative grid h-[52px] w-[52px] place-items-center rounded-full bg-[#0D0D0D] text-[#EAEAE6] transition-colors duration-300 group-hover:bg-[#FF5500] group-hover:text-[#0D0D0D]">
        <span className="cue-ping absolute inset-0 rounded-full" aria-hidden="true" />
        <span className="cue-bob relative">{ARROW}</span>
      </span>
    </a>
  );
}
