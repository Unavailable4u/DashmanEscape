/* Dashman Escape - the simulation.
 *
 * Pure game logic: no DOM, no canvas, no audio, no Math.random. A run is fully
 * determined by (level, mode, difficulty, seed, inputs), which is what makes the
 * unit tests and the level-solvability bot possible.
 *
 *   const s = Dashman.Sim.create({ level, mode, difficulty, seed });
 *   Dashman.Sim.step(s, { x, y, attack, dashDir, special });   // one 1/60 s tick
 *   s.events                                                    // this tick's events (sfx / particles)
 *
 * Fighting (campaign + endless): Dashman has hearts, a 3-hit melee combo, a dash
 * that damages whatever it passes through (and is invulnerable), a perfect-dodge
 * counter, and a rage-powered shockwave. Enemies have HP and telegraphed attacks.
 *
 * mode 'classic' reproduces the original game: one-hit death, all-or-nothing
 * dashes on a 10 s cooldown, chasers only, no fighting.
 */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};
  const C = D.CFG, P = C.PLAYER, A = C.ARENA, CB = C.COMBAT;
  const W = C.W, H = C.H, TICK = C.TICK;

  const CELL = 30, COLS = Math.ceil(W / CELL), ROWS = Math.ceil(H / CELL);
  const GATE_Y = H / 2;

  const TYPES = {
    chaser:   { hp: 2, speed: 2.5, r: 16, catchR: 30, atkRange: 58, windup: 0.30, strikeR: 68, dmg: 1, recover: 0.55, atkCd: 0.4, score: 100 },
    sprinter: { hp: 2, speed: 2.2, r: 15, catchR: 28, lunge: 7.5, wind: 0.7, lungeT: 0.55, recover: 0.9, range: 360, minRange: 110, dmg: 1, score: 150 },
    brute:    { hp: 8, speed: 1.7, r: 24, catchR: 44, atkRange: 84, windup: 0.62, strikeR: 102, dmg: 2, recover: 0.9, atkCd: 0.6, score: 300, armor: true },
    boss:     { hp: 30, speed: 1.55, r: 32, catchR: 50, atkRange: 100, windup: 0.55, strikeR: 124, dmg: 2, recover: 0.8, atkCd: 0.5, score: 1000, armor: true, boss: true },
    shooter:  { hp: 3, speed: 0,   r: 16, catchR: 26, every: 2.6, telegraph: 0.6, projSpeed: 4.2, dmg: 1, score: 200 },
  };

  const unit = (dx, dy) => { const d = Math.hypot(dx, dy); return d > 1e-6 ? { x: dx / d, y: dy / d } : { x: 0, y: 0 }; };
  const clamp = D.clamp;

  // ---------------------------------------------------------------------
  // Geometry
  // ---------------------------------------------------------------------
  // Push a circle out of every rectangle. Returns true if anything moved it.
  function resolveRects(o, r, rects) {
    let hit = false;
    for (let i = 0; i < rects.length; i++) {
      const [rx, ry, rw, rh] = rects[i];
      const cx = clamp(o.x, rx, rx + rw), cy = clamp(o.y, ry, ry + rh);
      const dx = o.x - cx, dy = o.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        o.x = cx + dx / d * r; o.y = cy + dy / d * r;
      } else {                                   // centre is inside the rect: leave by the nearest side
        const l = o.x - rx, rr = rx + rw - o.x, t = o.y - ry, b = ry + rh - o.y;
        const m = Math.min(l, rr, t, b);
        if (m === l) o.x = rx - r; else if (m === rr) o.x = rx + rw + r;
        else if (m === t) o.y = ry - r; else o.y = ry + rh + r;
      }
    }
    return hit;
  }

  // Does the segment (x1,y1)-(x2,y2) cross any rectangle grown by `pad`?
  function segBlocked(x1, y1, x2, y2, rects, pad) {
    const dx = x2 - x1, dy = y2 - y1;
    for (let i = 0; i < rects.length; i++) {
      const rx = rects[i][0] - pad, ry = rects[i][1] - pad, rw = rects[i][2] + 2 * pad, rh = rects[i][3] + 2 * pad;
      let t0 = 0, t1 = 1, inside = true;
      const p = [-dx, dx, -dy, dy], q = [x1 - rx, rx + rw - x1, y1 - ry, ry + rh - y1];
      for (let k = 0; k < 4; k++) {
        if (p[k] === 0) { if (q[k] < 0) { inside = false; break; } }
        else {
          const t = q[k] / p[k];
          if (p[k] < 0) { if (t > t1) { inside = false; break; } if (t > t0) t0 = t; }
          else          { if (t < t0) { inside = false; break; } if (t < t1) t1 = t; }
        }
      }
      if (inside) return true;
    }
    return false;
  }

  // Grid used for pathfinding around obstacles.
  function buildBlocked(rects, pad) {
    const b = new Uint8Array(COLS * ROWS);
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
      const x0 = cx * CELL, y0 = cy * CELL, x1 = x0 + CELL, y1 = y0 + CELL;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (x1 > r[0] - pad && x0 < r[0] + r[2] + pad && y1 > r[1] - pad && y0 < r[1] + r[3] + pad) { b[cy * COLS + cx] = 1; break; }
      }
    }
    return b;
  }
  const cellOf = (x, y) => clamp(Math.floor(y / CELL), 0, ROWS - 1) * COLS + clamp(Math.floor(x / CELL), 0, COLS - 1);

  // Breadth-first distances from the goal cell over free cells (8-connected,
  // no cutting corners). -1 = unreachable.
  function bfs(blocked, gx, gy) {
    const dist = new Int16Array(COLS * ROWS).fill(-1);
    const q = new Int32Array(COLS * ROWS);
    let head = 0, tail = 0;
    const g = cellOf(gx, gy);
    dist[g] = 0; q[tail++] = g;
    while (head < tail) {
      const c = q[head++], cx = c % COLS, cy = (c / COLS) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const n = ny * COLS + nx;
        if (dist[n] !== -1 || blocked[n]) continue;
        if (dx && dy && (blocked[cy * COLS + nx] || blocked[ny * COLS + cx])) continue;
        dist[n] = dist[c] + 1; q[tail++] = n;
      }
    }
    return dist;
  }

  // Direction to step from (x,y) to follow a BFS field. null = already there / unreachable.
  function flowStep(dist, blocked, x, y) {
    const c = cellOf(x, y), cx = c % COLS, cy = (c / COLS) | 0;
    let best = -1, bx = 0, by = 0, bd = dist[c] < 0 ? 32767 : dist[c];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const n = ny * COLS + nx, d = dist[n];
      if (d < 0 || blocked[n]) continue;
      if (dx && dy && (blocked[cy * COLS + nx] || blocked[ny * COLS + cx])) continue;
      if (d < bd || (d === bd && best >= 0 && !(dx && dy))) { bd = d; best = n; bx = nx; by = ny; }
    }
    if (best < 0) return null;
    return unit((bx + 0.5) * CELL - x, (by + 0.5) * CELL - y);
  }

  // ---------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------
  function create(opts) {
    const mode = opts.mode || 'campaign';
    const classic = mode === 'classic';
    const level = opts.level;
    const diff = classic ? D.DIFFICULTY.normal : (D.DIFFICULTY[opts.difficulty] || D.DIFFICULTY.normal);
    const rng = D.makeRng(opts.seed == null ? 12345 : opts.seed);
    const rects = level.obstacles || [];
    const maxHp = classic ? 1 : diff.hp;

    const s = {
      mode, classic, level, diff, rng, rects,
      blocked: rects.length ? buildBlocked(rects, 16) : null,
      flow: null, flowTick: -99,
      time: 0, tick: 0, outcome: 'playing', cause: null, events: [],
      player: {
        x: P.startX, y: H / 2, entering: true, dashing: false, dx: 1, dy: 0, dashLeft: 0, hitIds: [],
        charges: P.maxCharges, rechargeT: 0, cooling: false, coolLeft: 0,
        invuln: 0, hitStun: 0, kvx: 0, kvy: 0, shield: false, face: 1, phase: 0, moving: false,
        hp: classic ? 1 : Math.min(maxHp, opts.carryHp != null ? opts.carryHp : maxHp), maxHp,
        atk: null, chain: 0, chainT: 0, bufferT: 0, bufAim: null,
      },
      enemies: [], projectiles: [], nextId: 1,
      pickups: (level.pickups || []).map(p => ({ type: p.type, x: p.x, y: p.y, taken: false })),
      spawnQueue: (level.spawns || []).slice().sort((a, b) => a.t - b.t), spawnIdx: 0,
      chrono: 0, combo: 0, comboT: 0, comboMax: 0, rage: 0, slowmo: 0,
      score: opts.carryScore || 0,
      stats: { dashes: 0, swings: 0, hits: 0, kills: 0, coins: 0, keys: 0, moved: 0, shields: 0, dodges: 0, damageTaken: 0 },
      gateWasOpen: false, cleared: false, result: null,
    };
    s.coinsTotal = s.pickups.filter(p => p.type === 'coin').length;
    return s;
  }

  // ---------------------------------------------------------------------
  // Gate
  // ---------------------------------------------------------------------
  function gateOpenAt(s, t) {
    const g = s.level.gate;
    if (g.type === 'cycle') return (t % g.period) >= g.period - g.openFor;
    if (g.type === 'keys') return s.stats.keys >= g.need;
    if (g.type === 'clear') return s.cleared;
    return t >= g.at;                                   // 'timed'
  }

  // For the HUD: is it open, and how long until that changes.
  function gateInfo(s) {
    const g = s.level.gate, open = gateOpenAt(s, s.time);
    if (g.type === 'cycle') {
      const t = s.time % g.period;
      return { type: g.type, open, secs: open ? g.period - t : (g.period - g.openFor) - t, frac: open ? (g.period - t) / g.openFor : t / (g.period - g.openFor) };
    }
    if (g.type === 'keys') return { type: g.type, open, have: s.stats.keys, need: g.need };
    if (g.type === 'clear') return { type: g.type, open, left: (s.spawnQueue.length - s.spawnIdx) + s.enemies.filter(e => !e.dead).length };
    return { type: g.type, open, secs: open ? 0 : g.at - s.time, frac: Math.min(1, s.time / g.at) };
  }

  // ---------------------------------------------------------------------
  // Player: damage, dash, attack, special
  // ---------------------------------------------------------------------
  function invulnerable(s) {
    const p = s.player;
    return p.entering || p.invuln > 0 || (!s.classic && p.dashing);
  }

  const comboMult = s => Math.min(1 + Math.floor(s.combo / 3), C.COMBO_MAX);

  function damagePlayer(s, dmg, sx, sy, cause) {
    if (s.outcome !== 'playing' || invulnerable(s)) return false;
    const p = s.player;
    if (s.classic) { s.outcome = 'dead'; s.cause = cause; s.events.push({ type: 'death', x: p.x, y: p.y, cause }); return true; }

    if (p.shield) {                                      // shield eats the hit and shoves everything away
      p.shield = false; p.invuln = P.shieldInvuln; s.stats.shields++;
      for (const e of s.enemies) {
        if (Math.hypot(e.x - p.x, e.y - p.y) < 190) {
          const u = unit(e.x - p.x, e.y - p.y);
          e.kvx = u.x * 14; e.kvy = u.y * 14;
          if (!TYPES[e.type].armor) { e.stagger = Math.max(e.stagger, 1.2); e.state = 'walk'; }
        }
      }
      s.projectiles.length = 0;
      s.events.push({ type: 'shield-break', x: p.x, y: p.y });
      return false;
    }

    p.hp -= dmg; s.stats.damageTaken += dmg;
    p.invuln = CB.hurtInvuln; p.hitStun = CB.hitStun;
    const u = unit(p.x - sx, p.y - sy);
    p.kvx = u.x * 13; p.kvy = u.y * 13;
    p.atk = null; p.chain = 0; p.dashing = false;
    s.combo = 0; s.comboT = 0;
    s.events.push({ type: 'player-hit', x: p.x, y: p.y, dmg, hp: p.hp });
    if (p.hp <= 0) { p.hp = 0; s.outcome = 'dead'; s.cause = cause; s.events.push({ type: 'death', x: p.x, y: p.y, cause }); }
    return true;
  }

  function dash(s, dx, dy) {
    const p = s.player;
    if (s.outcome !== 'playing' || p.entering || p.dashing || p.hitStun > 0) return false;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) return false;
    if (s.classic ? p.cooling : p.charges < 1) { s.events.push({ type: 'dash-fail' }); return false; }
    p.dashing = true; p.dashLeft = P.dashLen; p.dx = dx / d; p.dy = dy / d; p.hitIds = [];
    p.atk = null; p.chain = 0; p.bufferT = 0;            // dashing cancels an attack
    if (Math.abs(p.dx) > 0.2) p.face = p.dx > 0 ? 1 : -1;
    p.charges -= 1;
    if (s.classic && p.charges <= 0) { p.cooling = true; p.coolLeft = C.CLASSIC.cooldown; }
    s.stats.dashes++;
    s.events.push({ type: 'dash', x: p.x, y: p.y, dx: p.dx, dy: p.dy });
    return true;
  }
  const dashTo = (s, tx, ty) => dash(s, tx - s.player.x, ty - s.player.y);

  // Where should a punch go? An explicit aim wins; otherwise lock on to the
  // nearest enemy in range; otherwise just face forward.
  function autoAim(s) {
    const p = s.player;
    let best = null, bd = CB.autoAimRange;
    for (const e of s.enemies) {
      if (e.spawnT > 0) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best ? unit(best.x - p.x, best.y - p.y) : { x: p.face, y: 0 };
  }

  function canAct(s) {
    const p = s.player;
    return !s.classic && s.outcome === 'playing' && !p.entering && !p.dashing && p.hitStun <= 0;
  }

  function startAttack(s) {
    const p = s.player;
    const n = (p.chain > 0 && p.chainT > 0) ? (p.chain % 3) + 1 : 1;
    const aim = (p.bufAim && (p.bufAim.x || p.bufAim.y)) ? unit(p.bufAim.x, p.bufAim.y) : autoAim(s);
    p.atk = { n, def: CB.attacks[n - 1], t: 0, dir: aim, hit: [], swung: false };
    if (Math.abs(aim.x) > 0.2) p.face = aim.x > 0 ? 1 : -1;
    p.bufferT = 0; p.bufAim = null; s.stats.swings++;
    s.events.push({ type: 'swing', n, x: p.x, y: p.y, dx: aim.x, dy: aim.y });
  }

  function updateAttack(s) {
    const p = s.player, a = p.atk;
    if (p.chainT > 0) { p.chainT -= TICK; if (p.chainT <= 0) p.chain = 0; }
    if (!a) {
      if (p.bufferT > 0 && canAct(s)) startAttack(s);
      return;
    }
    const d = a.def, hitStart = d.startup, hitEnd = d.startup + d.active, total = hitEnd + d.recover;
    a.t += TICK;
    if (a.t < hitEnd) {                                  // lunge into the punch
      const k = d.lunge / (hitEnd / TICK);
      p.x += a.dir.x * k; p.y += a.dir.y * k;
    }
    if (a.t >= hitStart && a.t < hitEnd) applyAttackHits(s, a);
    if (a.t >= total) { p.chain = a.n; p.chainT = CB.chainWindow; p.atk = null; }
  }

  function applyAttackHits(s, a) {
    const p = s.player, d = a.def;
    for (const e of s.enemies) {
      if (e.dead || e.spawnT > 0 || a.hit.indexOf(e.id) >= 0) continue;
      const vx = e.x - p.x, vy = e.y - p.y, dist = Math.hypot(vx, vy);
      if (dist > d.reach + e.r * 0.5) continue;
      if (dist > 26) {                                   // inside the cone?
        const ang = Math.acos(clamp((vx * a.dir.x + vy * a.dir.y) / dist, -1, 1));
        if (ang > d.arc / 2) continue;
      }
      a.hit.push(e.id);
      const u = dist > 1 ? { x: vx / dist, y: vy / dist } : a.dir;
      damageEnemy(s, e, d.dmg, u.x, u.y, d.knock, d.stagger, !!d.heavy, 'melee', a.n);
    }
  }

  function damageEnemy(s, e, dmg, ux, uy, knock, stagger, heavy, kind, n) {
    const T = TYPES[e.type];
    e.hp -= dmg; e.flash = 0.12;
    // Armor, and "committed" attacks: a light punch cannot cancel a swing that is already underway.
    const committed = !heavy && kind !== 'dash' && (e.state === 'windup' || e.state === 'strike' || e.state === 'wind' || e.state === 'lunge');
    const armored = (T.armor && !heavy) || committed;
    e.kvx = ux * knock * (armored ? 0.3 : 1); e.kvy = uy * knock * (armored ? 0.3 : 1);
    if (!armored && stagger > 0) { e.stagger = Math.max(e.stagger, stagger); if (e.state !== 'recover') e.state = 'walk'; e.timer = 0; e.aiming = false; }
    s.stats.hits++;
    s.combo++; s.comboT = C.COMBO_WINDOW; s.comboMax = Math.max(s.comboMax, s.combo);
    if (kind !== 'special') s.rage = Math.min(CB.rageMax, s.rage + CB.rageHit);   // the shockwave must not recharge itself
    s.score += 25 * comboMult(s);
    s.events.push({ type: 'hit', x: e.x, y: e.y, dmg, ux, uy, heavy: !!heavy, kind, n: n || 0, armored: !!(T.armor && !heavy), combo: s.combo });
    if (e.hp <= 0) { killEnemy(s, e, kind); return; }
    if (T.boss) {                                        // phase changes call in help
      const f = e.hp / e.maxHp;
      if ((f < 0.66 && !e.ph1) || (f < 0.33 && !e.ph2)) {
        if (f < 0.33) e.ph2 = true; else e.ph1 = true;
        for (let i = 0; i < 3; i++) spawnEnemy(s, { type: i === 1 ? 'sprinter' : 'chaser', x: clamp(e.x + (i - 1) * 90, 60, W - 60), y: clamp(e.y + (i % 2 ? -80 : 80), 60, H - 70) });
        s.events.push({ type: 'boss-phase', x: e.x, y: e.y });
      }
    }
  }

  function killEnemy(s, e, kind) {
    const T = TYPES[e.type];
    e.dead = true; s.stats.kills++;
    s.score += T.score * comboMult(s);
    if (kind !== 'special') s.rage = Math.min(CB.rageMax, s.rage + CB.rageKill);
    s.events.push({ type: 'kill', x: e.x, y: e.y, kind: e.type, ux: e.kvx, uy: e.kvy });
    if (s.rng() < CB.dropChance) s.pickups.push({ type: 'heart', x: clamp(e.x, 60, W - 60), y: clamp(e.y, 60, H - 70), taken: false, drop: true });
  }

  function perfectDodge(s, e) {
    if (e.dodged) return;
    e.dodged = true;
    const p = s.player;
    p.charges = Math.min(P.maxCharges, p.charges + 1);
    s.rage = Math.min(CB.rageMax, s.rage + CB.rageDodge);
    s.score += 150 * comboMult(s); s.stats.dodges++; s.slowmo = 0.2;
    s.events.push({ type: 'dodge', x: p.x, y: p.y });
  }

  function useSpecial(s) {
    const p = s.player;
    if (!canAct(s) || s.rage < CB.rageMax) return false;
    s.rage = 0; p.atk = null; p.invuln = Math.max(p.invuln, 0.5);
    const sp = CB.special;
    s.events.push({ type: 'special', x: p.x, y: p.y, r: sp.radius });
    for (const e of s.enemies) {
      if (e.dead || e.spawnT > 0) continue;
      const vx = e.x - p.x, vy = e.y - p.y, d = Math.hypot(vx, vy);
      if (d > sp.radius) continue;
      const u = d > 1 ? { x: vx / d, y: vy / d } : { x: 1, y: 0 };
      damageEnemy(s, e, sp.dmg, u.x, u.y, sp.knock, sp.stagger, true, 'special', 0);
    }
    s.projectiles.length = 0;
    return true;
  }

  // ---------------------------------------------------------------------
  // Enemies
  // ---------------------------------------------------------------------
  const hpFor = (s, T) => (T.boss ? (s.level.bossHp || T.hp) : Math.max(1, Math.round(T.hp * (T.armor ? 1 : (s.level.hpMul || 1)))));

  function spawnEnemy(s, sp) {
    const T = TYPES[sp.type];
    let x, y;
    if (sp.x != null) { x = sp.x; y = sp.y; }
    else {
      const side = sp.side || 'right';
      if (side === 'top') { x = s.rng.int(520, W - 80); y = 30; }
      else if (side === 'bottom') { x = s.rng.int(520, W - 80); y = H - 30; }
      else { x = W - 20; y = sp.y != null ? sp.y : s.rng.int(50, H - 50); }
    }
    const e = {
      id: s.nextId++, type: sp.type, x, y, r: T.r, hp: hpFor(s, T), maxHp: hpFor(s, T),
      catchR: (s.classic && sp.type === 'chaser') ? C.CLASSIC.catchR : T.catchR,
      state: 'walk', timer: 0, cd: 0.5 + s.rng() * 0.6, stagger: 0, flash: 0, kvx: 0, kvy: 0,
      spawnT: s.classic ? 0 : 0.7, dirX: 0, dirY: 0, face: -1, phase: s.rng() * 6.28,
      fireT: 1.6 + s.rng() * 0.8, aim: 0, aiming: false, speedMul: s.level.enemySpeed || 1,
      dodged: false, struck: false, dead: false,
    };
    if (!s.classic) resolveRects(e, e.r, s.rects);
    s.enemies.push(e);
    s.events.push({ type: 'spawn', x: e.x, y: e.y, kind: e.type });
  }

  function enemyLOS(s, e) {
    return !s.rects.length || !segBlocked(e.x, e.y, s.player.x, s.player.y, s.rects, e.r - 2);
  }

  // Which way should this enemy walk to reach the player?
  function chaseDir(s, e) {
    const p = s.player;
    if (enemyLOS(s, e)) return unit(p.x - e.x, p.y - e.y);
    if (s.flow) {
      const f = flowStep(s.flow, s.blocked, e.x, e.y);
      if (f) return f;
    }
    return unit(p.x - e.x, p.y - e.y);
  }

  function moveEnemy(s, e, ux, uy, speed) {
    e.x += ux * speed; e.y += uy * speed;
    if (Math.abs(ux) > 0.2) e.face = ux > 0 ? 1 : -1;
    const hit = s.rects.length ? resolveRects(e, e.r, s.rects) : false;
    e.x = clamp(e.x, 0, W); e.y = clamp(e.y, 10, H - 10);
    return hit;
  }

  // Did this enemy's attack connect? Dashing through it is a perfect dodge.
  function enemyStrike(s, e, T, dist) {
    const p = s.player;
    if (!s.classic && p.dashing && dist < T.strikeR + 14) { perfectDodge(s, e); return; }
    if (dist < T.strikeR) damagePlayer(s, T.dmg, e.x, e.y, e.type);
  }

  function updateEnemies(s) {
    const p = s.player;
    const slow = s.chrono > 0 ? C.CHRONO_SLOW : 1, dtE = TICK * slow;

    if (s.blocked && s.tick - s.flowTick >= 6) { s.flow = bfs(s.blocked, p.x, p.y); s.flowTick = s.tick; }

    for (const e of s.enemies) {
      if (e.dead) continue;
      if (e.flash > 0) e.flash -= TICK;
      if (e.spawnT > 0) { e.spawnT -= TICK; continue; }
      if (e.kvx || e.kvy) {                              // knockback slide
        moveEnemy(s, e, e.kvx, e.kvy, 1);
        e.kvx *= 0.8; e.kvy *= 0.8;
        if (Math.abs(e.kvx) < 0.2 && Math.abs(e.kvy) < 0.2) { e.kvx = 0; e.kvy = 0; }
      }
      if (e.stagger > 0) { e.stagger -= TICK; e.aiming = false; continue; }

      const T = TYPES[e.type], mul = s.diff.speed * e.speedMul;
      const dist = Math.hypot(p.x - e.x, p.y - e.y);

      if (e.type === 'chaser' || e.type === 'brute' || e.type === 'boss') {
        if (s.classic) {
          const u = chaseDir(s, e);
          moveEnemy(s, e, u.x, u.y, T.speed * mul * slow);
        } else if (e.state === 'walk') {
          if (dist > T.atkRange * 0.8) { const u = chaseDir(s, e); moveEnemy(s, e, u.x, u.y, T.speed * mul * slow); }
          else if (Math.abs(p.x - e.x) > 4) e.face = p.x > e.x ? 1 : -1;
          e.cd -= dtE;
          if (dist < T.atkRange && e.cd <= 0 && enemyLOS(s, e)) {
            e.state = 'windup'; e.timer = T.windup; e.dodged = false;
            s.events.push({ type: 'enemy-wind', x: e.x, y: e.y, kind: e.type });
          }
        } else if (e.state === 'windup') {
          e.timer -= dtE;
          if (Math.abs(p.x - e.x) > 4) e.face = p.x > e.x ? 1 : -1;
          if (e.timer <= 0) { e.state = 'strike'; e.timer = 0.12; e.struck = false; }
        } else if (e.state === 'strike') {
          if (!e.struck) { e.struck = true; s.events.push({ type: 'enemy-strike', x: e.x, y: e.y, kind: e.type, r: T.strikeR }); enemyStrike(s, e, T, dist); }
          e.timer -= dtE;
          if (e.timer <= 0) { e.state = 'recover'; e.timer = T.recover; }
        } else {                                         // recover
          e.timer -= dtE;
          if (e.timer <= 0) { e.state = 'walk'; e.cd = T.atkCd; }
        }
      } else if (e.type === 'sprinter') {
        if (e.state === 'walk') {
          const u = chaseDir(s, e);
          moveEnemy(s, e, u.x, u.y, T.speed * mul * slow);
          e.cd -= dtE;
          if (e.cd <= 0 && dist < T.range && dist > T.minRange && enemyLOS(s, e)) {
            e.state = 'wind'; e.timer = T.wind; e.dodged = false;
            s.events.push({ type: 'wind', x: e.x, y: e.y });
          }
        } else if (e.state === 'wind') {
          e.timer -= dtE;
          if (Math.abs(p.x - e.x) > 4) e.face = p.x > e.x ? 1 : -1;
          if (e.timer <= 0) {
            const u = unit(p.x - e.x, p.y - e.y);
            e.dirX = u.x; e.dirY = u.y; e.state = 'lunge'; e.timer = T.lungeT; e.struck = false;
            s.events.push({ type: 'lunge', x: e.x, y: e.y });
          }
        } else if (e.state === 'lunge') {
          const hit = moveEnemy(s, e, e.dirX, e.dirY, T.lunge * mul * slow);
          e.timer -= dtE;
          const d2 = Math.hypot(p.x - e.x, p.y - e.y);
          if (!e.struck && d2 < T.catchR + 4) {
            e.struck = true;
            if (s.classic) damagePlayer(s, 1, e.x, e.y, e.type);
            else if (p.dashing) perfectDodge(s, e);
            else { damagePlayer(s, T.dmg, e.x, e.y, e.type); e.state = 'recover'; e.timer = T.recover; }
          }
          if (e.state === 'lunge' && (e.timer <= 0 || hit)) { e.state = 'recover'; e.timer = T.recover; }
        } else {                                         // 'recover': dazed, wide open for a counter
          e.timer -= dtE;
          if (e.timer <= 0) { e.state = 'walk'; e.cd = 1.8; }
        }
      } else if (e.type === 'shooter') {
        const los = enemyLOS(s, e);
        if (!los) e.fireT = Math.max(e.fireT, T.telegraph + 0.05);
        else e.fireT -= dtE;
        if (los && e.fireT > 0.2) e.aim = Math.atan2(p.y - e.y, p.x - e.x);
        e.aiming = los && e.fireT < T.telegraph;
        if (e.fireT <= 0) {
          const sp = T.projSpeed * s.diff.proj;
          s.projectiles.push({ x: e.x, y: e.y, vx: Math.cos(e.aim) * sp, vy: Math.sin(e.aim) * sp, life: 4, r: 9 });
          s.events.push({ type: 'shoot', x: e.x, y: e.y });
          e.fireT = T.every / s.diff.proj; e.aiming = false;
        }
      }
    }

    // Keep enemies from stacking on one pixel.
    const sp = C.CLASSIC.spacing;
    for (let i = 0; i < s.enemies.length; i++) {
      const a = s.enemies[i];
      if (a.dead || a.type === 'shooter' || a.spawnT > 0 || a.state === 'lunge') continue;
      for (let j = 0; j < i; j++) {
        const b = s.enemies[j];
        if (b.dead || b.type === 'shooter' || b.spawnT > 0 || b.state === 'lunge') continue;
        let sx = a.x - b.x, sy = a.y - b.y, sd = Math.hypot(sx, sy);
        const want = Math.max(sp, a.r + b.r);
        if (sd >= want) continue;
        if (sd < 0.01) { sx = Math.cos(i); sy = Math.sin(i); sd = 0; } else { sx /= sd; sy /= sd; }
        const push = (want - sd) * 0.5;
        a.x += sx * push; a.y += sy * push; b.x -= sx * push; b.y -= sy * push;
      }
    }

    // Nobody walks through Dashman (classic keeps the original overlap rules).
    if (!s.classic && !p.entering) {
      for (const e of s.enemies) {
        if (e.dead || e.spawnT > 0 || e.state === 'lunge') continue;
        const vx = e.x - p.x, vy = e.y - p.y, d = Math.hypot(vx, vy), want = e.r + P.r - 4;
        if (d < want && d > 0.01) { e.x = p.x + vx / d * want; e.y = p.y + vy / d * want; }
      }
    }
  }

  function updateProjectiles(s) {
    const p = s.player, slow = s.chrono > 0 ? C.CHRONO_SLOW : 1;
    for (let i = s.projectiles.length - 1; i >= 0; i--) {
      const b = s.projectiles[i];
      if (!b) continue;                                  // a shield break can clear the whole list mid-loop
      b.x += b.vx * slow; b.y += b.vy * slow; b.life -= TICK * slow;
      let dead = b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20;
      if (!dead && s.rects.length) {
        for (const [rx, ry, rw, rh] of s.rects) if (b.x > rx && b.x < rx + rw && b.y > ry && b.y < ry + rh) { dead = true; break; }
      }
      if (!dead && !p.entering && Math.hypot(b.x - p.x, b.y - p.y) < b.r + P.r - 4) {
        if (!invulnerable(s)) { damagePlayer(s, 1, b.x - b.vx, b.y - b.vy, 'shot'); dead = true; }
      }
      if (dead) { s.events.push({ type: 'shot-gone', x: b.x, y: b.y }); s.projectiles.splice(i, 1); }
    }
  }

  // ---------------------------------------------------------------------
  // Tick
  // ---------------------------------------------------------------------
  function step(s, input) {
    s.events = [];
    if (s.outcome !== 'playing') return;
    input = input || {};
    const p = s.player;
    s.tick++; s.time += TICK;

    if (s.level.gate.type === 'clear' && !s.cleared && s.spawnIdx >= s.spawnQueue.length && s.enemies.length === 0 && s.time > 0.5) s.cleared = true;
    const open = gateOpenAt(s, s.time);
    if (open !== s.gateWasOpen) { s.events.push({ type: open ? 'gate-open' : 'gate-close' }); s.gateWasOpen = open; }

    // dash resources
    if (s.classic) {
      if (p.cooling) { p.coolLeft -= TICK; if (p.coolLeft <= 0) { p.cooling = false; p.charges = C.CLASSIC.dashes; s.events.push({ type: 'ready' }); } }
    } else if (p.charges < P.maxCharges) {
      p.rechargeT += TICK * s.diff.regen;
      if (p.rechargeT >= P.recharge) { p.charges += 1; p.rechargeT = 0; s.events.push({ type: 'charge', n: p.charges }); }
    }
    if (p.invuln > 0) p.invuln -= TICK;
    if (p.hitStun > 0) p.hitStun -= TICK;
    if (p.bufferT > 0) p.bufferT -= TICK;
    if (s.chrono > 0) { s.chrono -= TICK; if (s.chrono <= 0) s.events.push({ type: 'chrono-end' }); }
    if (s.slowmo > 0) s.slowmo -= TICK;
    if (s.comboT > 0) { s.comboT -= TICK; if (s.comboT <= 0) s.combo = 0; }

    // inputs
    if (input.dashDir) dash(s, input.dashDir.x, input.dashDir.y);
    if (input.special) useSpecial(s);
    if (input.attack && !s.classic) { p.bufferT = CB.buffer; p.bufAim = input.attack === true ? null : input.attack; }
    updateAttack(s);

    // spawns
    while (s.spawnIdx < s.spawnQueue.length && s.spawnQueue[s.spawnIdx].t * s.diff.spawn <= s.time) {
      spawnEnemy(s, s.spawnQueue[s.spawnIdx++]);
    }

    // movement
    const px0 = p.x, py0 = p.y;
    if (p.entering) {
      p.x += P.speed; p.moving = true;
      if (p.x >= P.entryX) p.entering = false;
    } else if (p.dashing) {
      p.x += p.dx * P.dashSpeed; p.y += p.dy * P.dashSpeed;
      p.dashLeft -= P.dashSpeed;
      if (p.dashLeft <= 0) p.dashing = false;
    } else if (p.hitStun > 0) {
      p.moving = false;
    } else {
      let mx = input.x || 0, my = input.y || 0;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      const sp = p.atk ? 0.3 : 1;                        // you plant your feet to punch
      p.x += mx * P.speed * sp; p.y += my * P.speed * sp;
      if (len > 0.05) { p.moving = true; if (!p.atk && Math.abs(mx) > 0.2) p.face = mx > 0 ? 1 : -1; } else p.moving = false;
    }
    if (p.kvx || p.kvy) {
      p.x += p.kvx; p.y += p.kvy; p.kvx *= 0.8; p.kvy *= 0.8;
      if (Math.abs(p.kvx) < 0.2 && Math.abs(p.kvy) < 0.2) { p.kvx = 0; p.kvy = 0; }
    }
    if (!p.entering) {
      if (s.rects.length) resolveRects(p, P.r, s.rects);
      let maxX = W - A.wallMargin;
      if (gateOpenAt(s, s.time) && Math.abs(p.y - GATE_Y) < A.gateHalf) maxX += 10;   // the open gate lets you through
      p.x = clamp(p.x, A.wallMargin, maxX);
      p.y = clamp(p.y, A.wallMargin, H - A.floorMargin);
    }
    const moved = Math.hypot(p.x - px0, p.y - py0);
    s.stats.moved += moved;
    p.phase += moved * 0.11;

    updateEnemies(s);
    updateProjectiles(s);

    // Dash strike: dashing through an enemy hurts it (and dodges whatever it was doing).
    if (!s.classic && p.dashing) {
      const ds = CB.dashStrike;
      for (const e of s.enemies) {
        if (e.dead || e.spawnT > 0 || p.hitIds.indexOf(e.id) >= 0) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) < P.r + e.r + 10) {
          p.hitIds.push(e.id);
          if (e.state === 'windup' || e.state === 'strike' || e.state === 'wind' || e.state === 'lunge') perfectDodge(s, e);
          damageEnemy(s, e, ds.dmg, p.dx, p.dy, ds.knock, ds.stagger, false, 'dash', 0);
          if (TYPES[e.type].armor) s.events.push({ type: 'clank', x: e.x, y: e.y });
        }
      }
    }

    // pickups
    if (!p.entering) {
      for (const k of s.pickups) {
        if (k.taken || Math.hypot(k.x - p.x, k.y - p.y) > 28) continue;
        if (k.type === 'heart' && p.hp >= p.maxHp) continue;     // keep it for when you need it
        k.taken = true;
        if (k.type === 'coin') { s.stats.coins++; s.score += 100; }
        else if (k.type === 'key') { s.stats.keys++; s.score += 150; }
        else if (k.type === 'shield') p.shield = true;
        else if (k.type === 'chrono') s.chrono = C.CHRONO;
        else if (k.type === 'heart') p.hp = Math.min(p.maxHp, p.hp + 2);
        s.events.push({ type: 'pickup', kind: k.type, x: k.x, y: k.y });
      }
    }

    // Classic rules: touch = death, exactly like the original.
    if (s.classic) {
      for (const e of s.enemies) {
        if (e.spawnT > 0) continue;
        if (Math.hypot(p.x - e.x, p.y - e.y) < e.catchR) { damagePlayer(s, 1, e.x, e.y, e.type); if (s.outcome !== 'playing') break; }
      }
    }

    s.enemies = s.enemies.filter(e => !e.dead);
    if (s.outcome !== 'playing') return;

    // escape
    if (!p.entering && gateOpenAt(s, s.time) && p.x > W - A.wallMargin && Math.abs(p.y - GATE_Y) < A.gateHalf) finish(s);
  }

  function finish(s) {
    const L = s.level, p = s.player;
    s.outcome = 'escaped';
    let bonus = 0;
    if (!s.classic) {
      bonus = 1000 + (L.stage ? L.stage * 250 : 0) + p.hp * 50 + Math.max(0, Math.round(((L.par || 30) - s.time) * (L.par ? 40 : 20)));
      s.score += bonus;
    }
    const timeStar = L.par > 0 && s.time <= L.par;
    const coinStar = s.coinsTotal > 0 && s.stats.coins === s.coinsTotal;
    s.result = {
      time: s.time, score: s.score, bonus, coins: s.stats.coins, coinsTotal: s.coinsTotal,
      stars: L.par > 0 ? 1 + (timeStar ? 1 : 0) + (coinStar ? 1 : 0) : 0, timeStar, coinStar,
      kills: s.stats.kills, dodges: s.stats.dodges, dashes: s.stats.dashes, comboMax: s.comboMax,
      hp: p.hp, flawless: s.stats.damageTaken === 0,
    };
    s.events.push({ type: 'escape' });
  }

  // Direction a walker at (x,y) should take to reach (tx,ty) around obstacles.
  // Used by the tests' bot; cheap enough to call every tick.
  function pathDir(s, x, y, tx, ty) {
    if (!s.rects.length || !segBlocked(x, y, tx, ty, s.rects, 16)) return unit(tx - x, ty - y);
    const dist = bfs(s.blocked, tx, ty);
    return flowStep(dist, s.blocked, x, y) || unit(tx - x, ty - y);
  }

  D.Sim = { create, step, dash, dashTo, gateInfo, gateOpenAt, pathDir, autoAim, comboMult, TYPES, resolveRects, segBlocked, buildBlocked, bfs, cellOf, COLS, ROWS, CELL };
})(typeof window !== 'undefined' ? window : globalThis);
