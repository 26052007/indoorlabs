'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { KitBoard } from '../kit/KitBoard';
import { plainScreen as plain, sleep } from '../kit/kitScript';
import type { KitScreen } from '@/emu/monitor';

const SPLASH = ['HELLO!', 'WELCOME TO', 'INDOORLABS'];

/**
 * A calm, flat hero board. The LCD says hello, one letter at a time, and then rests.
 * Static when motion is reduced. `onDone` fires when the typing has finished, so the
 * page can offer "scroll down". RESET or STEP on the board plays it again.
 */
export function HeroBoard({ onDone }: { onDone?: () => void }) {
  const [screen, setScreen] = useState<KitScreen>(() => plain([''], { row: 0, col: 0 }));
  const [reduced, setReduced] = useState(false);
  const [run, setRun] = useState(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  const replay = useCallback(() => setRun((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    const r = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReduced(r);
    const end = plain(SPLASH, { row: SPLASH.length - 1, col: SPLASH[SPLASH.length - 1].length });
    if (r) {
      setScreen(end);
      onDoneRef.current?.();
      return;
    }
    (async () => {
      setScreen(plain([''], { row: 0, col: 0 }));
      await sleep(600);
      const lines: string[] = [];
      for (const word of SPLASH) {
        lines.push('');
        for (const ch of word) {
          if (!alive) return;
          lines[lines.length - 1] += ch;
          setScreen(plain(lines, { row: lines.length - 1, col: lines[lines.length - 1].length }));
          await sleep(60);
        }
        await sleep(200);
      }
      await sleep(500);
      if (alive) onDoneRef.current?.();
    })();
    return () => {
      alive = false;
    };
  }, [run]);

  return (
    <div className={reduced ? '' : 'hero-rise'}>
      <KitBoard screen={screen} onReset={replay} onStep={replay} focused={false} />
    </div>
  );
}
