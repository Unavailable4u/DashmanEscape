/* Dashman Escape - visual effects state: particles, popups, shockwaves, slash arcs,
 * corpses, screen shake. It turns simulation events into things to draw; it never
 * touches the simulation. Settings can tone it all down (reduced motion). */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};

  const WORDS_LIGHT = ['POW!', 'BAM!', 'WHAP!'];
  const WORDS_HEAVY = ['WHAM!', 'CRACK!', 'SMASH!'];

  const Fx = D.Fx = {
    parts: [], rings: [], arcs: [], popups: [], corpses: [], trail: [],
    shake: 0, flash: 0, flashColor: '#fff', banner: null, bannerT: 0, wordIdx: 0,
    settings: { shake: true, particles: true },

    reset() {
      this.parts.length = 0; this.rings.length = 0; this.arcs.length = 0; this.popups.length = 0;
      this.corpses.length = 0; this.trail.length = 0; this.shake = 0; this.flash = 0; this.banner = null;
    },

    // ---- primitives ----
    burst(x, y, n, color, speed, life, size) {
      if (!this.settings.particles) n = Math.ceil(n / 4);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.75);
        this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.6 + Math.random() * 0.8), color });
      }
    },
    ring(x, y, r, color, life, width) { this.rings.push({ x, y, r0: 6, r1: r, t: 0, life: life || 0.3, color, w: width || 4 }); },
    text(x, y, str, color, size, life) { this.popups.push({ x, y, str, color, size: size || 26, t: 0, life: life || 0.7, vy: -60 }); },
    kick(mag) { if (this.settings.shake) this.shake = Math.max(this.shake, mag); },
    flashScreen(color, amt) { if (this.settings.particles) { this.flash = Math.max(this.flash, amt); this.flashColor = color; } },
    say(str, secs) { this.banner = str; this.bannerT = secs || 1.4; },

    // ---- events -> effects.  Returns { stop: ms of hit-stop } ----
    handle(events, ctx) {
      let stop = 0;
      const pal = ctx.palette;
      for (const e of events) {
        switch (e.type) {
          case 'swing':
            this.arcs.push({ x: e.x, y: e.y, dx: e.dx, dy: e.dy, n: e.n, t: 0, life: e.n === 3 ? 0.26 : 0.17 });
            break;
          case 'hit': {
            const heavy = e.heavy;
            this.burst(e.x, e.y, heavy ? 16 : 8, e.armored ? '#9aa0b4' : '#ffe27a', heavy ? 340 : 230, 0.35, heavy ? 4 : 3);
            this.ring(e.x, e.y, heavy ? 54 : 34, '#ffffff', 0.2, 3);
            if (heavy || e.combo % 4 === 0) this.text(e.x, e.y - 40, (heavy ? WORDS_HEAVY : WORDS_LIGHT)[this.wordIdx++ % 3], heavy ? '#ff9f1a' : '#fff', heavy ? 34 : 24, 0.6);
            stop = Math.max(stop, heavy ? 85 : 42);
            this.kick(heavy ? 6 : 2.5);
            break;
          }
          case 'kill':
            this.burst(e.x, e.y, 22, e.kind === 'boss' ? '#ffd24a' : '#ffffff', 420, 0.55, 4);
            this.corpses.push({ x: e.x, y: e.y, vx: (e.ux || 0) * 7 + (Math.random() - 0.5) * 3, vy: -5 - Math.random() * 3, rot: 0, vr: (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.15), t: 0, life: e.kind === 'boss' ? 1.4 : 0.8, kind: e.kind, face: (e.ux || 1) > 0 ? -1 : 1 });
            this.text(e.x, e.y - 50, e.kind === 'boss' ? 'K.O.!!' : 'K.O.', '#ff4d4d', e.kind === 'boss' ? 54 : 30, 0.8);
            stop = Math.max(stop, e.kind === 'boss' ? 260 : 110);
            this.kick(e.kind === 'boss' ? 16 : 6);
            break;
          case 'dash':
            this.burst(e.x, e.y + 30, 6, pal.dust, 120, 0.4, 3);
            break;
          case 'dodge':
            this.ring(e.x, e.y, 120, '#4fe3ff', 0.45, 5); this.text(e.x, e.y - 56, 'DODGE!', '#4fe3ff', 32, 0.9);
            this.flashScreen('#4fe3ff', 0.18); stop = Math.max(stop, 60);
            break;
          case 'player-hit':
            this.burst(e.x, e.y, 16, '#ff4d4d', 300, 0.45, 4); this.kick(11); this.flashScreen('#ff2d2d', 0.3);
            this.text(e.x, e.y - 50, '-' + e.dmg, '#ff4d4d', 34, 0.7); stop = Math.max(stop, 110);
            break;
          case 'shield-break':
            this.ring(e.x, e.y, 190, '#59a8ff', 0.4, 6); this.burst(e.x, e.y, 18, '#59a8ff', 360, 0.5, 4); this.kick(8); stop = Math.max(stop, 80);
            break;
          case 'special':
            this.ring(e.x, e.y, e.r, '#ffd24a', 0.45, 10); this.ring(e.x, e.y, e.r * 0.7, '#ffffff', 0.35, 6);
            this.burst(e.x, e.y, 34, '#ffd24a', 520, 0.6, 5); this.flashScreen('#fff3b0', 0.35); this.kick(16); stop = Math.max(stop, 140);
            this.say('SHOCKWAVE!', 0.9);
            break;
          case 'pickup': {
            const c = { coin: '#ffd24a', key: '#ffd24a', shield: '#59a8ff', chrono: '#b48cff', heart: '#ff5a7a' }[e.kind];
            this.burst(e.x, e.y, 12, c, 220, 0.5, 3);
            this.text(e.x, e.y - 24, { coin: '+100', key: 'KEY!', shield: 'SHIELD', chrono: 'SLOW-MO', heart: '+2 HP' }[e.kind], c, 24, 0.8);
            break;
          }
          case 'gate-open': this.say('GATE OPEN!', 1.1); break;
          case 'boss-phase': this.say('REINFORCEMENTS!', 1.4); this.kick(12); this.ring(e.x, e.y, 200, '#ff4d4d', 0.5, 8); break;
          case 'spawn': this.ring(e.x, e.y + 28, 34, pal.danger, 0.5, 3); break;
          case 'enemy-strike':
            if (e.kind === 'brute' || e.kind === 'boss') { this.ring(e.x, e.y + 20, e.r, '#ff7a4d', 0.3, 6); this.kick(e.kind === 'boss' ? 10 : 6); this.burst(e.x, e.y + 30, 10, pal.dust, 260, 0.4, 3); }
            break;
          case 'clank': this.text(e.x, e.y - 40, 'CLANK', '#9aa0b4', 22, 0.5); this.burst(e.x, e.y, 6, '#c9ceda', 200, 0.3, 3); break;
          case 'escape': this.burst(ctx.W - 60, ctx.H / 2, 50, '#43e08f', 520, 0.9, 5); this.flashScreen('#43e08f', 0.25); break;
          case 'death': this.burst(e.x, e.y, 30, '#ff4d4d', 460, 0.8, 5); this.kick(18); this.flashScreen('#ff2d2d', 0.4); break;
          default: break;
        }
      }
      return { stop };
    },

    update(dt) {
      const g = 900;
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life -= dt; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy = p.vy * 0.94 + g * dt * 0.25;
      }
      for (const arr of [this.rings, this.arcs, this.popups]) {
        for (let i = arr.length - 1; i >= 0; i--) { const r = arr[i]; r.t += dt; if (r.t >= r.life) arr.splice(i, 1); else if (r.vy) r.y += r.vy * dt; }
      }
      for (let i = this.corpses.length - 1; i >= 0; i--) {
        const c = this.corpses[i]; c.t += dt;
        if (c.t >= c.life) { this.corpses.splice(i, 1); continue; }
        c.x += c.vx; c.y += c.vy; c.vx *= 0.96; c.vy += 0.55; c.rot += c.vr;
      }
      this.shake *= Math.pow(0.001, dt);                    // decays in ~0.4 s
      if (this.shake < 0.2) this.shake = 0;
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 1.6);
      if (this.bannerT > 0) this.bannerT -= dt;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
