// Battlefield audio (WebAudio): real recordings of weapons, blasts, engines, steps and weather (sounds/sfx.wav, packed
// by tools/make-sounds.py), and the same sounds made from noise until those are loaded, or if they can't be.
import { clamp, rand, pick } from './util.js';
import { BANK } from './soundbank.js';

const SHOT = {
  rifle: { freq: 1700, dur: 0.14, body: 0.9, bodyFreq: 150, vol: 0.55, tail: 0.35 },
  smg: { freq: 2300, dur: 0.1, body: 0.6, bodyFreq: 190, vol: 0.45, tail: 0.25 },
  lmg: { freq: 1300, dur: 0.17, body: 1.1, bodyFreq: 120, vol: 0.6, tail: 0.4 },
  sniper: { freq: 1100, dur: 0.32, body: 1.4, bodyFreq: 95, vol: 0.85, tail: 0.8 },
  pistol: { freq: 2600, dur: 0.09, body: 0.5, bodyFreq: 210, vol: 0.4, tail: 0.2 },
  shotgun: { freq: 900, dur: 0.26, body: 1.6, bodyFreq: 85, vol: 0.8, tail: 0.6 },
  heavy: { freq: 1000, dur: 0.22, body: 1.5, bodyFreq: 90, vol: 0.75, tail: 0.6 },
};
export const SHOT_SOUNDS = Object.keys(SHOT);
// The recordings of each: close up, far off, loudness, how fast it is played (a smaller or bigger gun)
const RSHOT = {
  rifle: ['rifle', 'farRifle', 0.62, 1], smg: ['smg', 'farRifle', 0.55, 1.12], lmg: ['lmg', 'farLmg', 0.66, 1],
  sniper: ['sniper', 'farBig', 0.9, 1], pistol: ['pistol', 'farRifle', 0.5, 1.2], shotgun: ['shotgun', 'farBig', 0.82, 1.05],
  heavy: ['heavy', 'farBig', 0.85, 0.85],
};
// loudness of each handling sound
const RFOLEY = { release: 0.28, grab: 0.09, out: 0.3, in: 0.32, charge: 0.36, slide: 0.4, bolt: 0.28, pump: 0.32, shell: 0.4, cover: 0.3, belt: 0.3, drop: 0.16 };

// Foley recipes: [delay s, 'click' (band-passed noise) | 'low' (low-passed noise) | 'tone', freq, dur, vol, sweepTo]
const FOLEY = {
  release: [[0, 'click', 2400, 0.025, 0.5], [0.02, 'low', 700, 0.08, 0.25]],
  grab: [[0, 'low', 500, 0.14, 0.35], [0.05, 'click', 1300, 0.04, 0.15]],
  out: [[0, 'click', 1500, 0.07, 0.6, 900], [0.05, 'click', 2600, 0.03, 0.35]],
  drop: [[0.32, 'low', 380, 0.08, 0.7], [0.33, 'tone', 2900, 0.06, 0.12], [0.45, 'low', 450, 0.05, 0.35], [0.46, 'tone', 3300, 0.04, 0.06]],
  in: [[0, 'click', 1100, 0.06, 0.45, 1900], [0.07, 'click', 3000, 0.035, 0.9], [0.075, 'tone', 420, 0.05, 0.3]],
  charge: [[0, 'click', 1200, 0.1, 0.55, 2600], [0.14, 'click', 2200, 0.05, 1.0], [0.14, 'tone', 260, 0.08, 0.45]],
  slide: [[0, 'click', 2600, 0.04, 0.9], [0, 'tone', 380, 0.06, 0.35]],
  bolt: [[0, 'click', 3000, 0.03, 0.6], [0.12, 'click', 1100, 0.1, 0.5, 2100], [0.34, 'click', 2000, 0.09, 0.5, 1000], [0.52, 'click', 2800, 0.035, 0.8], [0.52, 'tone', 300, 0.06, 0.3]],
  pump: [[0, 'click', 900, 0.1, 0.8, 1600], [0.16, 'click', 1500, 0.09, 0.9, 800], [0.25, 'tone', 240, 0.07, 0.45]],
  shell: [[0, 'low', 600, 0.05, 0.4], [0.03, 'click', 1900, 0.04, 0.6], [0.035, 'tone', 1600, 0.03, 0.1]],
  cover: [[0, 'click', 2200, 0.04, 0.8], [0.12, 'click', 900, 0.08, 0.5, 1400], [0.18, 'tone', 240, 0.08, 0.3]],
  belt: [[0, 'click', 3200, 0.2, 0.35, 2400], [0.22, 'click', 1800, 0.04, 0.7], [0.3, 'click', 2400, 0.05, 1.0], [0.3, 'tone', 220, 0.09, 0.4]],
};

