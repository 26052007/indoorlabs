import type { Metadata } from 'next';
import Link from 'next/link';
import { AddressDemo } from '@/components/learn/AddressDemo';
import { FlagsDemo } from '@/components/learn/FlagsDemo';
import { PpiDemo } from '@/components/learn/PpiDemo';
import { LearnIntro } from '@/components/learn/LearnIntro';
import { Exploded } from '@/components/learn/Exploded';
import { KitLesson } from '@/components/learn/KitLesson';
import { ScrollNudge } from '@/components/ScrollNudge';

export const metadata: Metadata = {
  title: 'Learn — INDOORLABS',
  description: 'The 8086 as things you can poke: BIU and EU, segment addressing, flags and the 8255 control word.',
};

const SECTIONS = [
  { id: 'layers', n: '00', title: 'The kit' },
  { id: 'lesson', n: '00', title: 'Add two numbers' },
  { id: 'biu-eu', n: '01', title: 'Two units, one pipeline' },
  { id: 'addressing', n: '02', title: 'Segment addressing' },
  { id: 'flags', n: '03', title: 'Flags' },
  { id: '8255', n: '04', title: 'The 8255' },
];

function Head({ n, title, lead }: { n: string; title: string; lead: string }) {
  return (
    <div className="mb-8 grid gap-4 lg:grid-cols-[1fr_1fr] lg:gap-16">
      <div>
        <p className="font-mono text-[13px] text-[#B83A00]">{n}</p>
        <h2 className="mt-2 font-display text-[clamp(32px,4vw,56px)] font-extrabold leading-[.95] tracking-[-0.04em]">{title}</h2>
      </div>
      <p className="self-end text-[17px] leading-relaxed text-[#3A3A36]">{lead}</p>
    </div>
  );
}

function Pipeline() {
  return (
    <svg viewBox="0 0 760 300" role="img" aria-label="Diagram: the BIU fetches instructions into a six-byte queue while the EU executes them." className="w-full">
      <rect x="0" y="0" width="760" height="300" rx="20" fill="#fff" />
      {/* BIU */}
      <rect x="28" y="28" width="330" height="244" rx="14" fill="#EAEAE6" />
      <text x="48" y="62" fontFamily="var(--font-display)" fontWeight="800" fontSize="22" fill="#0D0D0D">BIU</text>
      <text x="48" y="84" fontFamily="var(--font-body)" fontSize="13" fill="#55554F">Bus Interface Unit</text>
      {['CS', 'DS', 'SS', 'ES', 'IP'].map((r, i) => (
        <g key={r}>
          <rect x={48 + i * 58} y="104" width="50" height="34" rx="6" fill="#0D0D0D" />
          <text x={73 + i * 58} y="126" textAnchor="middle" fontFamily="var(--font-mono)" fontWeight="600" fontSize="14" fill="#EAEAE6">{r}</text>
        </g>
      ))}
      <text x="48" y="168" fontFamily="var(--font-body)" fontSize="13" fill="#3A3A36">Adds segment × 10H + offset.</text>
      <text x="48" y="188" fontFamily="var(--font-body)" fontSize="13" fill="#3A3A36">Fetches the next bytes while the EU works.</text>
      <text x="48" y="222" fontFamily="var(--font-mono)" fontSize="12" fill="#55554F">Instruction queue · 6 bytes</text>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={48 + i * 48} y="232" width="42" height="28" rx="5" fill={i < 4 ? '#FF5500' : '#fff'} stroke="#0D0D0D" strokeWidth="1.5" />
      ))}
      {/* EU */}
      <rect x="402" y="28" width="330" height="244" rx="14" fill="#0D0D0D" />
      <text x="422" y="62" fontFamily="var(--font-display)" fontWeight="800" fontSize="22" fill="#EAEAE6">EU</text>
      <text x="422" y="84" fontFamily="var(--font-body)" fontSize="13" fill="#A8A8A0">Execution Unit</text>
      {['AX', 'BX', 'CX', 'DX'].map((r, i) => (
        <g key={r}>
          <rect x={422 + i * 74} y="104" width="66" height="34" rx="6" fill="#1C1C1C" stroke="#3A3A36" />
          <text x={455 + i * 74} y="126" textAnchor="middle" fontFamily="var(--font-mono)" fontWeight="600" fontSize="14" fill="#FF7A3D">{r}</text>
        </g>
      ))}
      {['SP', 'BP', 'SI', 'DI'].map((r, i) => (
        <g key={r}>
          <rect x={422 + i * 74} y="146" width="66" height="30" rx="6" fill="#1C1C1C" stroke="#3A3A36" />
          <text x={455 + i * 74} y="166" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="13" fill="#EAEAE6">{r}</text>
        </g>
      ))}
      <text x="422" y="206" fontFamily="var(--font-body)" fontSize="13" fill="#EAEAE6">ALU and the flag register.</text>
      <text x="422" y="226" fontFamily="var(--font-body)" fontSize="13" fill="#EAEAE6">Runs decoded instructions.</text>
      <text x="422" y="246" fontFamily="var(--font-body)" fontSize="13" fill="#EAEAE6">Never touches the bus itself.</text>
      {/* arrows */}
      <path d="M358 150 H402" stroke="#FF5500" strokeWidth="3" markerEnd="url(#arrow)" fill="none" />
      <defs>
        <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0 0 L8 4 L0 8 Z" fill="#FF5500" />
        </marker>
      </defs>
      <text x="380" y="140" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="11" fill="#55554F">bytes</text>
    </svg>
  );
}

