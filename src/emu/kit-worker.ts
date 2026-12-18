/// <reference lib="webworker" />
import { KitMonitor, type KitScreen } from './monitor';
import type { ModuleId } from './ppi';

/** Messages from the kit page to the kit worker. */
export type KitRequest =
  | { type: 'key'; key: string }
  | { type: 'text'; text: string }
  | { type: 'step' }
  | { type: 'reset' }
  | { type: 'module'; module: ModuleId }
  | { type: 'pin'; key: number; down: boolean }
  | { type: 'switches'; value: number }
  | { type: 'load'; chunks: { segment: number; offset: number; bytes: number[] }[]; cs: number; ip: number };

export type KitResponse = { type: 'screen'; screen: KitScreen };

const kit = new KitMonitor();
let pumping = false;
let lastPost = 0;

function post(): void {
  lastPost = Date.now();
  const msg: KitResponse = { type: 'screen', screen: kit.screen() };
  postMessage(msg);
}

function pump(): void {
  // A real 8086 at 5 MHz runs roughly a million simple instructions a second;
  // 20,000 per slice keeps the page smooth and still feels instant.
  if (kit.runSlice(20_000)) {
    if (Date.now() - lastPost > 100) post();
    setTimeout(pump, 0);
  } else {
    pumping = false;
    post();
  }
}

function afterInput(): void {
  if (kit.screen().running && !pumping) {
    pumping = true;
    post();
    setTimeout(pump, 0);
  } else post();
}

addEventListener('message', (e: MessageEvent<KitRequest>) => {
  const m = e.data;
  switch (m.type) {
    case 'key':
      kit.key(m.key);
      return afterInput();
    case 'text':
      for (const ch of m.text) kit.key(ch === '\n' ? 'Enter' : ch);
      return afterInput();
    case 'step':
      kit.stepKey();
      return post();
    case 'reset':
      kit.reset();
      return post();
    case 'module':
      kit.setModule(m.module);
      return post();
    case 'pin':
      kit.setKey(m.key, m.down);
      return post();
    case 'switches':
      kit.setSwitches(m.value);
      return post();
    case 'load':
      for (const c of m.chunks) kit.load(c.segment, c.offset, c.bytes);
      kit.cpu.sregs[1] = m.cs;
      kit.cpu.ip = m.ip;
      kit.announce(`LOADED ${m.cs.toString(16).toUpperCase().padStart(4, '0')}:${m.ip.toString(16).toUpperCase().padStart(4, '0')}`);
      return post();
  }
});

post();
