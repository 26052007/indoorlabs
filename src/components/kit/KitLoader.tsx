'use client';

import dynamic from 'next/dynamic';

/** The kit uses a Web Worker and session storage, so it renders in the browser only. */
const KitMode = dynamic(() => import('./KitMode'), {
  ssr: false,
  loading: () => <div className="grid h-dvh place-items-center bg-[#0D0D0D] font-mono text-[13px] text-[#6E6E66]">Powering up the kit…</div>,
});

export default function KitLoader() {
  return <KitMode />;
}
