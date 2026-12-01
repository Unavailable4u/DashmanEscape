/* Dashman Escape - canvas renderer. Reads simulation state, draws it. No game logic. */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};
  const C = D.CFG, W = C.W, H = C.H, CB = C.COMBAT;
  const Fx = D.Fx;
  const FONT = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const MONO = 'ui-monospace, Consolas, "SFMono-Regular", Menlo, monospace';
  const GATE_Y = H / 2, GATE_H = C.ARENA.gateHalf;

  const COLORS = {
    player: '#19c06a', scarf: '#ff4d5e',
    chaser: null,      // uses theme ink
    sprinter: '#ff8a1f', brute: '#b0302c', shooter: '#8e5bff', boss: '#c4262e',
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const fmt = n => Math.round(n).toLocaleString('en-US');

  // ---------------------------------------------------------------------
  // Stickman. Local space: facing +x, origin = middle of the torso.
  // Limb angles are measured from "straight down", positive toward the front.
  // ---------------------------------------------------------------------
  function limb(c, x0, y0, th1, l1, th2, l2) {
    const x1 = x0 + Math.sin(th1) * l1, y1 = y0 + Math.cos(th1) * l1;
    const x2 = x1 + Math.sin(th2) * l2, y2 = y1 + Math.cos(th2) * l2;
    c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2);
    return [x2, y2];
  }

  function drawStick(c, o) {
    const sc = o.sc || 1, lw = o.lw || 3, ph = o.phase || 0, t = o.t || 0, u = o.u || 0;
    const col = o.flash > 0 ? '#ffffff' : o.color;
    c.save();
    c.translate(o.x, o.y);
    c.scale((o.face || 1) * sc, sc);
    if (o.rot) c.rotate(o.rot);
    c.globalAlpha = o.alpha == null ? 1 : o.alpha;
    c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = col; c.lineWidth = lw / Math.sqrt(sc);

    let lean = 0, bob = 0;
    let fa = 0.2, fa2 = 0.9, ba = -0.2, ba2 = 0.4;           // front / back arm: upper, fore
    let fl = 0.18, fl2 = 0.1, bl = -0.18, bl2 = -0.1;        // front / back leg: thigh, shin
    const aim = o.aimTh == null ? Math.PI / 2 : o.aimTh;
    let gun = false;

    switch (o.pose) {
      case 'walk': {
        const s = Math.sin(ph), k = Math.cos(ph);
        fl = s * 0.85; fl2 = fl - 0.25 - Math.max(0, k) * 0.7;
        bl = -s * 0.85; bl2 = bl - 0.25 - Math.max(0, -k) * 0.7;
        fa = -s * 0.8; fa2 = fa + 0.55; ba = s * 0.8; ba2 = ba + 0.55;
        bob = -Math.abs(k) * 1.6; lean = 0.08;
        break;
      }
      case 'jab': case 'cross': {
        const e = u < 0.5 ? u / 0.5 : 1;
        const punch = lerp(-0.5, aim, e);
        if (o.pose === 'jab') { fa = punch; fa2 = punch; ba = 0.5; ba2 = 1.6; } else { ba = punch; ba2 = punch; fa = 0.6; fa2 = 1.7; }
        lean = 0.22 * e * (o.pose === 'jab' ? 1 : 1.4); fl = 0.55; fl2 = 0.05; bl = -0.5; bl2 = -0.7;
        break;
      }
      case 'kick': {
        const e = u < 0.5 ? u / 0.5 : 1;
        const th = lerp(0.1, aim, e);
        fl = th; fl2 = th; bl = -0.2; bl2 = -0.35;
        fa = -0.9; fa2 = -0.5; ba = 1.2; ba2 = 1.7;
        lean = -0.32 * e;
        break;
      }
      case 'dash':
        lean = 0.6; fl = 1.25; fl2 = 1.0; bl = -1.15; bl2 = -1.55; fa = -2.1; fa2 = -1.9; ba = -1.7; ba2 = -1.5; bob = 2;
        break;
      case 'hurt':
        lean = -0.4; fa = 2.4; fa2 = 2.2; ba = -2.2; ba2 = -2.0; fl = 0.5; fl2 = 0.7; bl = -0.5; bl2 = -0.9;
        break;
      case 'windup': {
        const e = clamp01(u);
        const up = lerp(0.5, 3.0, e);
        fa = up; fa2 = up + 0.1; ba = lerp(0.3, 3.4, e); ba2 = ba - 0.1;
        lean = -0.18 * e; fl = 0.3; bl = -0.3; bob = -2 * e;
        break;
      }
      case 'strike':
        lean = 0.55; fa = 1.3; fa2 = 1.1; ba = 1.0; ba2 = 0.9; fl = 0.8; fl2 = 0.2; bl = -0.7; bl2 = -0.9;
        break;
      case 'crouch': {
        const sh = Math.sin(t * 40) * 0.05;
        lean = 0.6 + sh; fl = 1.0; fl2 = 0.1; bl = -0.9; bl2 = -1.4; fa = -1.4; fa2 = -1.2; ba = -1.0; ba2 = -0.9; bob = 6;
        break;
      }
      case 'aim':
        gun = true; fa = aim; fa2 = aim; ba = 0.2; ba2 = 0.9; fl = 0.35; bl = -0.35; fl2 = 0.1; bl2 = -0.1; lean = 0.05;
        break;
      case 'dizzy':
        lean = Math.sin(t * 9) * 0.22; fa = 0.4; fa2 = 0.2; ba = -0.4; ba2 = -0.2; fl = 0.35; bl = -0.35;
        break;
      case 'idle': default:
        bob = Math.sin(t * 3 + (o.seed || 0)) * 0.9;
        fa = 0.5; fa2 = 1.5; ba = -0.15; ba2 = 0.9; fl = 0.28; fl2 = 0.2; bl = -0.28; bl2 = -0.2;
    }

    c.translate(0, bob);
    c.rotate(lean);

    // body
    c.beginPath();
    c.moveTo(0, -15); c.lineTo(0, 15);                                   // torso
    limb(c, 0, -10, ba, 11, ba2, 11);                                    // back arm
    limb(c, 0, 15, bl, 17, bl2, 17);                                     // back leg
    c.stroke();
    c.beginPath();
    limb(c, 0, -10, fa, 11, fa2, 11);                                    // front arm
    limb(c, 0, 15, fl, 17, fl2, 17);                                     // front leg
    c.stroke();
    if (o.thick) {                                                       // brutes/bosses: heavy shoulders
      c.lineWidth *= 1.6; c.beginPath(); c.moveTo(-9, -10); c.lineTo(9, -10); c.stroke(); c.lineWidth /= 1.6;
    }
    if (gun) {                                                           // a stubby blaster in the front hand
      const gx = Math.sin(aim) * 22, gy = -10 + Math.cos(aim) * 22;
      c.lineWidth *= 2.2; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + Math.sin(aim) * 10, gy + Math.cos(aim) * 10); c.stroke(); c.lineWidth /= 2.2;
    }
    // head
    c.beginPath(); c.arc(0, -25, 10, 0, Math.PI * 2);
    if (o.headFill) { c.fillStyle = o.headFill; c.fill(); }
    c.stroke();
    if (o.eyes) { c.fillStyle = col; c.beginPath(); c.arc(4, -27, 1.8, 0, Math.PI * 2); c.fill(); }
    if (o.band) {                                                        // Dashman's headband
      c.strokeStyle = COLORS.scarf; c.lineWidth = 3; c.beginPath(); c.moveTo(-9.5, -27); c.lineTo(9.5, -27); c.stroke();
    }
    if (o.crown) {
      c.fillStyle = '#ffd24a'; c.beginPath();
      c.moveTo(-9, -33); c.lineTo(-9, -44); c.lineTo(-4, -38); c.lineTo(0, -46); c.lineTo(4, -38); c.lineTo(9, -44); c.lineTo(9, -33); c.closePath(); c.fill();
    }
    if (o.scarf) {                                                       // flutters behind
      const k = o.scarf;
      c.strokeStyle = COLORS.scarf; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -14);
      const len = 14 + 12 * k;
      for (let i = 1; i <= 3; i++) c.lineTo(-i * len / 3, -14 + Math.sin(t * 11 + i * 1.3) * (2 + 3 * k) + i * (k > 0.5 ? 0 : 2));
      c.stroke();
    }
    c.restore();
  }

  function playerLook(s, now) {
    const p = s.player, o = { x: p.x, y: p.y, face: p.face, color: COLORS.player, lw: 4, phase: p.phase, t: now, eyes: false, band: true, headFill: null };
    o.flash = (p.invuln > 0 && !p.dashing && Math.floor(now * 20) % 2 === 0) ? 1 : 0;
    o.scarf = p.dashing ? 1 : (p.moving ? 0.5 : 0.1);
    if (s.outcome === 'dead') { o.pose = 'hurt'; return o; }
    if (p.hitStun > 0) o.pose = 'hurt';
    else if (p.dashing) o.pose = 'dash';
    else if (p.atk) {
      const a = p.atk, d = a.def, hitEnd = d.startup + d.active, total = hitEnd + d.recover;
      o.pose = a.n === 1 ? 'jab' : a.n === 2 ? 'cross' : 'kick';
      o.u = a.t < hitEnd ? a.t / hitEnd : 1 - (a.t - hitEnd) / (total - hitEnd);
      o.u = clamp01(o.u) * (a.t < hitEnd ? 1 : 0.999);
      o.aimTh = Math.atan2(Math.abs(a.dir.x), a.dir.y);               // from "down", in flipped local coordinates
      if (Math.abs(a.dir.x) < 0.2) o.aimTh = a.dir.y > 0 ? 0.3 : Math.PI - 0.3;
    } else o.pose = p.moving ? 'walk' : 'idle';
    return o;
  }

  function enemyLook(e, now, theme) {
    const sc = e.type === 'boss' ? 2.1 : e.type === 'brute' ? 1.5 : 1;
    const color = e.type === 'chaser' ? theme.ink : COLORS[e.type];
    const o = { x: e.x, y: e.y, face: e.face, color, lw: e.type === 'brute' || e.type === 'boss' ? 5 : 3, sc, phase: e.phase + now * (e.type === 'sprinter' ? 14 : 8), t: now,
                eyes: true, thick: e.type === 'brute' || e.type === 'boss', crown: e.type === 'boss', seed: e.phase, flash: e.flash > 0 ? 1 : 0, headFill: null };
    const T = D.Sim.TYPES[e.type];
    if (e.spawnT > 0) { o.alpha = 0.25 + 0.5 * (1 - e.spawnT / 0.7); o.pose = 'idle'; return o; }
    if (e.stagger > 0) { o.pose = e.stagger > 0.35 ? 'dizzy' : 'hurt'; return o; }
    if (e.type === 'shooter') { o.pose = 'aim'; o.aimTh = Math.atan2(Math.abs(Math.cos(e.aim)), Math.sin(e.aim)); o.face = Math.cos(e.aim) >= 0 ? 1 : -1; return o; }
    if (e.type === 'sprinter') {
      if (e.state === 'wind') { o.pose = 'crouch'; o.flash = Math.floor(now * 24) % 2; return o; }
      if (e.state === 'lunge') { o.pose = 'dash'; return o; }
      if (e.state === 'recover') { o.pose = 'dizzy'; return o; }
      o.pose = 'walk'; return o;
    }
    if (e.state === 'windup') { o.pose = 'windup'; o.u = 1 - e.timer / T.windup; o.flash = (e.timer < 0.14 && Math.floor(now * 30) % 2) ? 1 : 0; return o; }
    if (e.state === 'strike') { o.pose = 'strike'; return o; }
    if (e.state === 'recover') { o.pose = 'idle'; return o; }
    o.pose = 'walk';
    return o;
  }

  // ---------------------------------------------------------------------
  // Small icons
  // ---------------------------------------------------------------------
  function heart(c, x, y, r, fill, stroke) {
    c.beginPath();
    c.moveTo(x, y + r * 0.9);
    c.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.7, y - r * 1.2, x, y - r * 0.45);
    c.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  }
  function shieldIcon(c, x, y, r, fill) {
    c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * 0.85, y - r * 0.55); c.lineTo(x + r * 0.7, y + r * 0.35); c.quadraticCurveTo(x, y + r * 1.15, x - r * 0.7, y + r * 0.35); c.lineTo(x - r * 0.85, y - r * 0.55); c.closePath();
    c.fillStyle = fill; c.fill();
  }
  function pill(c, x, y, w, h, fill) {
    c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, h / 2) : c.rect(x, y, w, h);
    c.fillStyle = fill; c.fill();
  }
  function outlined(c, str, x, y, size, fill, align, stroke) {
    c.font = `800 ${size}px ${FONT}`; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic';
    c.lineWidth = Math.max(3, size / 6); c.lineJoin = 'round'; c.strokeStyle = stroke || 'rgba(0,0,0,0.65)'; c.strokeText(str, x, y);
    c.fillStyle = fill; c.fillText(str, x, y);
  }

  // ---------------------------------------------------------------------
  // World
  // ---------------------------------------------------------------------
  function drawFloor(c, theme) {
    c.fillStyle = theme.bg; c.fillRect(0, 0, W, H);
    c.strokeStyle = theme.grid; c.lineWidth = 1; c.beginPath();
    for (let x = 50; x < W; x += 50) { c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); }
    for (let y = 50; y < H; y += 50) { c.moveTo(0, y + 0.5); c.lineTo(W, y + 0.5); }
    c.stroke();
  }

  function drawObstacles(c, s, theme) {
    for (const [x, y, w, h] of s.rects) {
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(x + 8, y + 10, w, h);                      // drop shadow
      c.fillStyle = theme.obstacle; c.fillRect(x, y, w, h);
      c.fillStyle = theme.obstacleTop; c.fillRect(x, y, w, Math.min(10, h));                    // lit top edge
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, w - 2, h - 2);
      c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 1; c.beginPath();                 // hatching
      for (let k = -h; k < w; k += 18) { c.moveTo(x + Math.max(0, k), y + Math.max(0, -k)); c.lineTo(x + Math.min(w, k + h), y + Math.min(h, h - (w - k))); }
      c.stroke();
    }
  }

  function drawWalls(c, s, theme, now) {
    c.fillStyle = theme.wall; c.fillRect(0, 0, 20, H);                                          // entry wall
    const info = D.Sim.gateInfo(s), open = info.open;
    const gx = W - 22, top = GATE_Y - GATE_H, bot = GATE_Y + GATE_H;
    c.fillStyle = theme.danger; c.fillRect(gx, 0, 22, top); c.fillRect(gx, bot, 22, H - bot);
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(gx, 0, 4, top); c.fillRect(gx, bot, 4, H - bot);
    const pulse = 0.55 + 0.25 * Math.sin(now * 5);
    if (open) {
      const g = c.createLinearGradient(gx - 140, 0, gx + 22, 0); g.addColorStop(0, 'rgba(67,224,143,0)'); g.addColorStop(1, `rgba(67,224,143,${pulse})`);
      c.fillStyle = g; c.fillRect(gx - 140, top, 162, GATE_H * 2);
      c.strokeStyle = '#43e08f'; c.lineWidth = 4; c.strokeRect(gx, top, 22, GATE_H * 2);
      c.fillStyle = '#43e08f'; c.font = `900 30px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 0; i < 3; i++) c.fillText('›', gx - 18 - ((now * 60 + i * 26) % 78), GATE_Y);
    } else {
      c.fillStyle = `rgba(229,72,77,${pulse})`; c.fillRect(gx, top, 22, GATE_H * 2);
      c.strokeStyle = theme.danger; c.lineWidth = 3; c.strokeRect(gx, top, 22, GATE_H * 2);
      c.fillStyle = theme.ink; c.globalAlpha = 0.9; c.font = `800 15px ${FONT}`; c.textAlign = 'right'; c.textBaseline = 'middle';
      const label = info.type === 'clear' ? 'DEFEAT ALL' : info.type === 'keys' ? 'KEYS ' + info.have + '/' + info.need : 'LOCKED';
      c.fillText(label, gx - 10, GATE_Y); c.globalAlpha = 1;
    }
  }

  function drawPickups(c, s, now) {
    for (const k of s.pickups) {
      if (k.taken) continue;
      const bob = Math.sin(now * 3 + k.x * 0.01) * 3, x = k.x, y = k.y + bob;
      const glow = { coin: '#ffd24a', key: '#ffd24a', shield: '#59a8ff', chrono: '#b48cff', heart: '#ff5a7a' }[k.type];
      const g = c.createRadialGradient(x, y, 2, x, y, 26); g.addColorStop(0, glow + 'aa'); g.addColorStop(1, glow + '00');
      c.fillStyle = g; c.fillRect(x - 26, y - 26, 52, 52);
      if (k.type === 'coin') {
        const sq = Math.abs(Math.cos(now * 2.5 + k.x)) * 0.7 + 0.3;
        c.fillStyle = '#ffcf33'; c.strokeStyle = '#b8860b'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, 10 * sq, 10, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      } else if (k.type === 'key') {
        c.strokeStyle = '#ffcf33'; c.fillStyle = '#ffcf33'; c.lineWidth = 4; c.lineCap = 'round';
        c.beginPath(); c.arc(x - 7, y, 7, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + 14, y); c.moveTo(x + 10, y); c.lineTo(x + 10, y + 7); c.moveTo(x + 14, y); c.lineTo(x + 14, y + 6); c.stroke();
      } else if (k.type === 'shield') shieldIcon(c, x, y, 13, '#59a8ff');
      else if (k.type === 'heart') heart(c, x, y, 11, '#ff5a7a', '#a3243f');
      else if (k.type === 'chrono') {
        c.strokeStyle = '#b48cff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 12, 0, Math.PI * 2); c.moveTo(x, y); c.lineTo(x, y - 8); c.moveTo(x, y); c.lineTo(x + 6, y + 3); c.stroke();
      }
    }
  }

  function drawGround(c, s, theme, now) {
    for (const e of s.enemies) {                                                // spawn portals
      if (e.spawnT > 0) {
        const k = 1 - e.spawnT / 0.7;
        c.strokeStyle = theme.danger; c.lineWidth = 3; c.globalAlpha = 0.8; c.beginPath(); c.ellipse(e.x, e.y + 30, 12 + 26 * k, 5 + 9 * k, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
      } else {                                                                   // soft shadow
        const sc = e.type === 'boss' ? 2.1 : e.type === 'brute' ? 1.5 : 1;
        c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(e.x, e.y + 36 * sc, 14 * sc, 5 * sc, 0, 0, Math.PI * 2); c.fill();
      }
      if (e.type === 'shooter' && e.aiming && e.spawnT <= 0 && e.stagger <= 0) {      // aim line
        c.strokeStyle = 'rgba(255,60,60,0.85)'; c.lineWidth = 2; c.setLineDash([10, 8]); c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + Math.cos(e.aim) * 1400, e.y + Math.sin(e.aim) * 1400); c.stroke(); c.setLineDash([]);
      }
      if ((e.state === 'windup') && e.stagger <= 0 && e.type !== 'sprinter') {         // danger zone for melee windups
        const T = D.Sim.TYPES[e.type], k = 1 - e.timer / T.windup;
        c.fillStyle = `rgba(255,70,50,${0.10 + 0.22 * k})`; c.beginPath(); c.arc(e.x, e.y + 10, T.strikeR, 0, Math.PI * 2); c.fill();
        c.strokeStyle = `rgba(255,70,50,${0.4 + 0.5 * k})`; c.lineWidth = 2; c.stroke();
      }
      if (e.type === 'sprinter' && e.state === 'wind') {                              // lunge line
        const p = s.player, d = Math.hypot(p.x - e.x, p.y - e.y) || 1;
        c.strokeStyle = 'rgba(255,138,31,0.7)'; c.lineWidth = 2; c.setLineDash([6, 8]); c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + (p.x - e.x) / d * 320, e.y + (p.y - e.y) / d * 320); c.stroke(); c.setLineDash([]);
      }
    }
    const p = s.player;
    c.fillStyle = 'rgba(0,0,0,0.2)'; c.beginPath(); c.ellipse(p.x, p.y + 36, 15, 5, 0, 0, Math.PI * 2); c.fill();
  }

  function drawEntities(c, s, theme, now) {
    const list = [];
    for (const e of s.enemies) list.push({ y: e.y, draw: () => {
      const o = enemyLook(e, now, theme);
      drawStick(c, o);
      const sc = o.sc;
      if (e.stagger > 0.2 && e.spawnT <= 0) {                                          // dizzy stars
        c.fillStyle = '#ffd24a'; c.font = `700 ${14 * sc}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let i = 0; i < 3; i++) { const a = now * 6 + i * 2.1; c.fillText('★', e.x + Math.cos(a) * 16 * sc, e.y - 40 * sc + Math.sin(a) * 5); }
      }
      if (e.type === 'sprinter' && e.state === 'lunge') {                              // speed lines
        c.strokeStyle = 'rgba(255,138,31,0.6)'; c.lineWidth = 3; c.beginPath();
        for (let i = 0; i < 4; i++) { const yy = e.y - 20 + i * 14; c.moveTo(e.x - e.face * 22, yy); c.lineTo(e.x - e.face * (46 + i * 8), yy); } c.stroke();
      }
      if (e.state === 'windup' || e.state === 'wind') {                                // "!" tell
        outlined(c, '!', e.x, e.y - 46 * sc - 6, 28 * Math.max(1, sc * 0.7), '#ff3b3b', 'center');
      }
      if (e.hp < e.maxHp || e.type === 'boss' || e.type === 'brute') {                 // health bar
        const w = 34 * Math.max(1, sc * 0.8), bx = e.x - w / 2, by = e.y - 50 * sc - 8;
        c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(bx - 1, by - 1, w + 2, 6);
        c.fillStyle = e.hp / e.maxHp > 0.4 ? '#43e08f' : '#ff4d4d'; c.fillRect(bx, by, w * Math.max(0, e.hp / e.maxHp), 4);
      }
    } });
    list.push({ y: s.player.y, draw: () => {
      const p = s.player;
      if (Fx.trail.length && p.dashing) {                                              // afterimages
        for (let i = 0; i < Fx.trail.length; i++) { const tr = Fx.trail[i]; drawStick(c, { x: tr.x, y: tr.y, face: tr.face, color: '#2a8bff', lw: 3, pose: 'dash', alpha: 0.35 * (1 - i / Fx.trail.length), t: now }); }
      }
      drawStick(c, playerLook(s, now));
      if (p.shield) {
        c.strokeStyle = 'rgba(89,168,255,0.85)'; c.lineWidth = 3; c.fillStyle = 'rgba(89,168,255,0.14)';
        c.beginPath(); c.arc(p.x, p.y, 40 + Math.sin(now * 6) * 1.5, 0, Math.PI * 2); c.fill(); c.stroke();
      }
    } });
    list.sort((a, b) => a.y - b.y).forEach(i => i.draw());
  }

  function drawProjectiles(c, s, theme) {
    for (const b of s.projectiles) {
      const g = c.createRadialGradient(b.x, b.y, 1, b.x, b.y, 18); g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#c58bff'); g.addColorStop(1, 'rgba(142,91,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(b.x, b.y, 18, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(142,91,255,0.5)'; c.lineWidth = 4; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 4, b.y - b.vy * 4); c.stroke();
    }
  }

  function drawFx(c, s, theme) {
    for (const a of Fx.arcs) {                                                       // slash arcs
      const u = a.t / a.life, def = CB.attacks[a.n - 1], phi = Math.atan2(a.dy, a.dx);
      const span = def.arc * 0.9, start = phi - span / 2;
      c.strokeStyle = a.n === 3 ? `rgba(255,170,40,${1 - u})` : a.n === 2 ? `rgba(150,220,255,${1 - u})` : `rgba(255,255,255,${1 - u})`;
      c.lineWidth = (a.n === 3 ? 14 : 8) * (1 - u) + 2; c.lineCap = 'round';
      c.beginPath(); c.arc(s.player.x + a.dx * 10, s.player.y + a.dy * 10, def.reach * (0.62 + 0.3 * u), start, start + span * Math.min(1, u * 2.2)); c.stroke();
    }
    for (const r of Fx.rings) {
      const u = r.t / r.life, k = 1 - Math.pow(1 - u, 2);
      c.strokeStyle = r.color; c.globalAlpha = 1 - u; c.lineWidth = r.w * (1 - u * 0.6);
      c.beginPath(); c.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * k, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
    }
    for (const cp of Fx.corpses) {                                                    // knocked-out stickmen tumble away
      const u = cp.t / cp.life, sc = cp.kind === 'boss' ? 2.1 : cp.kind === 'brute' ? 1.5 : 1;
      drawStick(c, { x: cp.x, y: cp.y, face: cp.face, color: cp.kind === 'chaser' ? theme.ink : COLORS[cp.kind], lw: sc > 1 ? 5 : 3, sc, pose: 'hurt', rot: cp.rot, alpha: 1 - u * u, t: 0, crown: cp.kind === 'boss' });
    }
    for (const p of Fx.parts) {
      c.globalAlpha = clamp01(p.life / p.max); c.fillStyle = p.color;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    c.globalAlpha = 1;
    for (const t of Fx.popups) {
      const u = t.t / t.life, pop = 1 + 0.45 * Math.max(0, 1 - u * 7);
      c.globalAlpha = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1;
      outlined(c, t.str, t.x, t.y, t.size * pop, t.color, 'center');
    }
    c.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------
  function drawHUD(c, s, ui, theme, now) {
    const p = s.player, ink = theme.hud;
    // hearts + shield
    if (!s.classic) {
      for (let i = 0; i < p.maxHp; i++) {
        const x = 40 + i * 30, y = 34;
        const low = p.hp <= 1 && i === 0 && Math.floor(now * 4) % 2 === 0;
        heart(c, x, y, 11, i < p.hp ? (low ? '#ffffff' : '#ff4d5e') : 'rgba(0,0,0,0.25)', i < p.hp ? '#7a1224' : ink);
      }
      if (p.shield) shieldIcon(c, 40 + p.maxHp * 30 + 6, 34, 12, '#59a8ff');
      // rage meter
      const full = s.rage >= CB.rageMax, bx = 30, by = 60, bw = 190;
      pill(c, bx, by, bw, 12, 'rgba(0,0,0,0.3)');
      if (s.rage > 0) pill(c, bx, by, Math.max(12, bw * s.rage / CB.rageMax), 12, full ? (Math.floor(now * 8) % 2 ? '#fff3b0' : '#ffd24a') : '#ff9f1a');
      c.font = `800 12px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = ink;
      c.fillText(full ? 'SHOCKWAVE READY  [E]' : 'RAGE', bx + 2, by + 28);
      // combo
      if (s.combo >= 2) {
        const mult = D.Sim.comboMult(s), k = clamp01(s.comboT / C.COMBO_WINDOW);
        outlined(c, s.combo + ' HIT COMBO' + (mult > 1 ? '  x' + mult : ''), 30, 146, 22 + Math.min(10, s.combo), mult > 1 ? '#ffd24a' : '#ffffff');
        pill(c, 30, 156, 150 * k, 5, '#ffd24a');
      }
    }
    // top-right: level name, time, score
    c.textAlign = 'right'; c.fillStyle = ink; c.textBaseline = 'alphabetic';
    c.font = `700 14px ${FONT}`; c.globalAlpha = 0.7; c.fillText(ui.title || '', W - 150, 24); c.globalAlpha = 1;
    c.font = `800 26px ${MONO}`; c.fillText(s.time.toFixed(1) + 's', W - 150, 52);
    if (!s.classic) { c.font = `700 16px ${MONO}`; c.fillText(fmt(s.score) + ' pts', W - 150, 76); }
    else if (ui.best) { c.font = `700 16px ${MONO}`; c.fillText('Best ' + ui.best.toFixed(1) + 's', W - 150, 76); }

    // top-centre: gate status
    const g = D.Sim.gateInfo(s), cx = W / 2;
    let label, frac = null, col = g.open ? '#43e08f' : theme.danger;
    if (g.type === 'cycle') { label = g.open ? 'GATE OPEN  ' + g.secs.toFixed(1) + 's' : 'Gate opens in ' + g.secs.toFixed(1) + 's'; frac = g.frac; }
    else if (g.type === 'keys') label = g.open ? 'GATE OPEN' : 'Keys ' + g.have + ' / ' + g.need;
    else if (g.type === 'clear') label = g.open ? 'GATE OPEN' : 'Defeat all enemies: ' + g.left + ' left';
    else { label = g.open ? 'GATE OPEN' : 'Gate unlocks in ' + g.secs.toFixed(1) + 's'; frac = g.frac; }
    c.font = `800 20px ${FONT}`; const tw = Math.max(250, c.measureText(label).width + 44);
    pill(c, cx - tw / 2, 14, tw, 40, 'rgba(0,0,0,0.42)');
    c.fillStyle = g.open ? '#7dffb4' : '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, cx, 34);
    if (frac != null) { pill(c, cx - tw / 2 + 16, 46, tw - 32, 4, 'rgba(255,255,255,0.18)'); pill(c, cx - tw / 2 + 16, 46, Math.max(4, (tw - 32) * clamp01(g.open ? 1 - (1 - frac) : frac)), 4, col); }
    // boss bar
    const boss = s.enemies.find(e => e.type === 'boss' && !e.dead);
    if (boss) {
      const bw = 560, bx = cx - bw / 2, by = 70;
      pill(c, bx, by, bw, 16, 'rgba(0,0,0,0.5)'); pill(c, bx, by, Math.max(14, bw * boss.hp / boss.maxHp), 16, '#d6303a');
      c.font = `800 13px ${FONT}`; c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText('THE WARDEN', cx, by + 9);
    }

    // bottom-right: dash charges
    if (s.classic) {
      const ux = W - 80, uy = H - 80;
      c.beginPath(); c.arc(ux, uy, 35, 0, Math.PI * 2); c.fillStyle = '#00c8d4'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#e5484d'; c.stroke();
      if (!p.cooling) {
        c.strokeStyle = '#2a4de0'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(ux - 15, uy); c.lineTo(ux + 15, uy); c.moveTo(ux + 5, uy - 10); c.lineTo(ux + 15, uy); c.lineTo(ux + 5, uy + 10); c.stroke();
        c.fillStyle = '#000'; c.font = `700 24px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(String(p.charges), ux + 18, uy + 32);
      } else {
        c.fillStyle = '#e5484d'; c.font = `800 34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(Math.max(1, Math.ceil(p.coolLeft))), ux, uy + 2);
        c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(ux, uy, 43, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p.coolLeft / C.CLASSIC.cooldown)); c.stroke();
      }
    } else {
      for (let i = 0; i < C.PLAYER.maxCharges; i++) {
        const x = W - 150 + i * 44, y = H - 52, ready = p.charges >= i + 1, charging = Math.floor(p.charges) === i;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(x, y, 17, 0, Math.PI * 2); c.fill();
        if (ready) { c.fillStyle = '#35d0ff'; c.beginPath(); c.arc(x, y, 14, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 6, y); c.lineTo(x + 6, y); c.moveTo(x + 1, y - 5); c.lineTo(x + 6, y); c.lineTo(x + 1, y + 5); c.stroke(); }
        else if (charging) { c.strokeStyle = '#35d0ff'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(p.rechargeT / C.PLAYER.recharge)); c.stroke(); }
      }
    }
    // slow-mo bar
    if (s.chrono > 0) {
      c.fillStyle = 'rgba(0,0,0,0.4)'; pill(c, cx - 110, H - 40, 220, 22, 'rgba(0,0,0,0.4)');
      pill(c, cx - 106, H - 36, Math.max(10, 212 * s.chrono / C.CHRONO), 14, '#b48cff');
      c.font = `800 12px ${FONT}`; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SLOW-MO', cx, H - 29);
    }
    // tutorial hint
    if (ui.hint) {
      c.font = `700 22px ${FONT}`; const w = Math.min(W - 80, c.measureText(ui.hint).width + 56);
      pill(c, cx - w / 2, H - 112, w, 48, 'rgba(0,0,0,0.6)');
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ui.hint, cx, H - 88);
    }
    // banner
    if (Fx.bannerT > 0 && Fx.banner) {
      const u = 1 - Fx.bannerT / 1.4;
      c.globalAlpha = clamp01(Fx.bannerT * 3); outlined(c, Fx.banner, cx, 190 - Math.min(1, u * 4) * -6, 54, '#fff', 'center'); c.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------------
  // Frame
  // ---------------------------------------------------------------------
  function drawFrame(c, canvas, s, ui) {
    const k = canvas.width / W, now = ui.now;
    const theme = D.WORLDS[s.level.world] || D.WORLDS.paper;
    let sx = 0, sy = 0;
    if (Fx.shake > 0) { sx = (Math.random() - 0.5) * 2 * Fx.shake; sy = (Math.random() - 0.5) * 2 * Fx.shake; }
    c.setTransform(k, 0, 0, k, sx * k, sy * k);
    drawFloor(c, theme);
    drawWalls(c, s, theme, now);
    drawObstacles(c, s, theme);
    drawPickups(c, s, now);
    drawGround(c, s, theme, now);
    drawEntities(c, s, theme, now);
    drawProjectiles(c, s, theme);
    drawFx(c, s, theme);
    if (s.chrono > 0) { c.fillStyle = 'rgba(120,90,255,0.10)'; c.fillRect(0, 0, W, H); }
    c.setTransform(k, 0, 0, k, 0, 0);
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.32)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    drawHUD(c, s, ui, theme, now);
    if (Fx.flash > 0) { c.globalAlpha = Fx.flash; c.fillStyle = Fx.flashColor; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    if (ui.joystick) {
      const j = ui.joystick;
      c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.55)'; c.fillStyle = 'rgba(0,0,0,.18)';
      c.beginPath(); c.arc(j.ox, j.oy, 70, 0, Math.PI * 2); c.fill(); c.stroke();
      const dx = j.x - j.ox, dy = j.y - j.oy, d = Math.hypot(dx, dy) || 1, m = Math.min(d, 70);
      c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(j.ox + dx / d * m, j.oy + dy / d * m, 28, 0, Math.PI * 2); c.fill();
    }
  }

  function drawBackdrop(c, canvas, worldKey, now) {          // animated backdrop for the menus
    const k = canvas.width / W, theme = D.WORLDS[worldKey] || D.WORLDS.night;
    c.setTransform(k, 0, 0, k, 0, 0);
    drawFloor(c, theme);
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.9); v.addColorStop(0, 'rgba(0,0,0,0.15)'); v.addColorStop(1, 'rgba(0,0,0,0.75)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    // a stickman scrap that loops forever behind the menu
    const t = now % 6, ph = now * 9;
    const hx = -80 + (t / 6) * (W + 160);
    drawStick(c, { x: hx, y: H - 130, face: 1, color: COLORS.player, lw: 5, sc: 1.6, pose: 'walk', phase: ph, t: now, band: true, scarf: 0.6 });
    drawStick(c, { x: hx - 230, y: H - 130, face: 1, color: theme.ink, lw: 5, sc: 1.6, pose: 'walk', phase: ph * 0.8, t: now, eyes: true });
    drawStick(c, { x: hx - 370, y: H - 130, face: 1, color: COLORS.sprinter, lw: 5, sc: 1.6, pose: 'dash', t: now, eyes: true });
  }

  D.Render = { drawFrame, drawBackdrop, drawStick, COLORS };
})(typeof window !== 'undefined' ? window : globalThis);
