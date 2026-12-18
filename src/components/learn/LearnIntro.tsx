'use client';

import { useEffect, useState } from 'react';
import { KitBoard } from '../kit/KitBoard';
import { plainScreen } from '../kit/kitScript';
import { loadSoundPref, playKey } from '@/audio/keysound';

const SEEN_KEY = 'indoorlabs.learn.seen';

/** The orange pill preloader: 0 to 100%, with a soft tick every 10% when sound is on. */
function Loader({ onDone }: { onDone(): void }) {
  const [pct, setPct] = useState(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const sound = loadSoundPref();
    const t0 = performance.now();
    const dur = 1900;
    let raf = 0;
    let ticks = 0;
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const v = Math.round(e * 100);
      setPct(v);
      if (sound && Math.floor(v / 10) > ticks) {
        ticks = Math.floor(v / 10);
        playKey('key', 0.3);
      }
      if (t < 1) raf = requestAnimationFrame(frame);
      else {
        setLeaving(true);
        setTimeout(onDone, 650);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  return (
    <div role="progressbar" aria-label="Loading the kit" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={`fixed inset-0 z-50 grid place-items-center bg-[#EAEAE6] transition-opacity duration-[650ms] ${leaving ? 'opacity-0' : 'opacity-100'}`}>
      <div className="flex w-[min(520px,82vw)] flex-col gap-5">
        <div className="flex items-end justify-between font-display font-extrabold tracking-[-0.03em]">
          <span className="text-[clamp(22px,3vw,30px)]">INDOORLABS</span>
          <span className="font-mono text-[15px] font-normal tabular-nums text-[#55554F]">{pct}%</span>
        </div>
        <div className="h-[26px] rounded-full bg-[#DADAD3] p-[4px] shadow-[inset_0_2px_5px_rgba(0,0,0,.22)]">
          <div className="h-full min-w-[18px] rounded-full bg-[#FF5500] shadow-[0_0_14px_rgba(255,85,0,.55)]" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
        <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">Powering up the learning kit</p>
      </div>
    </div>
  );
}

/**
 * The first screen of Learn: a pill preloader, then the camera pulls back from the
 * CPU to the whole board, with the word LEARN rising behind it. Skipped on repeat
 * visits in a session, and when motion is reduced.
 */
export function LearnIntro() {
  // 'loading' shows the preloader, 'go' runs the zoom, 'idle' is the settled page.
  const [phase, setPhase] = useState<'loading' | 'go'>('loading');

  useEffect(() => {
    const skip = window.matchMedia('(prefers-reduced-motion: reduce)').matches || sessionStorage.getItem(SEEN_KEY) === '1';
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (skip) setPhase('go');
  }, []);

  useEffect(() => {
    if (phase !== 'loading') return;
    // Hold the page still while it "loads".
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = prev;
    };
  }, [phase]);

  const done = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode: the intro just plays again next time */
    }
    setPhase('go');
  };
  const go = phase === 'go';

  return (
    <section id="top" className="relative flex min-h-[calc(100dvh-62px)] flex-col items-center justify-center overflow-hidden px-5 pb-8 pt-6 lg:px-8">
      {phase === 'loading' && <Loader onDone={done} />}
      <p aria-hidden="true" data-go={go} className="learn-word pointer-events-none absolute inset-x-0 top-[6%] select-none text-center font-display text-[clamp(120px,27vw,420px)] font-extrabold leading-[.8] tracking-[-0.06em] text-[#DCDCD5]">
        LEARN
      </p>
      <div data-go={go} className="learn-zoom relative z-10 w-full max-w-[920px]">
        <KitBoard screen={plainScreen(['ET-86LCD', '>'], { row: 1, col: 1 })} onReset={() => undefined} onStep={() => undefined} focused={false} />
      </div>
      <div data-go={go} className="learn-fade relative z-10 mt-8 flex max-w-[760px] flex-col items-center gap-5 text-center">
        <h1 className="font-display text-[clamp(30px,4.4vw,58px)] font-extrabold leading-[.95] tracking-[-0.045em]">
          Learn the 8086 <span className="text-[#B83A00]">by poking it.</span>
        </h1>
        <p className="max-w-[560px] text-[17px] leading-relaxed text-[#3A3A36]">Take the kit apart, then add two numbers on it, one key at a time. Just scroll.</p>
        <a href="#layers" className="scroll-cue flex items-center gap-2 rounded-full border border-[#0D0D0D] px-5 py-2.5 text-[14px] font-semibold transition-colors hover:bg-[#0D0D0D] hover:text-[#EAEAE6]">
          Scroll down
          <svg className="scroll-cue-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4v16M5 13l7 7 7-7" />
          </svg>
        </a>
      </div>
    </section>
  );
}
