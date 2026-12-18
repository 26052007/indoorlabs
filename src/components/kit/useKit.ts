'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { KitScreen } from '@/emu/monitor';
import type { KitRequest, KitResponse } from '@/emu/kit-worker';

export const KIT_HANDOFF_KEY = 'indoorlabs.kit.handoff';

export interface KitHandoff {
  chunks: { segment: number; offset: number; bytes: number[] }[];
  cs: number;
  ip: number;
}

/** Runs the kit monitor in a worker and keeps the latest LCD screen. */
export function useKit() {
  const worker = useRef<Worker | null>(null);
  const [screen, setScreen] = useState<KitScreen | null>(null);

  useEffect(() => {
    const w = new Worker(new URL('../../emu/kit-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<KitResponse>) => setScreen(e.data.screen);
    worker.current = w;
    // A program sent over from Pro Mode.
    try {
      const raw = sessionStorage.getItem(KIT_HANDOFF_KEY);
      if (raw) {
        sessionStorage.removeItem(KIT_HANDOFF_KEY);
        const h = JSON.parse(raw) as KitHandoff;
        w.postMessage({ type: 'load', ...h } satisfies KitRequest);
      }
    } catch {
      /* nothing to load */
    }
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, []);

  const send = useCallback((m: KitRequest) => worker.current?.postMessage(m), []);
  return { screen, send };
}
