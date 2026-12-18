import type { MemoryInit } from '../content/experiments';
import type { SessionView } from './session';
import type { ModuleId } from './ppi';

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
  | { type: 'register'; name: string; value: number }
  | { type: 'module'; module: ModuleId }
  | { type: 'pin'; key: number; down: boolean }
  | { type: 'switches'; value: number };

/** Messages from the worker to the page. */
export type WorkerResponse = { type: 'view'; view: SessionView };
