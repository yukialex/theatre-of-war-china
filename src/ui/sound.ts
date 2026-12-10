// Small table-top sounds made on the fly (no audio files): dice rattling and a piece set down.
let ctx: AudioContext | null = null;
let on = localStorage.getItem('tow-sound') !== 'off';

export const soundOn = () => on;
export function setSound(v: boolean) { on = v; try { localStorage.setItem('tow-sound', v ? 'on' : 'off'); } catch { /* ignore */ } }

function audio(): AudioContext | null {
  if (!on) return null;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); return ctx; } catch { return null; }
}
function click(a: AudioContext, at: number, freq: number, len: number, vol: number) {
  const n = Math.floor(a.sampleRate * len);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.4;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(at);
}
/** dice tumbling onto the table */
export function diceSound(count: number) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const hits = Math.min(18, 4 + count * 2);
  for (let i = 0; i < hits; i++) click(a, t + Math.random() * 0.5 + i * 0.015, 1800 + Math.random() * 2200, 0.03 + Math.random() * 0.03, 0.25 + Math.random() * 0.3);
}
/** a wooden piece set down on the board */
export function placeSound() {
  const a = audio(); if (!a) return;
  click(a, a.currentTime, 700, 0.06, 0.6);
}
