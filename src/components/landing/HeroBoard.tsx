'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { KitBoard } from '../kit/KitBoard';
import { keyDelay, newKit, plainScreen as plain, press, sleep, toKeys } from '../kit/kitScript';
import type { KitScreen } from '@/emu/monitor';

const SPLASH = ['HELLO!', 'WELCOME TO', 'INDOORLABS'];
/** Typed into the real monitor: 25H + 17H = 3CH, shown in the DATA field, ending at INT 03. */
const SCRIPT = 'A 1000:0100\nMOV AL,25\nADD AL,17\nINT AC\nINT 03\n~G 1000:0100\n';

/**
 * A calm, flat hero board. The LCD says hello, then the real kit monitor wakes
 * and "types" a tiny program ending in INT 03, once. Static when motion is reduced.
 * `onDone` fires when the typing has finished, so the page can offer "scroll down".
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
    const kitReady = newKit();
    (async () => {
      const kit = await kitReady;
      if (!alive) return;
      const keys = toKeys(SCRIPT);
      if (r) {
        for (const k of keys) press(kit, k);
        setScreen(kit.screen());
        onDoneRef.current?.();
        return;
      }
      // 1. Say hello, one letter at a time.
      setScreen(plain([''], { row: 0, col: 0 }));
      await sleep(500);
      const lines: string[] = [];
      for (const word of SPLASH) {
        lines.push('');
        for (const ch of word) {
          if (!alive) return;
          lines[lines.length - 1] += ch;
          setScreen(plain(lines, { row: lines.length - 1, col: lines[lines.length - 1].length }));
          await sleep(55);
        }
        await sleep(160);
      }
      await sleep(900);
      // 2. The monitor wakes, and a program is typed into it.
      kit.reset();
      setScreen(kit.screen());
      await sleep(650);
      for (const k of keys) {
        if (!alive) return;
        press(kit, k);
        setScreen(kit.screen());
        await sleep(keyDelay(k, 52, 330));
      }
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
