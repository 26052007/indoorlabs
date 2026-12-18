import type { MemoryInit } from '../content/experiments';
import type { SessionView } from './session';

/** Messages from the page to the emulator worker. */
export type WorkerRequest =
  | { type: 'load'; source: string; inputs: MemoryInit[]; run: boolean }
  | { type: 'run' }
  | { type: 'step' }
  | { type: 'back' }
  | { type: 'stop' }
  | { type: 'reset' }
  | { type: 'breakpoints'; lines: number[] }
  | { type: 'memory'; segment: number; offset: number }
  | { type: 'poke'; segment: number; offset: number; bytes: number[] }
  | { type: 'register'; name: string; value: number };

/** Messages from the worker to the page. */
export type WorkerResponse = { type: 'view'; view: SessionView };
