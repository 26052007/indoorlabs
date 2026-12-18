/// <reference lib="webworker" />
import { Session } from './session';
import type { WorkerRequest, WorkerResponse } from './protocol';

/**
 * Runs the 8086 off the main thread, so a program stuck in a loop never
 * freezes the page. Runs are split into slices; between slices the worker
 * yields so a Stop message can arrive.
 */

const session = new Session();
let lastPost = 0;

function post(): void {
  lastPost = Date.now();
  const msg: WorkerResponse = { type: 'view', view: session.view() };
  postMessage(msg);
}

function pump(): void {
  if (session.runSlice()) {
    // Show progress a few times a second during long runs.
    if (Date.now() - lastPost > 250) post();
    setTimeout(pump, 0);
  } else {
    post();
  }
}

function run(): void {
  session.startRun();
  if (session.isRunning) pump();
  else post();
}

addEventListener('message', (e: MessageEvent<WorkerRequest>) => {
  const m = e.data;
  switch (m.type) {
    case 'load':
      if (session.isRunning) session.stop();
      if (session.load(m.source, m.inputs) && m.run) return run();
      return post();
    case 'run':
      return run();
    case 'step':
      session.step();
      return post();
    case 'back':
      session.stepBack();
      return post();
    case 'stop':
      session.stop();
      return post();
    case 'reset':
      if (session.isRunning) session.stop();
      session.reset();
      return post();
    case 'breakpoints':
      session.setBreakpoints(m.lines);
      return;
    case 'memory':
      session.setMemoryWindow(m.segment, m.offset);
      return post();
    case 'poke':
      session.poke(m.segment, m.offset, m.bytes);
      return post();
    case 'register':
      session.setRegister(m.name, m.value);
      return post();
    case 'module':
      session.setModule(m.module);
      return post();
    case 'pin':
      session.setKey(m.key, m.down);
      return post();
    case 'switches':
      session.setSwitches(m.value);
      return post();
  }
});

post();
