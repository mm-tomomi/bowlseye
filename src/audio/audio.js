import { store } from '../store.js';
import { synth, noiseBuffer } from './synth.js';

// Real recordings in ./files override the synthesized stand-ins, matched by file name.
const FILES = import.meta.glob('./files/*.{ogg,mp3,wav}', { eager: true, query: '?url', import: 'default' });
const urlFor = (name) => Object.entries(FILES).find(([p]) => p.split('/').pop().split('.')[0] === name)?.[1];

// Credit shown beside the music slider (the licence requires it); change it with files/music.*
const TRACK = 'CAREFREE · KEVIN MACLEOD';

// Three buses: ambience, sfx, music. Nothing starts until the first click or key press.
class Audio {
  constructor() {
    this.vol = { ...store.get('settings') };
    this.samples = {};
    this.amb = 'ambience'; // which ambience loop should be playing
    this.track = urlFor('music') ? TRACK : '';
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
    for (const name of ['roll', 'impact', 'rim', 'bumper', 'gutter', 'launch', 'thud', 'click', 'coin', 'smash', 'block', 'rock']) this._load(name);
    this._roll();
    this._ambience();
    this._music();
  }

  // the music track is streamed rather than decoded whole, to keep memory small
  _music() {
    const url = urlFor('music');
    if (!url) return;
    const el = (this.musicEl = new window.Audio(url));
    el.loop = true;
    this.ctx.createMediaElementSource(el).connect(this.bus.music);
    if (!this.musicHeld) el.play().catch(() => {});
  }

  // step aside while the player's own YouTube music is on
  holdMusic(on) {
    this.musicHeld = on;
    if (!this.musicEl) return;
    if (on) this.musicEl.pause();
    else this.musicEl.play().catch(() => {});
  }

  async _load(name) {
    const url = urlFor(name);
    if (!url || this.samples[name]) return;
    try {
      const buf = await (await fetch(url)).arrayBuffer();
      this.samples[name] = await this.ctx.decodeAudioData(buf);
      if (name === 'roll') this._loop(name);
    } catch {
      /* keep the synthesized version */
    }
  }

  // Each course has its own background loop: files/ambience-<course>.*, else the alley's.
  setAmbience(course) {
    const name = urlFor('ambience-' + course) ? 'ambience-' + course : 'ambience';
    if (name === this.amb) return;
    this.amb = name;
    if (this.ctx) this._ambience();
  }

  // swap a synthesized loop for the recording once it has decoded
  _loop(name) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.samples[name];
    src.loop = true;
    if (/\.mp3$/.test(urlFor(name))) {
      // skip the encoder padding at each end of an mp3 so the loop has no gap
      src.loopStart = 0.08;
      src.loopEnd = src.buffer.duration - 0.08;
    }
    if (name === 'roll') {
      this.rollSrc?.stop();
      this.rollSrc = src;
      src.connect(this.rollGain);
    } else {
      // crossfade from whatever ambience was playing
      const t = this.ctx.currentTime;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.8);
      src.connect(g).connect(this.bus.ambience);
      this.ambStop?.();
      this.ambStop = () => {
        g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
        src.stop(this.ctx.currentTime + 1.5);
      };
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
    if (this.rollSrc) this.rollSrc.playbackRate.setTargetAtTime((0.7 + k * 0.6) * (!this.rollFilter && surface === 'gutter' ? 1.35 : 1), t, 0.08);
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

  async _ambience() {
    const name = this.amb;
    if (!urlFor(name)) {
      this.ambStop ||= synth.ambience(this.ctx, this.bus.ambience);
      return;
    }
    await this._load(name);
    if (this.amb === name && this.samples[name]) this._loop(name);
  }
}

export const audio = new Audio();
