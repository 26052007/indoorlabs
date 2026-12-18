'use client';

import dynamic from 'next/dynamic';

/** The IDE uses a Web Worker and local storage, so it renders in the browser only. */
const ProIDE = dynamic(() => import('./ProIDE'), {
  ssr: false,
  loading: () => (
    <div className="grid h-dvh place-items-center bg-[#0D0D0D] font-mono text-[13px] text-[#6E6E66]">Loading the 8086…</div>
  ),
});

export default function ProLoader() {
  return <ProIDE />;
}
