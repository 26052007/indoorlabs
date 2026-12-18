'use client';

import { useState } from 'react';
import { HeroBoard } from './HeroBoard';

/** The hero board plus a "scroll down" cue that appears once the typing has finished. */
export function HeroStage() {
  const [done, setDone] = useState(false);
  return (
    <>
      <HeroBoard onDone={() => setDone(true)} />
      <div className="mt-6 flex h-12 justify-center">
        <a
          href="#modes"
          aria-hidden={!done}
          tabIndex={done ? 0 : -1}
          className={`scroll-cue flex items-center gap-2 rounded-full border border-[#0D0D0D] px-5 py-2.5 text-[14px] font-semibold transition-[opacity,transform,background-color,color] duration-700 hover:bg-[#0D0D0D] hover:text-[#EAEAE6] ${done ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'}`}
        >
          Scroll down
          <svg className="scroll-cue-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4v16M5 13l7 7 7-7" />
          </svg>
        </a>
      </div>
    </>
  );
}
