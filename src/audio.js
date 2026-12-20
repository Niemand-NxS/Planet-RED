// Komplett synthetisiertes Audio
let vol = 0.7;
export function setVolume(v) { vol = v; if (master) master.gain.value = v; }
let ctx, master, wind, windF, noiseBuf, hum, humG;
export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * 0.12) * 0.985; d[i] = last + (Math.random() * 2 - 1) * 0.08; }
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 350; windF.Q.value = 0.6;
  wind = ctx.createGain(); wind.gain.value = 0.2;
  src.connect(windF).connect(wind).connect(master); src.start();
  hum = ctx.createOscillator(); hum.type = 'triangle'; hum.frequency.value = 110;
  humG = ctx.createGain(); humG.gain.value = 0; hum.connect(humG).connect(master); hum.start();
  scheduleDrone(40);
}
function env(node, vol, a, d) {
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  node.connect(g).connect(master); node.start(t); node.stop(t + a + d + 0.05);
}
function burst(freq, vol, dur, type = 'lowpass') {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 2); s.stop(t + dur);
}
function tone(type, f0, f1, vol, a, d) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(f1, ctx.currentTime + a + d);
  env(o, vol, a, d);
}
let engO, engO2, engG, engF;
export const sfx = {
  engine(v, boost) {
    if (!ctx) return;
    if (!engO) {
      engO = ctx.createOscillator(); engO.type = 'sawtooth'; engO2 = ctx.createOscillator(); engO2.type = 'triangle';
      engF = ctx.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 400; engG = ctx.createGain(); engG.gain.value = 0;
      engO.connect(engF); engO2.connect(engF); engF.connect(engG).connect(master); engO.start(); engO2.start();
    }
    const t = ctx.currentTime;
    for (const pa of [engO.frequency, engO2.frequency, engF.frequency, engG.gain]) pa.cancelScheduledValues(t);
    engO.frequency.setTargetAtTime(48 + v * 90 + (boost ? 22 : 0), t, 0.08); engO2.frequency.setTargetAtTime(97 + v * 170, t, 0.08);
    engF.frequency.setTargetAtTime(260 + v * 900 + (boost ? 500 : 0), t, 0.1); engG.gain.setTargetAtTime(v > 0.005 ? 0.05 + v * 0.1 : 0, t, 0.15);
  },
  step(run) { if (ctx) burst(500 + Math.random() * 300, run ? 0.5 : 0.3, 0.14); },
  land() { if (ctx) burst(260, 0.9, 0.25); },
  shot(p) { if (!ctx) return; tone('sawtooth', 620 - p * 300, 70, 0.14 + p * 0.2, 0.004, 0.16 + p * 0.35); tone('sine', 190, 45, 0.3 + p * 0.4, 0.004, 0.2 + p * 0.4); burst(3200, 0.25 + p * 0.3, 0.09 + p * 0.15, 'highpass'); },
  impact(v) { if (ctx) { burst(900, 0.6 * v, 0.3); tone('sine', 120, 40, 0.25 * v, 0.004, 0.25); } },
  vent() { if (ctx) burst(2500, 0.35, 1.1, 'bandpass'); },
  empty() { if (ctx) tone('square', 160, 120, 0.06, 0.002, 0.07); },
  hit(weak) { if (ctx) tone('triangle', weak ? 1100 : 420, weak ? 700 : 160, 0.14, 0.002, 0.08); },
  creature(size, death, vol = 0.8) { if (!ctx || vol < 0.03) return; const f = 320 / (0.5 + size); tone('sawtooth', f * (death ? 1.6 : 1), f * (death ? 0.35 : 0.8), 0.09 * vol, 0.03, death ? 0.9 : 0.4); burst(f * 4, 0.25 * vol, 0.3, 'bandpass'); },
  hurt() { if (ctx) { tone('sine', 150, 55, 0.4, 0.004, 0.3); burst(700, 0.6, 0.2); } },
  gather() { if (ctx) { burst(1400, 0.3, 0.2, 'bandpass'); tone('sine', 660, 880, 0.07, 0.01, 0.2); } },
  shatter(crystal, size) { if (!ctx) return; const v = Math.min(1, 0.4 + size * 0.2);
    if (crystal) { burst(5200, 0.5 * v, 0.35, 'highpass'); for (let i = 0; i < 5; i++) setTimeout(() => tone('sine', 1800 + Math.random() * 2600, 1200, 0.05 * v, 0.002, 0.18), i * 35); }
    else { burst(650, 1.1 * v, 0.5); burst(2200, 0.3 * v, 0.25, 'bandpass'); tone('sine', 90, 35, 0.3 * v, 0.004, 0.4); } },
  read() { if (ctx) { tone('sine', 520, 520, 0.08, 0.01, 0.15); setTimeout(() => tone('sine', 780, 780, 0.06, 0.01, 0.25), 90); } },
};
function scheduleDrone(sec) {
  setTimeout(() => {
    if (ctx.state === 'running') {
      const root = [55, 61.7, 73.4][Math.floor(Math.random() * 3)];
      [1, 1.5, 2.378].forEach((m) => tone('sine', root * m * 2, root * m * 2.01, 0.035, 7, 11));
    }
    scheduleDrone(70 + Math.random() * 110);
  }, sec * 1000);
}
export function updateAudio(t, altitude, charge) {
  if (!ctx) return;
  const gust = 0.5 + 0.5 * Math.sin(t * 0.13) * Math.sin(t * 0.31 + 1);
  wind.gain.setTargetAtTime(0.1 + gust * 0.22 + Math.min(altitude / 300, 0.2), ctx.currentTime, 0.4);
  windF.frequency.setTargetAtTime(240 + gust * 380, ctx.currentTime, 0.5);
  humG.gain.setTargetAtTime(charge > 0 ? 0.015 + charge * 0.06 : 0, ctx.currentTime, 0.05);
  hum.frequency.setTargetAtTime(110 + charge * 330, ctx.currentTime, 0.05);
}
