/* Dashman Escape - audio. Everything is synthesised with WebAudio (no asset files):
 * short sfx for every simulation event plus a quiet generative bass/arp loop.
 * Browsers only allow sound after a user gesture, so nothing starts until unlock(). */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};

  const Audio = D.Audio = {
    ctx: null, master: null, sfxBus: null, musicBus: null, noiseBuf: null,
    vol: { master: 0.8, sfx: 1, music: 0.5 }, muted: false,
    music: { on: false, step: 0, next: 0, intensity: 0, timer: null },
    last: {},

    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try {
        const ctx = this.ctx = new AC();
        this.master = ctx.createGain(); this.sfxBus = ctx.createGain(); this.musicBus = ctx.createGain();
        const comp = ctx.createDynamicsCompressor();
        this.sfxBus.connect(this.master); this.musicBus.connect(this.master);
        this.master.connect(comp); comp.connect(ctx.destination);
        const len = ctx.sampleRate;
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.apply();
      } catch (e) { this.ctx = null; }
    },

    setVolumes(v) { Object.assign(this.vol, v); this.apply(); },
    setMuted(m) { this.muted = m; this.apply(); },
    apply() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master * 0.7, t, 0.03);
      this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.03);
      this.musicBus.gain.setTargetAtTime(this.vol.music * 0.35, t, 0.03);
    },

    // ---- building blocks ----
    tone(freq, dur, type, vol, opts) {
      const ctx = this.ctx; if (!ctx) return;
      opts = opts || {};
      const t0 = ctx.currentTime + (opts.delay || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, t0);
      if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(opts.bus || this.sfxBus);
      o.start(t0); o.stop(t0 + dur + 0.02);
    },
    noise(dur, vol, filt, opts) {
      const ctx = this.ctx; if (!ctx) return;
      opts = opts || {};
      const t0 = ctx.currentTime + (opts.delay || 0);
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = opts.type || 'bandpass';
      f.frequency.setValueAtTime(filt || 1500, t0);
      if (opts.slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.slide), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.2, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(this.sfxBus);
      src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.02);
    },
    // Rate-limit one sound so a flurry of events can't turn into a wall of noise.
    ok(name, gap) {
      const now = this.ctx.currentTime;
      if (now - (this.last[name] || -9) < gap) return false;
      this.last[name] = now; return true;
    },

    // ---- one simulation event -> sound ----
    play(e) {
      if (!this.ctx || this.muted) return;
      switch (e.type) {
        case 'swing': this.noise(0.12, 0.16, 2400 - e.n * 400, { slide: 700, type: 'bandpass' }); this.tone(220 + e.n * 40, 0.08, 'triangle', 0.05, { slide: 120 }); break;
        case 'hit':
          if (!this.ok('hit', 0.03)) break;
          this.noise(0.09, e.heavy ? 0.4 : 0.26, e.heavy ? 600 : 1200, { type: 'lowpass' });
          this.tone(e.heavy ? 110 : 170 + Math.min(e.combo, 8) * 14, 0.12, 'square', e.heavy ? 0.22 : 0.14, { slide: 60 });
          break;
        case 'clank': this.tone(900, 0.12, 'square', 0.09, { slide: 650 }); this.tone(1350, 0.1, 'triangle', 0.07); break;
        case 'kill': this.tone(300, 0.28, 'sawtooth', 0.14, { slide: 55 }); this.noise(0.25, 0.22, 500, { type: 'lowpass' }); if (e.kind === 'boss') this.tone(70, 0.9, 'sawtooth', 0.28, { slide: 28 }); break;
        case 'dash': this.noise(0.22, 0.22, 600, { slide: 3200, type: 'bandpass' }); this.tone(260, 0.16, 'sawtooth', 0.05, { slide: 900 }); break;
        case 'dash-fail': if (this.ok('dfail', 0.15)) this.tone(130, 0.09, 'square', 0.1, { slide: 90 }); break;
        case 'charge': this.tone(660, 0.07, 'sine', 0.08); this.tone(990, 0.09, 'sine', 0.07, { delay: 0.05 }); break;
        case 'ready': this.tone(520, 0.1, 'triangle', 0.1); this.tone(780, 0.14, 'triangle', 0.1, { delay: 0.08 }); break;
        case 'dodge': this.tone(1100, 0.35, 'sine', 0.14, { slide: 1800 }); this.tone(1650, 0.3, 'sine', 0.08, { slide: 2400, delay: 0.04 }); break;
        case 'player-hit': this.noise(0.3, 0.45, 400, { type: 'lowpass' }); this.tone(180, 0.3, 'sawtooth', 0.22, { slide: 50 }); break;
        case 'shield-break': this.noise(0.3, 0.3, 3000, { type: 'highpass' }); this.tone(500, 0.3, 'triangle', 0.15, { slide: 140 }); break;
        case 'special': this.tone(90, 0.6, 'sawtooth', 0.3, { slide: 30 }); this.noise(0.5, 0.4, 2000, { slide: 200, type: 'lowpass' }); this.tone(440, 0.4, 'sine', 0.1, { slide: 1200 }); break;
        case 'pickup':
          if (e.kind === 'coin') { this.tone(988, 0.07, 'square', 0.09); this.tone(1319, 0.14, 'square', 0.09, { delay: 0.06 }); }
          else if (e.kind === 'heart') { [523, 659, 784].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.12, { delay: i * 0.07 })); }
          else { [440, 660, 880].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.12, { delay: i * 0.06 })); }
          break;
        case 'gate-open': this.tone(196, 0.5, 'sawtooth', 0.09, { slide: 392 }); this.tone(392, 0.4, 'triangle', 0.08, { delay: 0.1 }); break;
        case 'gate-close': this.tone(150, 0.22, 'square', 0.08, { slide: 70 }); break;
        case 'wind': case 'enemy-wind':
          if (this.ok('wind', 0.12)) this.tone(e.kind === 'brute' || e.kind === 'boss' ? 120 : 360, 0.2, 'sawtooth', 0.05, { slide: e.kind === 'brute' || e.kind === 'boss' ? 200 : 700 });
          break;
        case 'enemy-strike': if (e.kind === 'brute' || e.kind === 'boss') { this.tone(70, 0.3, 'sawtooth', 0.22, { slide: 35 }); this.noise(0.25, 0.3, 500, { type: 'lowpass' }); } break;
        case 'lunge': this.noise(0.25, 0.15, 800, { slide: 2600 }); break;
        case 'shoot': this.tone(700, 0.12, 'square', 0.08, { slide: 220 }); break;
        case 'boss-phase': this.tone(110, 0.8, 'sawtooth', 0.22, { slide: 55 }); this.tone(165, 0.8, 'sawtooth', 0.14, { slide: 82 }); break;
        case 'spawn': if (this.ok('spawn', 0.1)) this.tone(240, 0.18, 'sine', 0.05, { slide: 480 }); break;
        case 'chrono-end': this.tone(500, 0.2, 'triangle', 0.09, { slide: 260 }); break;
        case 'escape': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.16, { delay: i * 0.09 })); break;
        case 'death': this.tone(330, 0.7, 'sawtooth', 0.2, { slide: 45 }); this.noise(0.5, 0.3, 700, { type: 'lowpass' }); break;
        default: break;
      }
    },
    playAll(events) { if (!this.ctx) return; for (const e of events) this.play(e); },

    ui(kind) {
      if (!this.ctx || this.muted) return;
      if (kind === 'click') this.tone(520, 0.05, 'square', 0.06);
      else if (kind === 'back') this.tone(330, 0.07, 'square', 0.06, { slide: 220 });
      else if (kind === 'start') { this.tone(392, 0.08, 'square', 0.09); this.tone(587, 0.14, 'square', 0.09, { delay: 0.07 }); }
    },

    // ---- generative music: bass + arpeggio over a minor loop; intensity adds hats/lead ----
    startMusic() {
      const m = this.music; if (!this.ctx || m.on) return;
      m.on = true; m.step = 0; m.next = this.ctx.currentTime + 0.1;
      const tick = () => {
        if (!m.on) return;
        const ctx = this.ctx;
        while (m.next < ctx.currentTime + 0.3) { this.musicStep(m.step++, m.next); m.next += 0.17 - m.intensity * 0.025; }
        m.timer = setTimeout(tick, 80);
      };
      tick();
    },
    stopMusic() { const m = this.music; m.on = false; clearTimeout(m.timer); },
    setIntensity(v) { this.music.intensity = Math.max(0, Math.min(1, v)); },
    musicStep(i, t) {
      const ctx = this.ctx, bus = this.musicBus;
      const prog = [55, 55, 65.4, 49];                           // A1 A1 C2 G1
      const root0 = prog[Math.floor(i / 16) % 4];
      const scale = [1, 1.2, 1.5, 1.78, 2, 1.5, 1.2, 1.78];
      const hit = (f, dur, type, vol, when) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vol, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        o.connect(g); g.connect(bus); o.start(when); o.stop(when + dur + 0.02);
      };
      if (i % 4 === 0) hit(root0, 0.3, 'triangle', 0.5, t);
      if (i % 2 === 0) hit(root0 * 4 * scale[(i / 2) % 8 | 0], 0.14, 'square', 0.12, t);
      if (this.music.intensity > 0.3 && i % 2 === 1) {
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.12 * this.music.intensity, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        src.connect(f); f.connect(g); g.connect(bus); src.start(t, Math.random() * 0.4); src.stop(t + 0.06);
      }
      if (this.music.intensity > 0.6 && i % 8 === 4) hit(root0 * 8 * scale[(i / 4) % 8 | 0], 0.25, 'sawtooth', 0.07, t);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
