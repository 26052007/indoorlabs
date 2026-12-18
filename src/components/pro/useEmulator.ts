'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionView } from '@/emu/session';
import type { WorkerRequest, WorkerResponse } from '@/emu/protocol';

/** Talks to the emulator worker and keeps the latest view of the machine. */
export function useEmulator() {
  const worker = useRef<Worker | null>(null);
  const [view, setView] = useState<SessionView | null>(null);

  useEffect(() => {
    const w = new Worker(new URL('../../emu/worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WorkerResponse>) => setView(e.data.view);
    worker.current = w;
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, []);

  const send = useCallback((m: WorkerRequest) => worker.current?.postMessage(m), []);
  return { view, send };
}
