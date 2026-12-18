/**
 * Mechanical keyboard sounds, synthesized with Web Audio so there are no
 * audio files to download. A key press is three layers, like a real switch:
 * a sharp click (filtered noise), a lower "bottom-out" thock, and a little
 * case resonance. Every press varies slightly so typing does not sound robotic.
 */

export type KeyKind = 'key' | 'big' | 'up';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
  }
  return ctx;
}

/** Call from a click or key press so the browser lets audio start. */
export function unlockAudio(): void {
  const c = context();
  if (c && c.state === 'suspended') void c.resume();
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  const len = Math.floor(c.sampleRate * 0.1);
  noise = c.createBuffer(1, len, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

const jitter = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

/** Play one key sound. Safe to call before audio is allowed: it simply stays silent. */
export function playKey(kind: KeyKind = 'key', volume = 0.6): void {
  const c = context();
  if (!c || c.state !== 'running') return;
  const t = c.currentTime;
  const down = kind !== 'up';
  const big = kind === 'big';
  const level = volume * (down ? 1 : 0.35);

  const out = c.createGain();
  out.gain.value = level;
  out.connect(c.destination);

  // 1. The click: a short burst of band-passed noise.
  const click = c.createBufferSource();
  click.buffer = noiseBuffer(c);
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = (down ? 3200 : 4200) * jitter(0.12) * (big ? 0.7 : 1);
  band.Q.value = 1.3;
  const clickGain = c.createGain();
  clickGain.gain.setValueAtTime(0.9, t);
  clickGain.gain.exponentialRampToValueAtTime(0.001, t + (down ? 0.022 : 0.014));
  click.connect(band).connect(clickGain).connect(out);
  click.start(t, Math.random() * 0.05, 0.03);

  if (down) {
    // 2. The thock: a quick falling sine as the key bottoms out.
    const o = c.createOscillator();
    o.type = 'sine';
    const f0 = (big ? 150 : 215) * jitter(0.1);
    o.frequency.setValueAtTime(f0, t + 0.002);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 0.06);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(big ? 0.95 : 0.7, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.11 : 0.075));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.13);

    // 3. A touch of case resonance.
    const r = c.createOscillator();
    r.type = 'triangle';
    r.frequency.value = (big ? 330 : 470) * jitter(0.06);
    const rg = c.createGain();
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.exponentialRampToValueAtTime(0.16, t + 0.006);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    r.connect(rg).connect(out);
    r.start(t);
    r.stop(t + 0.07);
  }
}

/** Which sound a key makes: the long keys are deeper, like a stabilised keycap. */
export function kindFor(key: string): KeyKind {
  return key === ' ' || key === 'Enter' || key === 'Backspace' || key === 'Escape' ? 'big' : 'key';
}

const STORAGE = 'indoorlabs.sound';

export function loadSoundPref(): boolean {
  try {
    return localStorage.getItem(STORAGE) === 'on';
  } catch {
    return false;
  }
}

export function saveSoundPref(on: boolean): void {
  try {
    localStorage.setItem(STORAGE, on ? 'on' : 'off');
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}
