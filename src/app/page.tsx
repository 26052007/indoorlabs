import Link from 'next/link';
import { HeroStage } from '@/components/landing/HeroStage';
import { ExperimentList } from '@/components/landing/ExperimentList';
import { Reveal } from '@/components/landing/Reveal';

const EMAIL = 'skalekinge2007@gmail.com';
const LINKEDIN = 'https://www.linkedin.com/in/sudhanshu-kalekinge-7561b3356/';
const GITHUB = 'https://github.com/26052007';

const MANUALS = [
  { file: 'kit-monitor', title: 'Kit monitor and commands', pages: 3 },
  { file: 'keypad-module', title: '20-key keypad module', pages: 2 },
  { file: '8255-study-card', title: '8255 study card', pages: 2 },
  { file: 'instruction-reference', title: '8086 instruction reference', pages: 3 },
];

const MODES = [
  { n: '01', title: 'Pro Mode', href: '/pro', body: 'A modern 8086 editor: live registers, flags and memory, breakpoints, and a debugger that steps back.', dark: true },
  { n: '02', title: 'Traditional Mode', href: '/kit', body: 'The kit as in your lab: a 20×4 LCD, RESET and STEP keys, and the monitor you type commands into.', dark: false },
  { n: '03', title: 'Learn', href: '/learn', body: 'BIU and EU, segment addressing, flags and the 8255, as things you can poke.', dark: false },
] as const;

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <rect x="3" y="2" width="20" height="22" rx="2" fill="currentColor" />
      <circle cx="13" cy="5.5" r="2" fill="#EAEAE6" />
      {[8, 13, 18].map((y) => (
        <g key={y}>
          <rect x="0" y={y} width="3" height="2" fill="currentColor" />
          <rect x="23" y={y} width="3" height="2" fill={y === 18 ? '#FF5500' : 'currentColor'} />
        </g>
      ))}
    </svg>
  );
}

