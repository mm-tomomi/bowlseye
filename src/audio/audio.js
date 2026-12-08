import { store } from '../store.js';
import { synth, noiseBuffer } from './synth.js';

// Real recordings in ./files override the synthesized stand-ins, matched by file name.
const FILES = import.meta.glob('./files/*.{ogg,mp3,wav}', { eager: true, query: '?url', import: 'default' });
const urlFor = (name) => Object.entries(FILES).find(([p]) => p.split('/').pop().split('.')[0] === name)?.[1];

// Three buses: ambience, sfx, music. Nothing starts until the first click or key press.
class Audio {
  constructor() {
    this.vol = { ...store.get('settings') };
    this.samples = {};
    this.onMusicVolume = null;
    const wake = () => this.start();
    window.addEventListener('pointerdown', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
  }

  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.bus = {};
    for (const k of ['ambience', 'sfx', 'music']) {
      const g = (this.bus[k] = ctx.createGain());
      g.gain.value = this.vol[k];
      g.connect(ctx.destination);
    }
    for (const name of ['roll', 'impact', 'rim', 'bumper', 'gutter', 'launch', 'thud', 'click', 'ambience', 'music']) this._load(name);
    this._roll();
    this._ambience();
  }

  async _load(name) {
    const url = urlFor(name);
    if (!url) return;
    try {
      const buf = await (await fetch(url)).arrayBuffer();
      this.samples[name] = await this.ctx.decodeAudioData(buf);
      if (name === 'ambience' || name === 'music' || name === 'roll') this._loop(name);
    } catch {
      /* keep the synthesized version */
    }
  }

  // swap a synthesized loop for the recording once it has decoded
  _loop(name) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.samples[name];
    src.loop = true;
    if (name === 'roll') {
      this.rollSrc?.stop();
      this.rollSrc = src;
      src.connect(this.rollGain);
    } else {
      if (name === 'ambience') this.ambStop?.();
      src.connect(this.bus[name]);
    }
    src.start();
  }

  setVolume(kind, v) {
    this.vol[kind] = v;
    store.set('settings', { ...this.vol });
    if (this.bus) this.bus[kind].gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
    if (kind === 'music') this.onMusicVolume?.(v);
  }

  // one-shot effect; strength 0..1
  play(name, strength = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const s = Math.max(0.05, Math.min(1, strength));
    const buf = this.samples[name];
    if (buf) {
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      g.gain.value = s;
      src.connect(g).connect(this.bus.sfx);
      src.start();
    } else synth[name]?.(this.ctx, this.bus.sfx, s);
  }

  // continuous rolling rumble: speed in m/s, surface 'lane' | 'gutter' | 'ramp' | null
  roll(speed, surface) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = surface && speed > 0.2;
    const k = Math.min(1, speed / 13);
    this.rollGain.gain.setTargetAtTime(on ? (0.25 + k * 0.75) * (surface === 'gutter' ? 0.8 : 1) : 0, t, 0.05);
    if (this.rollFilter) {
      this.rollFilter.frequency.setTargetAtTime(surface === 'gutter' ? 900 : 140 + k * 320, t, 0.08);
      this.rollFilter.Q.setTargetAtTime(surface === 'gutter' ? 3 : 0.6, t, 0.08);
    }
    if (this.rollSrc) this.rollSrc.playbackRate.setTargetAtTime(0.7 + k * 0.6, t, 0.08);
  }

  _roll() {
    const ctx = this.ctx;
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    this.rollGain.connect(this.bus.sfx);
    if (urlFor('roll')) return; // the recording will attach itself
    this.rollFilter = ctx.createBiquadFilter();
    this.rollFilter.type = 'lowpass';
    this.rollFilter.connect(this.rollGain);
    this.rollSrc = ctx.createBufferSource();
    this.rollSrc.buffer = noiseBuffer(ctx, 3, 'brown');
    this.rollSrc.loop = true;
    this.rollSrc.connect(this.rollFilter);
    this.rollSrc.start();
  }

  _ambience() {
    if (urlFor('ambience')) return;
    this.ambStop = synth.ambience(this.ctx, this.bus.ambience);
  }
}

export const audio = new Audio();
