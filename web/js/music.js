// Background music: a small step sequencer that composes a tune for every
// level from the level's seed and its world's key, mode and tempo. The
// intensity follows the action: 0 title, 1 fortress, 2 space, 3 boss.

import { rng } from './rng.js';

const MODES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

const PROGRESSIONS = [
  [0, 5, 3, 4], [0, 3, 6, 4], [0, 6, 5, 6], [0, 2, 5, 4], [0, 5, 6, 4], [0, 3, 4, 3], [0, 6, 3, 4], [5, 3, 0, 4],
];

const KICKS = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
  [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
];
const BASSES = [
  [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0],
  [1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1],
  [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0],
];

export const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.song = null;
    this.timer = null;
    this.intensity = 1;
    this.targetIntensity = 1;
  }

  // compose builds the song of a level: seed, music settings of the world,
  // and the index of the level inside the world.
  compose(seed, m, k = 0) {
    const r = rng(seed);
    const mode = MODES[m.mode] || MODES.minor;
    const prog = PROGRESSIONS[Math.floor(r() * PROGRESSIONS.length)];
    const tempo = m.tempo + k * 3;
    // a two-bar motif in scale degrees (null = rest), varied on repeat
    const motif = [];
    let deg = r.int(0, 4);
    for (let i = 0; i < 32; i++) {
      if (r() < (i % 4 === 0 ? 0.85 : i % 2 === 0 ? 0.5 : 0.25)) {
        deg += r.pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]);
        deg = Math.max(-2, Math.min(9, deg));
        motif.push({ deg, len: r.pick([1, 2, 2, 3, 4]) });
      } else motif.push(null);
    }
    const arpShape = r.pick([[0, 1, 2, 1], [0, 2, 1, 2], [0, 1, 2, 3], [2, 1, 0, 1], [0, 2, 3, 2]]);
    return {
      root: m.root, mode, prog, tempo, motif, arpShape,
      lead: m.lead || 'square',
      kick: KICKS[(m.flavor + r.int(0, 1)) % KICKS.length],
      bass: BASSES[r.int(0, BASSES.length - 1)],
      swing: r() < 0.3 ? 0.06 : 0,
      hatOpen: r() < 0.5,
    };
  }

  play(song, intensity = 1) {
    this.stop();
    this.song = song;
    this.intensity = this.targetIntensity = intensity;
    const a = this.audio;
    if (!a.ctx) return;
    this.step = 0;
    this.next = a.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.tick(), 25);
  }

  setIntensity(i) { this.targetIntensity = i; }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  tick() {
    const a = this.audio;
    const c = a.ctx;
    if (!c || !this.song || c.state !== 'running') return;
    const song = this.song;
    const intense = this.intensity;
    const tempo = song.tempo * (intense === 3 ? 1.08 : 1);
    const dt = 60 / tempo / 4;
    while (this.next < c.currentTime + 0.14) {
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16) % 8;
      if (s === 0 && bar % 2 === 0) this.intensity = this.targetIntensity;
      const t = this.next + (s % 2 ? song.swing * dt * 2 : 0);
      this.voices(t, s, bar, dt);
      this.next += dt;
      this.step++;
    }
  }

  note(deg, oct = 0) {
    const song = this.song;
    const m = song.mode;
    const o = Math.floor(deg / 7);
    const d = ((deg % 7) + 7) % 7;
    return song.root + m[d] + 12 * (o + oct);
  }

  voices(t, s, bar, dt) {
    const a = this.audio;
    const out = a.music;
    const song = this.song;
    const I = this.intensity;
    const chord = song.prog[Math.floor(bar / 2) % 4];
    // drums
    if (I >= 1) {
      if (song.kick[s] || (I === 3 && s % 4 === 0)) this.kick(t, out);
      if (s === 4 || s === 12) this.snare(t, out, 0.22);
      if (I >= 2 && s === 15 && bar % 2 === 1) this.snare(t, out, 0.12);
      const hat = I >= 2 || s % 2 === 0;
      if (hat) this.hat(t, out, s % 4 === 2 ? 0.08 : 0.04, song.hatOpen && s % 8 === 6 ? 0.12 : 0.035);
    } else if (s === 0 && bar % 2 === 0) {
      this.kick(t, out, 0.4);
    }
    // bass
    if (I >= 1 && song.bass[s]) {
      const n = this.note(chord, -2) + (s % 8 === 6 && I >= 2 ? 12 : 0);
      this.bass(t, out, midi(n), dt * 1.6);
    }
    // pad on chord changes
    if (s === 0 && bar % 2 === 0) {
      const notes = [0, 2, 4].map((k) => midi(this.note(chord + k, 0)));
      this.pad(t, out, notes, dt * 32, I === 0 ? 0.05 : 0.035);
    }
    // arpeggio
    if (I === 0 ? s % 4 === 0 : I >= 1 && (I >= 2 || s % 2 === 0)) {
      const k = song.arpShape[(s / (I >= 2 ? 1 : 2)) % 4 | 0];
      const n = this.note(chord + k * 2, 1);
      a.tone({ type: 'triangle', f0: midi(n), dur: dt * 0.9, vol: I === 0 ? 0.05 : 0.035, out, echo: 0.25 });
    }
    // lead melody in the second half of the loop (and always in the boss)
    if (I >= 2 && (bar >= 4 || I === 3)) {
      const m = song.motif[((bar % 2) * 16 + s) % 32];
      if (m) {
        const n = this.note(m.deg + (bar >= 6 && m.deg < 5 ? 2 : 0), 1);
        a.tone({ type: song.lead, f0: midi(n), dur: dt * m.len * 0.95, vol: 0.045, attack: 0.01, out, echo: 0.35 });
      }
    }
  }

  kick(t, out, v = 0.7) {
    const c = this.audio.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
  }

  snare(t, out, v) {
    const a = this.audio;
    const c = a.ctx;
    const s = c.createBufferSource();
    s.buffer = a.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + 0.2);
    const o = c.createOscillator();
    const og = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    og.gain.setValueAtTime(v * 0.8, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + 0.12);
  }

  hat(t, out, v, len) {
    const a = this.audio;
    const c = a.ctx;
    const s = c.createBufferSource();
    s.buffer = a.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7500;
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + len + 0.02);
  }

  bass(t, out, f, len) {
    const c = this.audio.ctx;
    const o = c.createOscillator();
    const fl = c.createBiquadFilter();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.value = f;
    fl.type = 'lowpass';
    fl.Q.value = 6;
    fl.frequency.setValueAtTime(1400, t);
    fl.frequency.exponentialRampToValueAtTime(220, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(fl).connect(g).connect(out);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  pad(t, out, notes, len, v) {
    const c = this.audio.ctx;
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 1100;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + len * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    fl.connect(g).connect(out);
    for (const f of notes) {
      for (const det of [-7, 7]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(fl);
        o.start(t);
        o.stop(t + len + 0.05);
      }
    }
  }
}
