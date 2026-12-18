'use client';

import { useEffect, useRef, useState } from 'react';
import { KitLcd } from '../kit/KitLcd';
import { plainScreen } from '../kit/kitScript';

/** Top to bottom, as they sit in the real kit. */
const LAYERS = [
  { n: '01', title: 'Display and keys', text: 'The 20×4 LCD shows everything the monitor says. The two red keys are RESET and STEP.' },
  { n: '02', title: 'CPU and support chips', text: 'The 8086 does the thinking. Next to it are the two 8255s that give you I/O lines, plus the 8253 timer, the 8259 interrupt controller and the 8251 serial chip.' },
  { n: '03', title: 'Headers and power', text: 'The 26-pin headers are where boards plug in, like the keypad on J1. Power comes in at the corner.' },
  { n: '04', title: 'The circuit board', text: 'Green board with copper tracks. The address, data and control lines of the 8086 run across it to every chip.' },
  { n: '05', title: 'Wooden enclosure', text: 'Holds it all together and keeps it safe on a busy lab bench.' },
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

const CHIPS: [string, string][] = [
  ['left-[6%] top-[42%] h-[10%] w-[27%]', '8086'],
  ['left-[6%] top-[57%] h-[9%] w-[27%]', '8087'],
  ['left-[38%] top-[42%] h-[9%] w-[18%]', '8255-I'],
  ['left-[38%] top-[56%] h-[9%] w-[18%]', '8255-II'],
  ['left-[60%] top-[42%] h-[7.5%] w-[14%]', '8253'],
  ['left-[60%] top-[54%] h-[7.5%] w-[14%]', '8259'],
  ['left-[60%] top-[66%] h-[7.5%] w-[14%]', '8251'],
];

/**
 * The kit comes apart as you scroll. Scroll progress is written to a CSS
 * variable (no re-render per frame), and the layers translate along Z with it.
 */
export function Exploded() {
  const section = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const update = () => {
      raf = 0;
      const s = section.current;
      const el = scene.current;
      if (!s || !el) return;
      const rect = s.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const p = reduced ? 1 : clamp(-rect.top / Math.max(1, total));
      el.style.setProperty('--e', ease(clamp(p / 0.4)).toFixed(4));
      // After it has come apart, walk through the layers one at a time.
      setActive(p < 0.4 ? -1 : Math.min(LAYERS.length - 1, Math.floor((p - 0.4) / 0.12)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const dim = (i: number) => (active < 0 || active === i ? 1 : 0.28);
  const ring = (i: number) => (active === i ? 'outline outline-[0.5cqw] outline-offset-[0.2cqw] outline-[#FF5500]' : '');

  return (
    <section ref={section} id="layers" aria-label="The kit, taken apart" className="relative h-[330vh]">
      <div className="sticky top-[62px] flex h-[calc(100dvh-62px)] flex-col gap-2 py-4 lg:flex-row lg:items-center lg:gap-12 lg:py-8">
        <div className="lg:w-[38%] lg:shrink-0">
          <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">Scroll to take it apart</p>
          <h2 className="mt-2 font-display text-[clamp(32px,4.6vw,64px)] font-extrabold leading-[.95] tracking-[-0.045em]">
            Five layers.
            <br />
            <span className="text-[#B83A00]">One real kit.</span>
          </h2>
          <ol className="mt-5 hidden border-t border-[#C9C9C0] lg:block">
            {LAYERS.map((l, i) => (
              <li key={l.n} className="border-b border-[#C9C9C0] py-3">
                <div className={`flex gap-4 text-[17px] transition-colors ${active === i ? 'text-[#0D0D0D]' : 'text-[#6E6E66]'}`}>
                  <span className={`pt-0.5 font-mono text-[13px] ${active === i ? 'text-[#B83A00]' : ''}`}>{l.n}</span>
                  <span className={active === i ? 'font-semibold' : ''}>{l.title}</span>
                </div>
                <p className={`overflow-hidden pl-[34px] text-[14.5px] leading-relaxed text-[#3A3A36] transition-[max-height,opacity,margin] duration-500 ${active === i ? 'mt-2 max-h-40 opacity-100' : 'max-h-0 opacity-0'}`}>{l.text}</p>
              </li>
            ))}
          </ol>
          {/* Phones: just the current layer */}
          <div className="mt-3 min-h-[84px] lg:hidden" aria-live="polite">
            {active >= 0 ? (
              <>
                <p className="text-[16px] font-semibold">
                  <span className="mr-2 font-mono text-[13px] text-[#B83A00]">{LAYERS[active].n}</span>
                  {LAYERS[active].title}
                </p>
                <p className="mt-1 text-[14px] leading-snug text-[#3A3A36]">{LAYERS[active].text}</p>
              </>
            ) : (
              <p className="text-[14px] text-[#55554F]">Keep scrolling and the kit comes apart.</p>
            )}
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center" aria-hidden="true">
          <div ref={scene} className="xv-scene @container w-[min(94%,700px)]" style={{ ['--e' as string]: 0 }}>
            <div className="xv-stack relative aspect-[16/10] w-full">
              {/* 01 display and keys */}
              <div className="xv-layer" style={{ ['--k' as string]: 4, opacity: dim(0) }}>
                <div className={`absolute left-[26%] top-[5%] w-[49%] rounded-[0.8cqw] bg-[#0F3D20] p-[1.1cqw] shadow-[0_0.6cqw_1.4cqw_rgba(0,0,0,.35)] ${ring(0)}`}>
                  <div className="rounded-[0.5cqw] bg-[#0A2A15] p-[0.7cqw]">
                    <KitLcd screen={plainScreen(['ET-86LCD', '>'])} className="text-[2.7cqw]" />
                  </div>
                </div>
                {[81, 90].map((x) => (
                  <span key={x} className="absolute top-[6%] h-[7cqw] w-[7cqw] rounded-[1cqw] bg-[#D62B1E] shadow-[0_0.7cqw_0_#7C130B]" style={{ left: `${x}%` }} />
                ))}
              </div>
              {/* 02 chips */}
              <div className="xv-layer" style={{ ['--k' as string]: 3, opacity: dim(1) }}>
                {CHIPS.map(([pos, name]) => (
                  <div key={name} className={`absolute grid place-items-center rounded-[0.4cqw] bg-[#141414] font-mono text-[1.5cqw] text-[#D8D8D0] shadow-[0_0.5cqw_0.8cqw_rgba(0,0,0,.4)] ${pos} ${ring(1)}`}>
                    {name}
                  </div>
                ))}
              </div>
              {/* 03 headers and power */}
              <div className="xv-layer" style={{ ['--k' as string]: 2, opacity: dim(2) }}>
                <div className={`kit-header-pins absolute left-[5%] top-[8%] h-[7%] w-[17%] bg-[#1A1A1A] bg-[length:1.2cqw_1.2cqw] ${ring(2)}`} />
                <div className={`kit-header-pins absolute bottom-[8%] left-[5%] h-[6%] w-[22%] bg-[#1A1A1A] bg-[length:1.2cqw_1.2cqw] ${ring(2)}`} />
                <div className={`absolute bottom-[8%] right-[4%] h-[9%] w-[9%] rounded-[0.5cqw] bg-[#C9C9C0] shadow-[inset_0_0_0_0.5cqw_#8C8C84] ${ring(2)}`} />
                <div className={`absolute bottom-[9%] left-[40%] h-[5%] w-[30%] rounded-[0.4cqw] bg-[#FF5500] ${ring(2)}`} />
              </div>
              {/* 04 board */}
              <div className={`xv-layer kit-pcb rounded-[0.9cqw] shadow-[0_1.4cqw_2.4cqw_rgba(0,0,0,.3)] ${ring(3)}`} style={{ ['--k' as string]: 1, opacity: dim(3) }} />
              {/* 05 enclosure */}
              <div className={`xv-layer kit-wood rounded-[2.2cqw] ${ring(4)}`} style={{ ['--k' as string]: 0, opacity: dim(4), inset: '-2.2cqw' }} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
