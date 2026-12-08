// audio.js — WebAudio synthesized SFX, no assets.
let ctx = null, master = null, crowdGain = null;

export function initAudio() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
  startCrowd();
}

function noiseBuffer(sec = 1) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
let _nb = null;
function nb() { if (!_nb) _nb = noiseBuffer(2); return _nb; }

function startCrowd() {
  const src = ctx.createBufferSource(); src.buffer = nb(); src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.4;
  crowdGain = ctx.createGain(); crowdGain.gain.value = 0.045;
  src.connect(f); f.connect(crowdGain); crowdGain.connect(master);
  src.start();
}

export function crowdExcite(amount = 0.2, sec = 1.2) {
  if (!ctx) return;
  crowdGain.gain.cancelScheduledValues(ctx.currentTime);
  crowdGain.gain.setValueAtTime(crowdGain.gain.value, ctx.currentTime);
  crowdGain.gain.linearRampToValueAtTime(0.045 + amount, ctx.currentTime + 0.1);
  crowdGain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + sec);
}

export function punchSound(heavy = false) {
  if (!ctx) return;
  const t = ctx.currentTime;
  // thud
  const src = ctx.createBufferSource(); src.buffer = nb();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = heavy ? 900 : 1400;
  const g = ctx.createGain();
  g.gain.setValueAtTime(heavy ? 0.9 : 0.6, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.22 : 0.14));
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t); src.stop(t + 0.3);
  // body hit low sine
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(heavy ? 120 : 160, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.16);
  const og = ctx.createGain(); og.gain.setValueAtTime(heavy ? 0.8 : 0.45, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.25);
}

export function blockSound() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.09);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.12);
}

export function whooshSound() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = nb();
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.12);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + 0.2);
}

export function bellSound(times = 1) {
  if (!ctx) return;
  for (let i = 0; i < times; i++) {
    const t = ctx.currentTime + i * 0.55;
    [1244, 1866, 830].forEach((fr, j) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const g = ctx.createGain();
      g.gain.setValueAtTime(j === 0 ? 0.35 : 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.5);
    });
  }
}

export function koSound() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = nb();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const g = ctx.createGain(); g.gain.setValueAtTime(1.0, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + 0.55);
  crowdExcite(0.3, 3);
}