// IMA ADPCM: 4 bits a sample, in blocks of 256 bytes that hold 505
const STEP = new Int16Array([7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767]);
function unpack(bytes, at, out) {
  const n = out.length;
  for (let i = 0; i < n; at += 256) {
    let v = (bytes[at] | bytes[at + 1] << 8) << 16 >> 16, k = bytes[at + 2];
    out[i++] = v / 32768;
    for (let b = at + 4; b < at + 256 && i < n; b++) {
      for (let q = bytes[b], h = 0; h < 2 && i < n; h++, q >>= 4) {
        const s = STEP[k], c = q & 7;
        let d = s >> 3;
        if (c & 1) d += s >> 2;
        if (c & 2) d += s >> 1;
        if (c & 4) d += s;
        v += q & 8 ? -d : d;
        v = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
        k += c < 4 ? -1 : (c - 3) * 2;
        k = k < 0 ? 0 : k > 88 ? 88 : k;
        out[i++] = v / 32768;
      }
    }
  }
}

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.clips = {};    // recordings by name: every take of each
    this.hard = null;   // (x, y, z) => standing on something hard, for the sound of steps
    this.volume = 0.8;
    this.lx = 0; this.ly = 0; this.lz = 0; this.lyaw = 0;
    this.voices = 0;
    this.engine = null;
    this.ambientOn = false;
    this.nextDistant = 2;
  }

  unlock() {
    this._playbackSession();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4;
      comp.attack.value = 0.003; comp.release.value = 0.25;
      // a close explosion dulls everything for a few seconds (shellShock)
      this.dull = ctx.createBiquadFilter();
      this.dull.type = 'lowpass';
      this.dull.frequency.value = 20000;
      this.comp = comp;
      this.master.connect(this.dull).connect(comp).connect(ctx.destination);
      // Shared white noise
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // Outdoor reverb tail
      this.reverb = ctx.createConvolver();
      const irLen = Math.floor(ctx.sampleRate * 2.4);
      const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (i < 400 ? i / 400 : 1);
        }
      }
      this.reverb.buffer = ir;
      this.reverbGain = ctx.createGain();
      this.reverbGain.gain.value = 0.5;
      this.reverb.connect(this.reverbGain).connect(this.master);
      this._startWind();
      this._loadBank();
    }
    this.resume();
    // iOS stops the sound when a call, Siri or another app takes over, or the game goes to the background, and
    // doesn't start it again by itself ("interrupted" or "suspended"): any touch, coming back to the front, or the
    // app saying the interruption is over starts it again
    if (!this._wake) {
      this._wake = () => this.resume();
      for (const ev of ['touchend', 'pointerup', 'keydown']) window.addEventListener(ev, this._wake, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.resume(); });
      window.addEventListener('pageshow', this._wake);
      window.addEventListener('focus', this._wake);
      window.__sfResumeAudio = this._wake;
    }
  }

  // iOS plays a page's sound as "ambient": the silent switch mutes it whatever the volume (the app's own audio
  // setting doesn't reach the page, which plays from another process). A page that says its sound is "playback" is
  // heard with the switch on: the Audio Session API (iOS 16.4 and later); before it, a silent sound looping in an
  // <audio> element (once one plays, the page's sound counts as playback). Needs a touch the first time.
  _playbackSession() {
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* not here */ }
    if (navigator.audioSession || this._silentEl) return;
    const ua = navigator.userAgent || '';
    if (!(/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))) return;
    // a quarter of a second of silence: 8 kHz, 8 bits
    const n = 2000, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
    const tag = (o, t) => { for (let i = 0; i < 4; i++) b[o + i] = t.charCodeAt(i); };
    tag(0, 'RIFF'); v.setUint32(4, 36 + n, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
    v.setUint16(32, 1, true); v.setUint16(34, 8, true); tag(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
    let bin = '';
    for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
    const el = document.createElement('audio');
    el.setAttribute('playsinline', '');
    el.setAttribute('x-webkit-airplay', 'deny');
    el.loop = true;
    el.src = 'data:audio/wav;base64,' + btoa(bin);
    this._silentEl = el;
    try { const r = el.play(); if (r && r.catch) r.catch(() => { this._silentEl = null; }); } catch (e) { this._silentEl = null; }
  }

  resume() {
    if (!this._silentEl || navigator.audioSession) this._playbackSession();
    const c = this.ctx;
    if (!c || c.state === 'running' || c.state === 'closed') return;
    try { const r = c.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not now */ }
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setListener(x, y, z, yaw) {
    this.lx = x; this.ly = y; this.lz = z; this.lyaw = yaw;
  }

  // The recordings: 1 MB in one file, unpacked a few at a time so that no frame waits for them
  async _loadBank() {
    let bytes = null, data = 0;
    try {
      const r = await fetch('sounds/sfx.wav');
      if (!r.ok) return;
      bytes = new Uint8Array(await r.arrayBuffer());
      for (let o = 12; o + 8 < bytes.length;) {
        const len = bytes[o + 4] | bytes[o + 5] << 8 | bytes[o + 6] << 16 | bytes[o + 7] << 24;
        if (bytes[o] === 100 && bytes[o + 1] === 97 && bytes[o + 2] === 116 && bytes[o + 3] === 97) { data = o + 8; break; } // "data"
        o += 8 + len + (len & 1);
      }
    } catch (e) { return; }
    if (!data) return;
    const names = Object.keys(BANK);
    const some = () => {
      const t0 = performance.now();
      while (names.length && performance.now() - t0 < 5) {
        const name = names.shift(), [block, n, rate] = BANK[name];
        try {
          if (data + block * 256 >= bytes.length) return;
          const buf = this.ctx.createBuffer(1, n, rate);
          unpack(bytes, data + block * 256, buf.getChannelData(0));
          const key = name.replace(/\d$/, '');
          (this.clips[key] || (this.clips[key] = [])).push(buf);
        } catch (e) { return; }
      }
      if (names.length) { setTimeout(some, 16); return; }
      // what was already going round, made from noise, starts again with the recordings
      for (const w of [this.wind, this.rain, this.engine]) if (w) for (const n of w.n) { try { n.stop(); } catch (e) { /* not started */ } }
      this.rain = this.engine = null;
      this._startWind();
    };
    some();
  }

  // Plays one of the recordings of a sound, each time a little different. False if there isn't one (yet)
  _rec(name, gain, pan = 0, wet = 0, rate = 1, cut = 0, delay = 0, vary = 0.04, dur = 0) {
    const takes = this.clips[name];
    if (!takes) return false;
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = takes.length > 1 ? takes[Math.floor(Math.random() * takes.length)] : takes[0];
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    const out = this._out(gain, pan, wet);
    if (cut > 0 && cut < 12000) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.5;
      src.connect(lp).connect(out);
    } else src.connect(out);
    if (dur) src.start(ctx.currentTime + delay, 0, dur); else src.start(ctx.currentTime + delay);
    this._track(src);
    return true;
  }

  // A recording that goes round and round (an engine): { name, src, lp, g, pan }, silent until g's gain is set; null if
  // there isn't one (yet). end(voice) fades it out and stops it
  loop(name, panned = false) {
    const takes = this.ready && this.clips[name];
    if (!takes) return null;
    const ctx = this.ctx, src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = takes[0]; src.loop = true;
    lp.type = 'lowpass'; lp.frequency.value = 9000; lp.Q.value = 0.5;
    g.gain.value = 0;
    src.connect(lp).connect(g);
    const pan = panned && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) g.connect(pan).connect(this.master); else g.connect(this.master);
    src.start(ctx.currentTime, Math.random() * takes[0].duration);
    return { name, src, lp, g, pan, n: [src] };
  }

  end(v, fade = 0.12) {
    const t = this.ctx.currentTime;
    v.g.gain.setTargetAtTime(0, t, fade);
    try { v.src.stop(t + fade * 6); } catch (e) { /* stopped */ }
  }

  // too faint to be heard over everything else going on: not worth playing
  _lost(loud) { const v = this.voices; return v > 16 && loud < (v - 16) * (v > 32 ? 0.01 : 0.004); }
  // how long the sound takes to get here (340 m a second), and how dull the air makes it
  _late(d) { return d < 25 ? 0 : Math.min(2, d / 340); }
  _air(d) { return d < 20 ? 0 : 1100 + 13000 * Math.exp(-d / 110); }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  _spatial(x, y, z, maxDist) {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > maxDist) return null;
    const gain = 1 / (1 + dist * 0.045) * (1 - dist / maxDist);
    // listener right vector for yaw: (cos yaw, 0, -sin yaw)
    const rx = Math.cos(this.lyaw), rz = -Math.sin(this.lyaw);
    const pan = dist > 0.5 ? clamp((dx * rx + dz * rz) / dist, -1, 1) * 0.85 : 0;
    return { gain, pan, dist };
  }

  _out(gain, pan, wet) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = gain;
    let last = g;
    if (Math.abs(pan) < 0.02) g.gain.value = gain * 0.707; // (as loud as a panner in the middle makes it, without one)
    else if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      last = p;
    }
    last.connect(this.master);
    if (wet > 0.03) {
      const w = ctx.createGain();
      w.gain.value = wet;
      last.connect(w).connect(this.reverb);
    }
    return g;
  }

  _noise(t, dur) {
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    n.start(t, Math.random() * Math.max(0, 1.9 - dur), dur + 0.05);
    this._track(n);
    return n;
  }

  _track(node) {
    this.voices++;
    node.onended = () => { this.voices--; };
  }

  _env(t, peak, attack, decay) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  shot(kind, x, y, z, own = false) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 700);
    if (!s) return;
    if (!own && this.voices > 60) return;
    const R = RSHOT[kind] || RSHOT.rifle;
    if (this.clips[R[0]] && this.clips[R[1]]) {
      if (own) {
        this._rec(R[0], R[2] * 1.15, 0, 0.08, R[3]);
        if (Math.random() < 0.7) this._rec('brass', 0.045, 0.25, 0, 1, 0, rand(0.35, 0.55), 0.15);
        return;
      }
      // close up the crack of the gun itself, far off the dull pop and its echo (in between now one, now the other).
      // In the thick of a battle the faint ones go unheard, and the echoes too: they aren't played
      const d = s.dist, v = this.voices, loud = s.gain * R[2];
      if (this._lost(loud)) return;
      const dur = v > 12 ? 0.4 : 0;
      if (Math.random() > (d - 70) / 130) this._rec(R[0], loud, s.pan, v > 12 ? 0 : 0.08 + Math.min(0.3, d / 300), R[3], this._air(d), this._late(d), 0.05, dur);
      else this._rec(R[1], loud * 1.5, s.pan, v > 12 ? 0 : 0.35, R[3], 0, this._late(d), 0.05, dur);
      return;
    }
    const p = SHOT[kind] || SHOT.rifle;
    const ctx = this.ctx, t = ctx.currentTime;
    const far = clamp(s.dist / 260, 0, 1);
    const out = this._out(s.gain * p.vol * (own ? 1.1 : 1), s.pan, 0.15 + far * 0.9 + (own ? p.tail * 0.3 : 0));
    const n = this._noise(t, p.dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = p.freq * (1 - far * 0.55) * rand(0.9, 1.1); bp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 11000 - far * 9500;
    const env = this._env(t, 1.6, 0.002, p.dur * (1 + far));
    n.connect(bp).connect(lp).connect(env).connect(out);
    if (s.dist < 120) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(p.bodyFreq, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      const og = this._env(t, p.body * (1 - s.dist / 120), 0.002, 0.16);
      o.connect(og).connect(out);
      o.start(t); o.stop(t + 0.2);
      this._track(o);
    }
  }

  explosion(x, y, z, size = 1) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 1200);
    if (!s) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const far = clamp(s.dist / 400, 0, 1);
    if (this.clips.blast && this.clips.farBlast) {
      const d = s.dist, k = clamp((d - 90) / 260, 0, 1), v = clamp(s.gain * 1.5 * size, 0, 1.9), rate = clamp(1.14 - size * 0.14, 0.7, 1.15), late = this._late(d);
      if (this._lost(v)) return;
      const n = this.voices, dur = n > 10 && v < 0.4 ? 1.3 : 0; // (in the thick of it without the long rumble)
      if (k < 0.5 || (k < 1 && n < 10)) this._rec('blast', v * Math.sqrt(1 - k), s.pan, 0.15 + far * 0.4, rate, this._air(d), late, 0.07, dur);
      if (k >= 0.5 || (k > 0 && n < 10)) this._rec('farBlast', v * 1.5 * Math.sqrt(k), s.pan, 0.35, rate, 0, late, 0.07, dur);
      return;
    }
    const out = this._out(clamp(s.gain * 1.6 * size, 0, 2.2), s.pan, 0.4 + far);
    const n = this._noise(t, 2.2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200 * (1 - far * 0.7), t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 1.8);
    const env = this._env(t, 1.8, 0.004, 1.9);
    n.connect(lp).connect(env).connect(out);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(24, t + 0.8);
    const og = this._env(t, 1.8 * (1 - far * 0.6), 0.004, 0.9);
    o.connect(og).connect(out);
    o.start(t); o.stop(t + 1);
    this._track(o);
  }

  // a blast close by: your ears ring and everything sounds far away for a few seconds (a = 0..1, how close)
  shellShock(a) {
    if (!this.ready || a < 0.12) return;
    const ctx = this.ctx, t = ctx.currentTime, f = this.dull.frequency;
    const low = 1800 - 1450 * a, back = 1.4 + a * 4;
    f.cancelScheduledValues(t);
    f.setValueAtTime(low, t);
    f.setValueAtTime(low, t + back * 0.35);
    f.exponentialRampToValueAtTime(20000, t + back);
    if (this._ringUntil > t) return;
    this._ringUntil = t + back * 0.6;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(3500 + Math.random() * 600, t);
    const g = this._env(t, 0.012 + a * 0.05, 0.06, back * 0.9);
    o.connect(g).connect(this.comp);
    o.start(t); o.stop(t + back + 0.2);
    this._track(o);
  }

  // out of breath after a long sprint (a = 0..1)
  breath(a, inhale) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, d = inhale ? 0.42 : 0.5;
    const n = this._noise(t, d + 0.1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(inhale ? 1500 : 900, t);
    bp.frequency.linearRampToValueAtTime(inhale ? 2000 : 650, t + d);
    bp.Q.value = 1.4;
    const g = this._env(t, 0.03 + a * 0.07, inhale ? 0.12 : 0.05, d);
    n.connect(bp).connect(g).connect(this.master);
  }

  crumble(x, y, z, big = false) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 500);
    if (!s) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const dur = big ? 3.2 : 1.1;
    if (this._rec('rubble', s.gain * (big ? 1.3 : 0.7), s.pan, 0.2, big ? 0.62 : 1, this._air(s.dist), this._late(s.dist), 0.12)) {
      if (big) { this._rec('rubble', s.gain * 0.9, s.pan, 0.2, 0.8, this._air(s.dist), this._late(s.dist) + 0.7, 0.12); this._rec('blast', s.gain * 0.5, s.pan, 0.2, 0.6, 500, this._late(s.dist)); }
      return;
    }
    const out = this._out(s.gain * (big ? 1.4 : 0.8), s.pan, 0.5);
    const n = this._noise(t, dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = big ? 500 : 900;
    const env = this._env(t, 1.2, 0.05, dur);
    n.connect(lp).connect(env).connect(out);
    // rattling debris
    for (let i = 0; i < (big ? 14 : 5); i++) {
      const tt = t + rand(0.05, dur * 0.8);
      const k = this._noise(tt, 0.08);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = rand(600, 2400); bp.Q.value = 3;
      const e = this._env(tt, rand(0.2, 0.6), 0.002, 0.08);
      k.connect(bp).connect(e).connect(out);
    }
  }

  // Rain: a hiss of drops with a soft roar under it, as loud as it rains; under a roof duller and further off
  setRain(level, cover = 0) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.rain) {
      if (level <= 0.01) return;
      const real = this.clips.rain;
      const n = ctx.createBufferSource();
      n.buffer = real ? real[0] : this.noiseBuf; n.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
      const g = ctx.createGain(); g.gain.value = 0;
      if (real) n.connect(lp); else { const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700; n.connect(hp).connect(lp); }
      lp.connect(g).connect(this.master);
      const n2 = ctx.createBufferSource();
      n2.buffer = this.noiseBuf; n2.loop = true; n2.playbackRate.value = 0.7;
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 420;
      const g2 = ctx.createGain(); g2.gain.value = 0;
      n2.connect(lp2).connect(g2).connect(this.master);
      n.start(); n2.start();
      this.rain = { n: [n, n2], lp, g, g2, loud: real ? 2.6 : 1, level: -1, cover: -1 };
    }
    const R = this.rain;
    if (Math.abs(level - R.level) < 0.01 && Math.abs(cover - R.cover) < 0.02) return;
    R.level = level; R.cover = cover;
    R.g.gain.setTargetAtTime(level * (0.085 - 0.05 * cover) * R.loud, t, 0.4);
    R.g2.gain.setTargetAtTime(level * level * 0.1, t, 0.4);
    R.lp.frequency.setTargetAtTime(7000 - 5200 * cover, t, 0.3);
  }

  // Thunder (far: 0 overhead .. 1 far off): a crack and a long rolling rumble, all round you
  thunder(far = 0.5) {
    if (!this.ready) return;
    if (this._rec('thunder', 0.75 - far * 0.45, 0, 0.3, 1.05 - far * 0.25, far < 0.45 ? 0 : 900, 0, 0.1)) {
      if (far < 0.45) this._rec('cannon', 0.4 - far * 0.5, 0, 0.3, 1.3);
      return;
    }
    const ctx = this.ctx, t = ctx.currentTime, dur = 3 + far * 3;
    const out = ctx.createGain(); out.gain.value = 0.55 - far * 0.3;
    out.connect(this.master);
    if (this.reverb) { const w = ctx.createGain(); w.gain.value = 0.5; out.connect(w).connect(this.reverb); }
    if (far < 0.45) {
      const k = this._noise(t, 0.4);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      k.connect(hp).connect(this._env(t, 0.9 - far, 0.002, 0.25)).connect(out);
    }
    const n = this._noise(t, dur + 0.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(420 - far * 220, t); lp.frequency.linearRampToValueAtTime(90, t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(1.6, t + 0.15 + far * 0.5);
    for (let i = 1; i < 5; i++) env.gain.linearRampToValueAtTime(rand(0.5, 1.4) * (1 - i / 6), t + 0.3 + far * 0.5 + i * dur / 6);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(lp).connect(env).connect(out);
  }

  // a skyscraper coming down: a deep roar that builds and goes on for as long as it falls, crashes in it
  collapse(x, y, z, dur = 10) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 3000);
    if (!s) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(clamp(s.gain * 2.2, 0, 2.4), s.pan, 0.6);
    const n = this._noise(t, dur + 2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(140, t); lp.frequency.linearRampToValueAtTime(420, t + dur * 0.6); lp.frequency.linearRampToValueAtTime(120, t + dur + 2);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(1, t + 1.2); env.gain.setValueAtTime(1, t + dur); env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 2);
    n.connect(lp).connect(env).connect(out);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(38, t); o.frequency.linearRampToValueAtTime(26, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.9, t + 1); og.gain.setValueAtTime(0.9, t + dur); og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.5);
    o.connect(og).connect(out);
    o.start(t); o.stop(t + dur + 2);
    this._track(o);
    if (this.clips.rubble) { for (let i = 0; i < dur * 1.6; i++) this._rec(Math.random() < 0.25 ? 'blast' : 'rubble', clamp(s.gain * 2.2, 0, 1.6) * rand(0.35, 0.8), s.pan, 0.25, rand(0.45, 0.8), this._air(s.dist), rand(0.3, dur)); return; }
    for (let i = 0; i < dur * 2.5; i++) {
      const tt = t + rand(0.3, dur);
      const k = this._noise(tt, 0.5);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = rand(150, 1400); bp.Q.value = 1.5;
      const e = this._env(tt, rand(0.3, 0.8), 0.01, rand(0.2, 0.6));
      k.connect(bp).connect(e).connect(out);
    }
  }

  cannon(x, y, z) {
    const s = this.ready && this.clips.cannon && this.clips.farBlast && this._spatial(x, y, z, 1200);
    if (s) {
      const d = s.dist, k = clamp((d - 120) / 260, 0, 1), v = clamp(s.gain * 1.35, 0, 1.25), late = this._late(d);
      if (this._lost(v)) return;
      if (k < 0.5) this._rec('cannon', v * Math.sqrt(1 - k), s.pan, 0.15 + k * 0.3, 1, this._air(d), late);
      else this._rec('farBlast', v * 1.6 * Math.sqrt(k), s.pan, 0.35, 1.15, 0, late, 0.04, this.voices > 10 ? 1.3 : 0);
      return;
    }
    this.explosion(x, y, z, 0.8);
    this.shot('sniper', x, y, z);
  }

  launch(x, y, z) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 400);
    if (!s || this._rec('launch', s.gain * 0.5, s.pan, 0.12, 1, this._air(s.dist), this._late(s.dist))) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(s.gain * 0.9, s.pan, 0.3);
    const n = this._noise(t, 0.9);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.5);
    const env = this._env(t, 1, 0.01, 0.8);
    n.connect(bp).connect(env).connect(out);
  }

  impact(x, y, z, metal) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 40);
    if (!s || this.voices > 50) return;
    if (this._rec(metal ? 'metal' : 'stone', s.gain * (metal ? 0.18 : 0.4), s.pan, 0, metal ? 1.35 : 0.75, 0, 0, 0.18)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(s.gain * 0.35, s.pan, 0.05);
    const n = this._noise(t, 0.06);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = metal ? 3800 : 900; bp.Q.value = metal ? 6 : 1.2;
    const env = this._env(t, 1, 0.001, metal ? 0.12 : 0.05);
    n.connect(bp).connect(env).connect(out);
  }

  whiz(x, y, z) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 30);
    if (!s || this._rec('whiz', 0.5, s.pan, 0.05, 1.05, 0, 0, 0.22)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(0.5, s.pan, 0.05);
    const n = this._noise(t, 0.16);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 4;
    bp.frequency.setValueAtTime(rand(2500, 4000), t);
    bp.frequency.exponentialRampToValueAtTime(rand(900, 1500), t + 0.15);
    const env = this._env(t, 0.9, 0.01, 0.13);
    n.connect(bp).connect(env).connect(out);
  }

  footstep(x, y, z, vol = 1) {
    if (!this.ready) return;
    const s = this._spatial(x, y, z, 30);
    if (!s || this.voices > 50) return;
    if (this._rec(this.hard && this.hard(x, y, z) ? 'hard' : 'dirt', s.gain * 0.13 * vol, s.pan, 0, 1, 0, 0, 0.08)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = this._out(s.gain * 0.18 * vol, s.pan, 0);
    const n = this._noise(t, 0.07);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = rand(500, 900);
    const env = this._env(t, 1, 0.005, 0.06);
    n.connect(lp).connect(env).connect(out);
  }

  // Non-spatial UI cues
  _tone(freq, dur, type = 'square', vol = 0.15, delay = 0, freqEnd = null) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this._env(t, vol, 0.002, dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
    this._track(o);
  }

  hit(head) {
    if (head) { this._tone(1900, 0.09, 'triangle', 0.22); this._tone(2600, 0.1, 'triangle', 0.16, 0.03); }
    else this._tone(1400, 0.04, 'square', 0.08);
  }
  kill() { this._tone(900, 0.06, 'triangle', 0.18); this._tone(1350, 0.09, 'triangle', 0.18, 0.06); }
  click() { this._tone(700, 0.03, 'square', 0.06); }
  empty() { if (!this.ready || !this._rec('empty', 0.35, 0, 0, 1)) this._tone(2400, 0.02, 'square', 0.05); }
  // Weapon handling sounds: magazine out/in, bolts, pumps, shells. Positional, so an enemy reloading
  // behind a wall can be heard up close. Each entry: [delay, kind, freq, dur, vol, sweepTo]
  foley(kind, x, y, z, own = false, pitch = 1) {
    if (!this.ready) return;
    const parts = FOLEY[kind];
    if (!parts) return;
    let gain = 1, pan = 0;
    if (!own) {
      const s = this._spatial(x, y, z, 38);
      if (!s || this.voices > 55) return;
      gain = s.gain * 1.6; pan = s.pan;
    }
    if (this._rec(kind, gain * RFOLEY[kind], pan, own ? 0 : 0.06, 1 + (pitch - 1) * 0.4, 0, kind === 'drop' ? 0.32 : 0, 0.03)) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const out = this._out(gain * 0.5, pan, own ? 0.02 : 0.08);
    for (const [delay, type, f0, dur, vol, f1] of parts) {
      const t = t0 + delay, f = f0 * pitch;
      if (type === 'tone') {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, t);
        if (f1) o.frequency.exponentialRampToValueAtTime(f1 * pitch, t + dur);
        const e = this._env(t, vol, 0.001, dur);
        o.connect(e).connect(out);
        o.start(t); o.stop(t + dur + 0.02);
        this._track(o);
      } else {
        const n = this._noise(t, dur);
        const bp = ctx.createBiquadFilter();
        bp.type = type === 'low' ? 'lowpass' : 'bandpass';
        bp.Q.value = type === 'low' ? 0.7 : 6;
        bp.frequency.setValueAtTime(f, t);
        if (f1) bp.frequency.exponentialRampToValueAtTime(f1 * pitch, t + dur);
        const e = this._env(t, vol, 0.001, dur);
        n.connect(bp).connect(e).connect(out);
      }
    }
  }
  // Kept for mods that call it: a generic three-part reload
  reload() { this.foley('out', 0, 0, 0, true); this.foley('in', 0, 0, 0, true); }
  capture() { this._tone(660, 0.14, 'triangle', 0.14); this._tone(990, 0.22, 'triangle', 0.14, 0.14); }
  lost() { this._tone(520, 0.16, 'sawtooth', 0.08); this._tone(350, 0.3, 'sawtooth', 0.08, 0.16); }
  hurt() {
    if (!this.ready || this._rec('punch', 0.55, 0, 0, 0.9, 1800)) return;
    const t = this.ctx.currentTime;
    const n = this._noise(t, 0.15);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 300;
    const e = this._env(t, 0.9, 0.003, 0.14);
    n.connect(lp).connect(e).connect(this.master);
  }
  heartbeat() { this._tone(55, 0.12, 'sine', 0.35); this._tone(50, 0.14, 'sine', 0.28, 0.18); }

  _startWind() {
    const ctx = this.ctx, real = this.loop('wind');
    if (real) { this.wind = real; real.g.gain.value = 0.085; return; }
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf; n.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.035;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain).connect(g.gain);
    n.connect(bp).connect(g).connect(this.master);
    n.start(); lfo.start();
    this.wind = { n: [n, lfo] };
  }

  // Tank engine: one voice following the nearest tank
  // (rpm 0 to 1: a car's, higher and following its gears; its engine sounds deeper the heavier it is)
  setEngine(active, dist, throttle, rpm = -1, mass = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    if (this.clips.car && this.clips.tank) { this._engine(active, dist, Math.abs(throttle), rpm, mass); return; }
    if (!this.engine) {
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 36;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 54;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
      const g = ctx.createGain(); g.gain.value = 0;
      const g2 = ctx.createGain(); g2.gain.value = 0.3;
      o1.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.master);
      o1.start(); o2.start();
      this.engine = { o1, o2, lp, g, n: [o1, o2] };
    }
    const e = this.engine, t = ctx.currentTime;
    const vol = active ? clamp(1 - dist / 90, 0, 1) * (0.18 + Math.abs(throttle) * 0.12) : 0;
    // (only when it changed: four parameter changes every frame add up, on a phone above all)
    const th = rpm >= 0 ? 100 + Math.round(rpm * 90) : Math.round(Math.abs(throttle) * 20), vk = Math.round(vol * 200);
    if (th === e.th && vk === e.vk) return;
    e.th = th; e.vk = vk;
    e.g.gain.setTargetAtTime(vol, t, 0.1);
    if (rpm >= 0) {
      const f = (30 + rpm * 118) / Math.sqrt(mass);
      e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f * 1.505, t, 0.05); e.lp.frequency.setTargetAtTime(240 + rpm * 900, t, 0.06);
      return;
    }
    e.o1.frequency.setTargetAtTime(34 + Math.abs(throttle) * 22, t, 0.3);
    e.o2.frequency.setTargetAtTime(51 + Math.abs(throttle) * 30, t, 0.3);
    e.lp.frequency.setTargetAtTime(220 + Math.abs(throttle) * 260, t, 0.3);
  }

  // the same with a recording of an engine, played faster as it revs; none runs while there's nothing to hear
  _engine(active, dist, thr, rpm, mass) {
    const t = this.ctx.currentTime, name = rpm >= 0 ? 'car' : 'tank';
    const vol = active ? clamp(1 - dist / 90, 0, 1) ** 1.5 * (rpm >= 0 ? 0.2 + rpm * 0.16 : 0.2 + thr * 0.24) : 0, vk = Math.round(vol * 200);
    let e = this.engine;
    // (a tank and a car side by side: whichever is being heard stays for a moment)
    if (e && (!vk || (e.name !== name && t > e.since + 0.6))) { this.end(e); e = this.engine = null; }
    if (!vk || (e && e.name !== name)) return;
    if (!e) { e = this.engine = this.loop(name); if (e) e.since = t; }
    const th = Math.round((rpm >= 0 ? rpm : thr) * 60), dk = Math.round(dist / 3);
    if (!e || (th === e.th && vk === e.vk && dk === e.dk)) return;
    e.th = th; e.vk = vk; e.dk = dk;
    e.g.gain.setTargetAtTime(vol, t, 0.1);
    e.src.playbackRate.setTargetAtTime(rpm >= 0 ? (0.7 + rpm * 1.25) / Math.pow(mass, 0.3) : 0.85 + thr * 0.4, t, rpm >= 0 ? 0.06 : 0.3);
    e.lp.frequency.setTargetAtTime((1200 + (rpm >= 0 ? rpm : thr) * 5000) * (1 - 0.75 * dist / 90), t, 0.1);
  }

  // The cargo plane's propellers
  setProps(active, dist) {
    if (!this.ready || (!active && !this.props)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const q = active ? clamp(1 - dist / 620, 0, 1) : 0;
    if (!this.props && q > 0) {
      const v = this.loop('prop');
      if (v) { v.src.playbackRate.value = 0.72; this.props = v; }
    }
    if (this.props && this.props.src) {
      const v = this.props;
      if (q === 0) { this.props = null; this.end(v, 0.25); return; }
      v.g.gain.setTargetAtTime(q * q * 0.3, t, 0.12); v.lp.frequency.setTargetAtTime(300 + q * q * 5000, t, 0.12);
      return;
    }
    if (!this.props) {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter(); g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 420;
      const o = [62, 63.7, 124.5].map((f, i) => { const s = ctx.createOscillator(), k = ctx.createGain(); s.type = 'sawtooth'; s.frequency.value = f; k.gain.value = i === 2 ? 0.35 : 0.6; s.connect(k).connect(lp); s.start(); return s; });
      lp.connect(g).connect(this.master);
      this.props = { g, lp, o };
    }
    const k = active ? clamp(1 - dist / 620, 0, 1) : 0;
    if (k === 0) { const p = this.props; this.props = null; p.g.gain.setTargetAtTime(0, t, 0.25); for (const s of p.o) s.stop(t + 1.2); return; }
    this.props.g.gain.setTargetAtTime(k * k * 0.3, t, 0.12); this.props.lp.frequency.setTargetAtTime(220 + k * k * 900, t, 0.12);
  }

  horn(pitch = 1) { this._tone(392 * pitch, 0.42, 'sawtooth', 0.09); this._tone(494 * pitch, 0.42, 'sawtooth', 0.08); }

  // Distant battle ambience so the valley never feels empty
  ambient(dt) {
    if (!this.ready) return;
    this.nextDistant -= dt;
    if (this.nextDistant > 0) return;
    this.nextDistant = rand(0.6, 3.2);
    const a = Math.random() * Math.PI * 2, d = rand(350, 650);
    const x = this.lx + Math.cos(a) * d, z = this.lz + Math.sin(a) * d;
    if (Math.random() < 0.18) this.explosion(x, 0, z, 0.7);
    else {
      const kind = pick(['rifle', 'rifle', 'lmg', 'smg']);
      const n = Math.floor(rand(3, 9));
      for (let i = 0; i < n; i++) setTimeout(() => this.shot(kind, x, 0, z), i * rand(70, 110));
    }
  }
}
