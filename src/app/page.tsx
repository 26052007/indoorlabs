import Link from 'next/link';

// Placeholder until the landing page is built (phase 4).
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-[#EAEAE6] p-8 text-[#0D0D0D]">
      <h1 className="font-display text-[clamp(56px,12vw,140px)] font-extrabold leading-[.85] tracking-[-0.055em]">INDOORLABS</h1>
      <p className="max-w-md text-center text-lg">The 8086 virtual lab is being built. Developed at IIIT Allahabad.</p>
      <Link href="/pro" className="rounded-full bg-[#0D0D0D] px-6 py-3 font-semibold text-[#EAEAE6] transition-colors hover:bg-[#FF5500] hover:text-[#0D0D0D]">
        Open Pro Mode
      </Link>
    </main>
  );
}
