import type { KitMonitor, KitScreen } from '@/emu/monitor';

/**
 * Helpers for the pages that drive a real kit monitor from a script (the landing
 * hero and the Learn lesson). In a script, "\n" is Enter and "~" is Esc.
 */

export function toKeys(script: string): string[] {
  return [...script].map((ch) => (ch === '\n' ? 'Enter' : ch === '~' ? 'Escape' : ch));
}

/** Loaded on demand so the monitor and CPU stay out of the first page load. */
export async function newKit(): Promise<KitMonitor> {
  const { KitMonitor } = await import('@/emu/monitor');
  return new KitMonitor();
}

/** Press a key, and if that started a program (G), let it run to its INT 03. */
export function press(kit: KitMonitor, key: string): void {
  kit.key(key);
  for (let i = 0; i < 100 && kit.screen().running && kit.runSlice(20_000); i++);
}

export function pressAll(kit: KitMonitor, keys: string[]): void {
  for (const k of keys) press(kit, k);
}

/** How long to wait after a key, so Enter gives the eye a moment to read the new line. */
export const keyDelay = (key: string, fast = 55, enter = 340): number => (key === 'Enter' || key === 'Escape' ? enter : fast);

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A fake LCD screen for decoration: the given rows, padded to 20 columns. */
export function plainScreen(rows: string[], cursor: KitScreen['cursor'] = null): KitScreen {
  const padded = [...rows];
  while (padded.length < 4) padded.push('');
  return {
    rows: padded.map((r) => r.padEnd(20, ' ')),
    cursor,
    running: false,
    hint: '',
    mode: 'prompt',
    instructions: 0,
    detail: null,
    io: { module: 'keypad', control: 0x9b, portA: 0, portB: 0, portC: 0, leds: 0, switches: 0, keys: [] },
  };
}