export default function Home() {
  return (
    <div className="overflow-x-clip bg-[#EAEAE6] text-[#0D0D0D]">
      {/* ------------------------------------------------------------ nav */}
      <header className="sticky top-0 z-20 border-b border-[#D4D4CC] bg-[#EAEAE6]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1320px] items-center gap-6 px-5 py-3.5 lg:px-8">
          <a href="#top" className="flex items-center gap-2.5">
            <Mark />
            <span className="font-display text-[19px] font-extrabold tracking-[-0.02em]">INDOORLABS</span>
          </a>
          <nav className="ml-auto hidden items-center gap-7 text-[15px] md:flex" aria-label="Main">
            <a href="#modes" className="hover:text-[#B83A00]">Start coding</a>
            <Link href="/learn" className="hover:text-[#B83A00]">Learn</Link>
            <a href="#experiments" className="hover:text-[#B83A00]">Experiments</a>
            <a href="#manuals" className="hover:text-[#B83A00]">Manuals</a>
            <a href="#about" className="hover:text-[#B83A00]">About</a>
            <a href="#contact" className="hover:text-[#B83A00]">Contact</a>
          </nav>
          <Link href="/kit" className="ml-auto rounded-full bg-[#0D0D0D] px-5 py-3 text-[15px] font-semibold text-[#EAEAE6] transition-colors hover:bg-[#FF5500] hover:text-[#0D0D0D] md:ml-0">
            Open the kit
          </Link>
        </div>
      </header>

      <main id="top">
        {/* ----------------------------------------------------------- hero */}
        <section className="px-5 pb-16 pt-12 lg:px-8 lg:pb-24 lg:pt-16">
          <div className="mx-auto flex max-w-[1320px] flex-wrap justify-between gap-3 font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">
            <span>8086 virtual lab · runs in your browser</span>
            <span>Free · no sign-up</span>
          </div>
          <h1 className="hero-rise mt-7 select-none text-center font-display text-[clamp(32px,calc((100vw-40px)/6.15),236px)] lg:text-[clamp(32px,calc((100vw-64px)/6.15),236px)] font-extrabold leading-[.82] tracking-[-0.055em]">INDOORLABS</h1>
          <div className="mx-auto mt-10 max-w-[1000px] lg:mt-14">
            <HeroStage />
          </div>
          <div className="mx-auto mt-12 flex max-w-[1320px] flex-wrap items-end justify-between gap-8">
            <p className="max-w-[560px] font-display text-[clamp(34px,3.6vw,52px)] font-bold leading-none tracking-[-0.035em]">
              The 8086 trainer kit.
              <br />
              <span className="text-[#B83A00]">Now in your pocket.</span>
            </p>
            <div className="flex max-w-[430px] flex-col gap-5">
              <p className="text-[17px] leading-relaxed text-[#3A3A36]">Run your college lab experiments on a faithful virtual kit, with the same monitor, the same keys and the same LCD. On a laptop or on your phone.</p>
              <div className="flex flex-wrap gap-3">
                <Link href="/pro" className="rounded-full bg-[#FF5500] px-6 py-3.5 font-bold transition-colors hover:bg-[#FF6A1F]">Start coding</Link>
                <Link href="/kit" className="rounded-full border border-[#0D0D0D] px-6 py-3 font-semibold transition-colors hover:bg-[#0D0D0D] hover:text-[#EAEAE6]">Use the kit</Link>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------- modes */}
        <section id="modes" className="px-5 pb-28 lg:px-8">
          <div className="mx-auto max-w-[1320px]">
            <p className="mb-4 font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">Pick how you want to work</p>
            {MODES.map((m) => {
              const inner = (
                <>
                  <span className={`font-mono text-[13px] ${m.dark ? 'text-[#FF7A3D]' : ''}`}>{m.n}</span>
                  <span className="min-w-[240px] flex-1 font-display text-[clamp(30px,3.4vw,48px)] font-bold tracking-[-0.03em]">{m.title}</span>
                  <span className={`max-w-[400px] text-[16px] leading-snug ${m.dark ? 'text-[#BDBDB5]' : 'text-[#3A3A36]'}`}>{m.body}</span>
                  <span aria-hidden="true" className="text-2xl transition-transform group-hover:translate-x-1.5">→</span>
                </>
              );
              const cls = `group flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[14px] px-6 py-6 transition-colors ${m.dark ? 'bg-[#0D0D0D] text-[#EAEAE6]' : 'border-b border-[#C9C9C0]'}`;
              return (
                <Link key={m.n} href={m.href} className={`${cls} ${m.dark ? '' : 'hover:bg-[#0D0D0D] hover:text-[#EAEAE6]'}`}>
                  {inner}
                </Link>
              );
            })}
          </div>
        </section>

        {/* ---------------------------------------------------- experiments */}
        <section id="experiments" className="relative -mb-8 rounded-t-[32px] bg-[#0D0D0D] px-5 pb-32 pt-20 text-[#EAEAE6] lg:px-8">
          <div className="mx-auto max-w-[1320px]">
            <Reveal>
              <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <h2 className="font-display text-[clamp(36px,4.6vw,68px)] font-extrabold leading-[.95] tracking-[-0.045em]">
                  Your lab manual,
                  <br />
                  <span className="text-[#FF5500]">preloaded.</span>
                </h2>
                <p className="max-w-[380px] text-[17px] leading-relaxed text-[#A8A8A0]">All six experiments from the MPIP manual, with the sample data and the answers it expects. Plus a seventh for the kit: the 8255 with a keypad and LEDs.</p>
              </div>
            </Reveal>
            <ExperimentList />
          </div>
        </section>

        {/* --------------------------------------------------------- manuals */}
        <section id="manuals" className="relative rounded-t-[32px] bg-[#EAEAE6] px-5 pt-20 lg:px-8">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-8">
            <Reveal>
              <h2 className="font-display text-[clamp(32px,3.2vw,44px)] font-extrabold tracking-[-0.04em]">Every manual, yours to download.</h2>
              <p className="mt-3 max-w-[560px] text-[17px] leading-relaxed text-[#3A3A36]">Short PDFs you can keep for your lab record. They also work offline once you have opened the site.</p>
            </Reveal>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {MANUALS.map((m) => (
                <a key={m.file} href={`/manuals/${m.file}.pdf`} download className="group flex min-h-[190px] flex-col justify-between rounded-2xl bg-white p-6 transition-shadow hover:shadow-[0_18px_40px_-24px_rgba(0,0,0,.4)]">
                  <span className="font-mono text-[12px] text-[#55554F]">PDF · {m.pages} pages</span>
                  <span className="text-[19px] font-semibold leading-tight">{m.title}</span>
                  <span className="text-[14px] font-semibold text-[#B83A00]">
                    Download <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-y-0.5">↓</span>
                  </span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------- about */}
        <section id="about" className="relative bg-[#EAEAE6] px-5 pb-24 pt-24 lg:px-8">
          <div className="mx-auto grid max-w-[1320px] gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
            <Reveal>
              <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">About</p>
              <h2 className="mt-4 font-display text-[clamp(36px,4.6vw,68px)] font-extrabold leading-[.95] tracking-[-0.045em]">A kit for every student, not one per classroom.</h2>
            </Reveal>
            <Reveal delay={120}>
              <div className="flex flex-col gap-5 text-[17px] leading-relaxed text-[#3A3A36]">
                <p>8086 trainer kits are expensive, so they live in the classroom. You get a few hours with one on lab day, shared with a whole bench, and then it is locked away until next week.</p>
                <p>INDOORLABS puts the kit in your pocket. It runs your lab experiments in the browser, on a laptop or a phone, so you can practise as long as you like, from wherever you are. It is free, and it needs no account.</p>
                <p className="text-[15px] text-[#55554F]">Developed at IIIT Allahabad.</p>
              </div>
            </Reveal>
          </div>
          <Reveal className="mx-auto mt-16 max-w-[1320px]">
            <div id="founder" className="flex flex-wrap items-center justify-between gap-6 rounded-[20px] bg-white p-7">
              <div>
                <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-[#55554F]">Founder</p>
                <p className="mt-2 font-display text-[clamp(28px,3vw,40px)] font-extrabold leading-none tracking-[-0.03em]">Sudhanshu Kalekinge</p>
              </div>
              <div className="flex flex-wrap gap-3 text-[15px]">
                <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#0D0D0D] px-5 py-2.5 font-semibold transition-colors hover:bg-[#0D0D0D] hover:text-[#EAEAE6]">LinkedIn</a>
                <a href={GITHUB} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#0D0D0D] px-5 py-2.5 font-semibold transition-colors hover:bg-[#0D0D0D] hover:text-[#EAEAE6]">GitHub</a>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* ---------------------------------------------------------- footer */}
      <footer id="contact" className="rounded-t-[32px] bg-[#0D0D0D] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-16 text-[#EAEAE6] lg:px-8">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-12">
          <div className="flex flex-wrap justify-between gap-10">
            <div className="max-w-[440px]">
              <p className="font-display text-[clamp(28px,3vw,40px)] font-extrabold leading-none tracking-[-0.03em]">Questions or feedback?</p>
              <a href={`mailto:${EMAIL}`} className="mt-4 inline-block break-all text-[17px] text-[#FF7A3D] underline-offset-4 hover:underline">{EMAIL}</a>
              <p className="mt-6 text-[15px] leading-relaxed text-[#A8A8A0]">Developed at <b className="text-[#EAEAE6]">IIIT Allahabad</b> so any student can run the 8086 lab anywhere, without waiting for a kit.</p>
            </div>
            <div className="flex flex-wrap gap-14 text-[15px] leading-[2]">
              <div className="flex flex-col">
                <Link href="/pro" className="hover:text-[#FF7A3D]">Pro Mode</Link>
                <Link href="/kit" className="hover:text-[#FF7A3D]">Traditional Mode</Link>
                <Link href="/learn" className="hover:text-[#FF7A3D]">Learn</Link>
                <a href="#experiments" className="hover:text-[#FF7A3D]">Experiments</a>
                <a href="#manuals" className="hover:text-[#FF7A3D]">Manuals</a>
              </div>
              <div className="flex flex-col">
                <a href="#about" className="hover:text-[#FF7A3D]">About</a>
                <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" className="hover:text-[#FF7A3D]">LinkedIn</a>
                <a href={GITHUB} target="_blank" rel="noopener noreferrer" className="hover:text-[#FF7A3D]">GitHub</a>
              </div>
            </div>
          </div>
          <p aria-hidden="true" className="select-none font-display text-[clamp(32px,13vw,200px)] font-extrabold leading-[.8] tracking-[-0.06em] text-[#1C1C1C]">INDOORLABS</p>
          <div className="flex flex-wrap justify-between gap-3 font-mono text-[12px] text-[#8C8C84]">
            <span>© 2026 INDOORLABS · Sudhanshu Kalekinge</span>
            <span>IIIT Allahabad</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
