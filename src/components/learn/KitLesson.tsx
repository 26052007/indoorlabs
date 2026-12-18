'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { KitBoard } from '../kit/KitBoard';
import { KitLcd } from '../kit/KitLcd';
import { keyDelay, newKit, plainScreen, press, pressAll, sleep, toKeys } from '../kit/kitScript';
import { LESSON_PRO_SOURCE, LESSON_STEPS } from '@/content/lesson';
import type { KitScreen } from '@/emu/monitor';

const PRO_KEY = 'indoorlabs.pro.v1';

/**
 * Drives a real kit monitor from the reader's scroll position. When a step
 * becomes the active one, everything before it is replayed instantly, and the
 * keys of that step are typed one by one.
 */
function useLessonKit(active: number): KitScreen | null {
  const [screen, setScreen] = useState<KitScreen | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const kit = await newKit();
      if (!alive) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      pressAll(kit, LESSON_STEPS.slice(0, active).flatMap((s) => toKeys(s.keys)));
      setScreen(kit.screen());
      const keys = toKeys(LESSON_STEPS[active].keys);
      if (reduced) {
        pressAll(kit, keys);
        setScreen(kit.screen());
        return;
      }
      for (const k of keys) {
        await sleep(keyDelay(k, 70, 420));
        if (!alive) return;
        press(kit, k);
        setScreen(kit.screen());
      }
    })();
    return () => {
      alive = false;
    };
  }, [active]);
  return screen;
}

export function KitLesson() {
  const [active, setActive] = useState(0);
  const screen = useLessonKit(active);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const router = useRouter();

  useEffect(() => {
    const seen = new Map<Element, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target, e.isIntersecting);
        // The card nearest the reading line wins when several are on screen.
        const hit = cards.current.findIndex((c) => c && seen.get(c));
        if (hit >= 0) setActive(hit);
      },
      { rootMargin: '-42% 0px -42% 0px' },
    );
    cards.current.forEach((c) => c && io.observe(c));
    return () => io.disconnect();
  }, []);

  const openInPro = () => {
    try {
      localStorage.setItem(PRO_KEY, JSON.stringify({ name: 'add-two-numbers.asm', source: LESSON_PRO_SOURCE, inputs: [], programId: null }));
    } catch {
      /* storage blocked: Pro opens with its sample */
    }
    router.push('/pro');
  };

  const fallback = screen ?? plainScreen(['ET-86LCD', '>'], { row: 1, col: 1 });

  return (
    <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* The kit stays in view while the steps scroll past. */}
      <div className="sticky top-[62px] z-10 -mx-5 self-start bg-[#EAEAE6] px-5 pb-3 pt-2 lg:top-[88px] lg:mx-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="hidden lg:block">
          <KitBoard screen={fallback} onReset={() => undefined} onStep={() => undefined} focused={false} />
        </div>
        <div className="rounded-[14px] bg-[#0F3D20] p-2.5 shadow-[0_10px_24px_-12px_rgba(0,0,0,.5)] lg:hidden">
          <div className="rounded-lg bg-[#0A2A15] p-1.5">
            <KitLcd screen={fallback} className="text-[clamp(15px,5.1vw,26px)]" />
          </div>
        </div>
        <p className="mt-3 hidden font-mono text-[12px] text-[#55554F] lg:block">
          Step {active + 1} of {LESSON_STEPS.length}. This is the real kit monitor, driven by your scrolling.
        </p>
        <p className="mt-2 font-mono text-[11px] text-[#55554F] lg:hidden">
          Step {active + 1} of {LESSON_STEPS.length}
        </p>
      </div>

      <ol className="mt-6 lg:mt-0">
        {LESSON_STEPS.map((s, i) => (
          <li
            key={s.id}
            ref={(el) => {
              cards.current[i] = el;
            }}
            aria-current={i === active ? 'step' : undefined}
            className="flex min-h-[62vh] items-center py-6 lg:min-h-[78vh]"
          >
            <div className={`w-full rounded-[20px] p-6 transition-[background-color,opacity,box-shadow] duration-500 lg:p-8 ${i === active ? 'bg-white opacity-100 shadow-[0_24px_50px_-30px_rgba(0,0,0,.45)]' : 'bg-white/50 opacity-55'}`}>
              <p className="font-mono text-[12px] text-[#B83A00]">STEP {String(i + 1).padStart(2, '0')}</p>
              <h3 className="mt-2 font-display text-[clamp(26px,2.6vw,36px)] font-extrabold leading-[1] tracking-[-0.035em]">{s.title}</h3>
              {s.typed && (
                <p className="mt-4 inline-flex items-center gap-3 rounded-lg bg-[#0D0D0D] px-4 py-2.5 font-mono text-[15px] text-[#EAEAE6]">
                  <span className="text-[11px] uppercase tracking-[0.1em] text-[#8C8C84]">Type</span>
                  {s.typed}
                </p>
              )}
              <p className="mt-4 text-[16.5px] leading-relaxed text-[#3A3A36]">{s.text}</p>
              {s.id === 'yours' && (
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link href="/kit" className="rounded-full bg-[#FF5500] px-6 py-3 font-bold text-[#0D0D0D] transition-colors hover:bg-[#FF6A1F]">
                    Open the kit
                  </Link>
                  <button type="button" onClick={openInPro} className="rounded-full border border-[#0D0D0D] px-6 py-3 font-semibold transition-colors hover:bg-[#0D0D0D] hover:text-[#EAEAE6]">
                    Same program in Pro Mode
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
