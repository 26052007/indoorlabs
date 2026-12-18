'use client';

import { useEffect, useState } from 'react';

/**
 * A quiet, frosted hint that appears when the reader has stopped scrolling for a while
 * and there is more page below. Any scroll, key or tap dismisses it. It is only for
 * pages that need scrolling to be read (Learn).
 */
export function ScrollNudge({ idleMs = 6000 }: { idleMs?: number }) {
  const [show, setShow] = useState(false);
  const [touch, setTouch] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTouch(window.matchMedia('(pointer: coarse)').matches);
    let timer = 0;
    const moreBelow = () => window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 160;
    const typing = () => !!document.activeElement?.matches('input, textarea, select, [contenteditable]');
    const arm = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!document.hidden && moreBelow() && !typing()) setShow(true);
        else arm(idleMs);
      }, ms);
    };
    const activity = () => {
      setShow(false);
      arm(idleMs);
    };
    // The first nudge waits a little longer, so it never competes with the intro animation.
    arm(idleMs + 4500);
    const events = ['scroll', 'wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, activity));
    };
  }, [idleMs]);

  return (
    <div aria-hidden="true" className={`nudge pointer-events-none fixed inset-x-0 bottom-[max(22px,env(safe-area-inset-bottom))] z-40 flex justify-center ${show ? 'nudge-in' : 'nudge-out'}`}>
      <div className="nudge-glass relative flex items-center gap-3.5 overflow-hidden rounded-full border border-white/25 bg-[#0D0D0D]/80 py-2.5 pl-3.5 pr-5 text-[#F4F4F0] shadow-[0_18px_50px_-14px_rgba(0,0,0,.55),inset_0_1px_0_rgba(255,255,255,.28)] backdrop-blur-xl">
        <span className="nudge-glow absolute -left-6 top-1/2 h-16 w-16 -translate-y-1/2 rounded-full" />
        {/* a tiny scroll wheel: the dot travels down the track */}
        <span className="relative grid h-10 w-[26px] place-items-start justify-center rounded-full border border-white/55 pt-2">
          <span className="nudge-dot block h-[7px] w-[3px] rounded-full bg-[#FF7A3D]" />
        </span>
        <span className="relative text-[15px] font-semibold tracking-[-0.01em]">{touch ? 'Swipe up to continue' : 'Scroll to continue'}</span>
        <span className="relative ml-1 flex flex-col items-center gap-[3px] text-[#FF7A3D]">
          {[0, 1, 2].map((i) => (
            <svg key={i} className="nudge-chev" style={{ animationDelay: `${i * 0.2}s` }} width="14" height="8" viewBox="0 0 14 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1.5 1.5 7 6.5l5.5-5" />
            </svg>
          ))}
        </span>
      </div>
    </div>
  );
}
