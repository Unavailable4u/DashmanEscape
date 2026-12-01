/* Dashman Escape - shared constants, seeded RNG and save data.
 * Classic scripts (no ES modules) so the game also runs when index.html is
 * opened straight from disk. Everything hangs off one global: Dashman. */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};

  D.VERSION = '2.0.0';

  D.CFG = {
    W: 1530, H: 790, TICK: 1 / 60,
    PLAYER: { speed: 3.5, r: 16, dashSpeed: 16, dashLen: 200, maxCharges: 3, recharge: 2.4,
              entryX: 60, startX: -50, shieldInvuln: 1.2 },
    ARENA: { wallMargin: 40, floorMargin: 50, gateHalf: 60 },
    COMBO_WINDOW: 2.5, COMBO_MAX: 5, CHRONO: 4.0, CHRONO_SLOW: 0.45,
    CLASSIC: { cooldown: 10, dashes: 3, catchR: 35, spacing: 30 },
    // Melee. Times in seconds; reach is centre-to-centre in px; arc is the full cone in radians.
    COMBAT: {
      hurtInvuln: 0.9, hitStun: 0.22, buffer: 0.22, chainWindow: 0.4,
      attacks: [
        { name: 'jab',   startup: 0.07, active: 0.09, recover: 0.14, dmg: 1, reach: 56, arc: 2.6, knock: 3,  stagger: 0.14, lunge: 10 },
        { name: 'cross', startup: 0.08, active: 0.09, recover: 0.15, dmg: 1, reach: 60, arc: 2.6, knock: 4,  stagger: 0.16, lunge: 12 },
        { name: 'kick',  startup: 0.12, active: 0.11, recover: 0.32, dmg: 2, reach: 78, arc: 3.6, knock: 14, stagger: 0.85, lunge: 20, heavy: true },
      ],
      dashStrike: { dmg: 1, stagger: 1.0, knock: 10 },
      rageMax: 100, rageHit: 8, rageKill: 6, rageDodge: 30,
      special: { radius: 220, dmg: 2, knock: 34, stagger: 1.4 },
      autoAimRange: 170, dropChance: 0.1,
    },
  };

  D.DIFFICULTY = {
    easy:   { label: 'Easy',   speed: 0.85, regen: 1.25, spawn: 1.2,  proj: 0.9,  hp: 7 },
    normal: { label: 'Normal', speed: 1.0,  regen: 1.0,  spawn: 1.0,  proj: 1.0,  hp: 5 },
    hard:   { label: 'Hard',   speed: 1.1,  regen: 0.85, spawn: 0.85, proj: 1.12, hp: 4 },
  };

  // mulberry32: tiny, fast, good enough, and fully deterministic per seed.
  D.makeRng = function (seed) {
    let a = (seed >>> 0) || 1;
    const f = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
    f.pick = arr => arr[Math.floor(f() * arr.length)];
    return f;
  };

  D.clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));

  // ---------------------------------------------------------------------
  // Save data. localStorage can be missing/blocked/full, so every access is
  // guarded and the game keeps working from an in-memory copy.
  // ---------------------------------------------------------------------
  const KEY = 'dashman-save-v2';
  const defaults = () => ({
    v: 2,
    settings: { master: 0.8, sfx: 1, music: 0.5, shake: true, particles: true,
                hints: true, difficulty: 'normal', touchSide: 'left' },
    campaign: { levels: {} },           // id -> {stars, time, score}
    endless: { bestStage: 0, bestScore: 0 },
    classic: { best: null },
    stats: { plays: 0, deaths: 0, escapes: 0, coins: 0, kills: 0, dodges: 0, dashes: 0, seconds: 0 },
  });

  function merge(base, extra) {
    if (!extra || typeof extra !== 'object') return base;
    for (const k of Object.keys(base)) {
      if (k in extra) {
        if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], extra[k]);
        else if (typeof extra[k] === typeof base[k] || base[k] === null) base[k] = extra[k];
      }
    }
    if (base.levels !== undefined && extra.levels) base.levels = extra.levels;
    return base;
  }

  const Save = D.Save = {
    data: defaults(),
    load() {
      let data = defaults();
      try {
        const raw = root.localStorage && root.localStorage.getItem(KEY);
        if (raw) data = merge(data, JSON.parse(raw));
        // v1 of the web game only stored the classic best time.
        const old = root.localStorage && parseFloat(root.localStorage.getItem('dashman-best'));
        if (old > 0 && data.classic.best === null) data.classic.best = old;
      } catch (e) { /* corrupt or blocked: fall back to defaults */ }
      this.data = data;
      return data;
    },
    save() {
      try { root.localStorage && root.localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* ignore */ }
    },
    reset() { this.data = defaults(); this.save(); },
    levelInfo(id) { return this.data.campaign.levels[id] || null; },
    isUnlocked(id) { return id === 1 || !!this.data.campaign.levels[id - 1]; },
    totalStars() {
      let n = 0; for (const k in this.data.campaign.levels) n += this.data.campaign.levels[k].stars || 0; return n;
    },
    recordLevel(id, stars, time, score) {
      const cur = this.data.campaign.levels[id];
      const next = cur ? { stars: Math.max(cur.stars, stars),
                           time: Math.min(cur.time, time), score: Math.max(cur.score, score) }
                       : { stars, time, score };
      this.data.campaign.levels[id] = next;
      this.save();
      return !cur || stars > cur.stars || time < cur.time;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
