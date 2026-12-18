'use client';

import { useEffect, useState } from 'react';
import { KitBoard } from '../kit/KitBoard';
import type { KitScreen } from '@/emu/monitor';

const FRAMES: string[][] = [
  ['ET-86LCD'],
  ['ET-86LCD', '>A 1000:0100'],
  ['ET-86LCD', '>A 1000:0100', '1000:0100 MOV AX,12'],
  ['ET-86LCD', '>A 1000:0100', '1000:0100 MOV AX,1234', '1000:0103 INT 3'],
];
const TYPED = 'MOV AX,1234';

/** A calm, flat hero board: the LCD wakes and "types" a short program once. Static when motion is reduced. */
export function HeroBoard() {
  const [step, setStep] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const r = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReduced(r);
    if (r) {
      setStep(FRAMES.length - 1);
      return;
    }
    const times = [700, 1500, 2300];
    const ids = times.map((t, i) => window.setTimeout(() => setStep(i + 1), t));
    return () => ids.forEach(clearTimeout);
  }, []);

  const rows = [...FRAMES[step]];
  if (step === 2) rows[2] = `1000:0100 ${TYPED}`;
  while (rows.length < 4) rows.push('');
  const screen: KitScreen = {
    rows: rows.map((r) => r.padEnd(20, ' ')),
    cursor: step === 3 ? { row: 3, col: 15 } : { row: Math.min(step === 0 ? 0 : step + 0, 3), col: (rows[Math.min(step, 3)] ?? '').length % 20 },
    running: false,
    hint: '',
    mode: 'prompt',
    instructions: 0,
    detail: null,
    io: { module: 'keypad', control: 0x9b, portA: 0, portB: 0, portC: 0, leds: 0, switches: 0, keys: [] },
  };
  return (
    <div className={reduced ? '' : 'hero-rise'}>
      <KitBoard screen={screen} onReset={() => setStep(0)} onStep={() => setStep((s) => (s + 1) % FRAMES.length)} focused={false} />
    </div>
  );
}
