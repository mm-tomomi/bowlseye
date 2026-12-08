// Synthesized stand-ins, used for any sound that has no recording in ./files.

export function noiseBuffer(ctx, seconds, color = 'white') {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (color === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  // crossfade the seam so loops do not click
  const f = Math.min(2000, n >> 2);
  for (let i = 0; i < f; i++) d[i] = (d[i] * i) / f + (d[n - f + i] * (f - i)) / f;
  return buf;
}

let white = null;
const whiteOf = (ctx) => (white ||= noiseBuffer(ctx, 1));

function thump(ctx, out, { f0, f1, dur, gain }) {
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function burst(ctx, out, { type = 'lowpass', f0, f1 = f0, q = 0.7, dur, gain, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  const flt = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = whiteOf(ctx);
  s.loop = true;
  flt.type = type;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f0, t);
  flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(flt).connect(g).connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

export const synth = {
  // ball into the board: heavy body thud plus the slap of the face
  impact(ctx, out, s) {
    thump(ctx, out, { f0: 110, f1: 42, dur: 0.32, gain: 0.9 * s });
    burst(ctx, out, { f0: 1400, f1: 300, dur: 0.12, gain: 0.5 * s });
  },
  rim(ctx, out, s) {
    thump(ctx, out, { f0: 320, f1: 140, dur: 0.14, gain: 0.5 * s });
    burst(ctx, out, { type: 'bandpass', f0: 2600, q: 6, dur: 0.22, gain: 0.5 * s });
  },
  bumper(ctx, out, s) {
    thump(ctx, out, { f0: 210, f1: 90, dur: 0.12, gain: 0.7 * s });
    burst(ctx, out, { type: 'bandpass', f0: 900, q: 2, dur: 0.07, gain: 0.4 * s });
  },
  gutter(ctx, out, s) {
    thump(ctx, out, { f0: 150, f1: 60, dur: 0.2, gain: 0.8 * s });
    burst(ctx, out, { type: 'bandpass', f0: 700, q: 3, dur: 0.16, gain: 0.4 * s });
  },
  launch(ctx, out, s) {
    burst(ctx, out, { type: 'bandpass', f0: 300, f1: 1500, q: 1.2, dur: 0.45, gain: 0.3 * s });
  },
  thud(ctx, out, s) {
    thump(ctx, out, { f0: 95, f1: 45, dur: 0.2, gain: 0.8 * s });
    burst(ctx, out, { f0: 500, f1: 200, dur: 0.06, gain: 0.25 * s });
  },
  // ball into goo
  splat(ctx, out, s) {
    thump(ctx, out, { f0: 130, f1: 38, dur: 0.28, gain: 0.8 * s });
    burst(ctx, out, { f0: 1100, f1: 160, q: 2.5, dur: 0.3, gain: 0.55 * s });
    burst(ctx, out, { type: 'bandpass', f0: 500, f1: 1400, q: 5, dur: 0.12, gain: 0.3 * s, delay: 0.1 });
  },
  click(ctx, out, s) {
    thump(ctx, out, { f0: 900, f1: 500, dur: 0.045, gain: 0.18 * s });
  },
  // room tone plus the odd distant ball on another lane; returns a stop function
  ambience(ctx, out) {
    const hum = ctx.createBufferSource();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    hum.buffer = noiseBuffer(ctx, 4, 'brown');
    hum.loop = true;
    flt.type = 'lowpass';
    flt.frequency.value = 260;
    g.gain.value = 0.35;
    hum.connect(flt).connect(g).connect(out);
    hum.start();
    let timer;
    const far = () => {
      const pan = ctx.createStereoPanner();
      const fg = ctx.createGain();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      fg.gain.value = 0.25 + Math.random() * 0.2;
      pan.connect(fg).connect(out);
      const len = 1.4 + Math.random();
      burst(ctx, pan, { f0: 140, f1: 260, dur: len, gain: 0.5 });
      burst(ctx, pan, { f0: 500, f1: 180, dur: 0.25, gain: 0.5, delay: len });
      timer = setTimeout(far, 5000 + Math.random() * 9000);
    };
    timer = setTimeout(far, 3000);
    return () => {
      clearTimeout(timer);
      hum.stop();
    };
  },
};