export default function LearnPage() {
  return (
    <div className="bg-[#EAEAE6] text-[#0D0D0D]">
      <header className="sticky top-0 z-20 border-b border-[#D4D4CC] bg-[#EAEAE6]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1320px] items-center gap-4 px-5 py-3.5 lg:px-8">
          <Link href="/" className="font-display text-[19px] font-extrabold tracking-[-0.02em]">INDOORLABS</Link>
          <span className="rounded-full bg-[#0D0D0D] px-3 py-1 font-mono text-[12px] text-[#EAEAE6]">Learn</span>
          <nav className="ml-auto hidden items-center gap-6 whitespace-nowrap text-[15px] xl:flex" aria-label="Sections">
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="hover:text-[#B83A00]">{s.title}</a>
            ))}
          </nav>
          <Link href="/pro" className="ml-auto whitespace-nowrap rounded-full bg-[#FF5500] px-5 py-2.5 text-[15px] font-bold transition-colors hover:bg-[#FF6A1F] xl:ml-0">Pro<span className="hidden sm:inline"> Mode</span></Link>
        </div>
      </header>

      <main>
        <LearnIntro />
        <div className="px-5 lg:px-8">
          <div className="mx-auto max-w-[1320px]">
            <Exploded />

            <section id="lesson" className="scroll-mt-24 pb-10 pt-16 lg:pt-24">
              <div className="mb-10 grid gap-4 lg:grid-cols-[1fr_1fr] lg:gap-16">
                <div>
                  <p className="font-mono text-[13px] text-[#B83A00]">Lesson</p>
                  <h2 className="mt-2 font-display text-[clamp(32px,4vw,56px)] font-extrabold leading-[.95] tracking-[-0.04em]">Add two numbers on the kit</h2>
                </div>
                <p className="self-end text-[17px] leading-relaxed text-[#3A3A36]">Ten steps from switching on to the answer. Scroll, and the kit types each step for you. Nothing here is a recording: it is the same monitor you get in Traditional Mode.</p>
              </div>
              <KitLesson />
            </section>
          </div>
        </div>
        <div className="px-5 pb-24 pt-10 lg:px-8">
          <div className="mx-auto max-w-[1320px]">
          <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">Now poke at the ideas</p>
          <h2 className="mt-4 max-w-[900px] font-display text-[clamp(44px,8vw,110px)] font-extrabold leading-[.88] tracking-[-0.05em]">
            Four ideas, <span className="text-[#B83A00]">hands on.</span>
          </h2>
          <p className="mt-8 max-w-[620px] text-[18px] leading-relaxed text-[#3A3A36]">
            Each demo below runs the real thing: the segment arithmetic is the BIU&apos;s, the flags come from the same emulator that runs your programs, and the 8255 panel is the control word the kit uses.
          </p>

          <section id="biu-eu" className="scroll-mt-24 pt-24">
            <Head n="01" title="Two units, one pipeline" lead="The 8086 is split in two. The BIU fetches instruction bytes and drives the bus. The EU executes them. Because they work in parallel, the next instruction is usually waiting in the queue." />
            <Pipeline />
            <p className="mt-5 max-w-[720px] text-[15px] leading-relaxed text-[#55554F]">
              A jump empties the queue, so the BIU has to start fetching again from the new address. That is why taken branches cost more clock cycles than straight-line code.
            </p>
          </section>

          <section id="addressing" className="scroll-mt-24 pt-28">
            <Head n="02" title="Segment addressing" lead="Registers are 16 bits wide, but the chip has 20 address lines. The BIU closes the gap by shifting the segment left four bits and adding the offset." />
            <AddressDemo />
          </section>

          <section id="flags" className="scroll-mt-24 pt-28">
            <Head n="03" title="Flags" lead="Every arithmetic and logic instruction leaves a trail in the flag register. Pick an operation and two values, and see what the EU sets and why." />
            <FlagsDemo />
          </section>

          <section id="8255" className="scroll-mt-24 pt-28">
            <Head n="04" title="The 8255" lead="One chip gives the kit its 24 I/O lines. Write a control word to it, and each port becomes an input or an output." />
            <PpiDemo />
            <div className="mt-8 flex flex-wrap items-center gap-4 rounded-[20px] bg-[#0D0D0D] p-6 text-[#EAEAE6]">
              <p className="max-w-[560px] flex-1 text-[16px] leading-relaxed text-[#BDBDB5]">
                The Traditional Mode kit has this chip wired up. Load Experiment 7 and drive the ET-KB keypad or the LED board for real.
              </p>
              <Link href="/kit" className="rounded-full bg-[#FF5500] px-6 py-3 font-bold text-[#0D0D0D] transition-colors hover:bg-[#FF6A1F]">Open the kit</Link>
            </div>
          </section>
          </div>
        </div>
      </main>

      <ScrollNudge />

      <footer className="bg-[#0D0D0D] px-5 py-8 text-[#8C8C84] lg:px-8">
        <div className="mx-auto flex max-w-[1320px] flex-wrap justify-between gap-3 font-mono text-[12px]">
          <Link href="/" className="hover:text-[#FF7A3D]">← INDOORLABS home</Link>
          <span>© 2026 INDOORLABS · IIIT Allahabad</span>
        </div>
      </footer>
    </div>
  );
}
