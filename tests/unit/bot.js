// A simple autopilot used to prove every level can be won and to compare difficulty.
// It walks to the objective, fights whatever is close, and dashes out of incoming attacks.
module.exports = function makeBot(D, s, skill) {
  const S = D.Sim, W = D.CFG.W, H = D.CFG.H;
  skill = Object.assign({ dodge: 1, react: 0 }, skill || {});   // dodge: chance to try; react: reaction time in s
  const brng = D.makeRng(777 + (s.level.id || 0));
  let cache = { key: '', tick: -99, dist: null };

  function dirTo(tx, ty) {
    const p = s.player;
    if (!s.rects.length || !S.segBlocked(p.x, p.y, tx, ty, s.rects, 16)) { const d = Math.hypot(tx - p.x, ty - p.y) || 1; return { x: (tx - p.x) / d, y: (ty - p.y) / d }; }
    const key = Math.round(tx) + ',' + Math.round(ty);
    if (cache.key !== key || s.tick - cache.tick > 8) { cache = { key, tick: s.tick }; }
    return S.pathDir(s, p.x, p.y, tx, ty);
  }

  if (s.classic) return function classicInput() {
    const p = s.player, inp = { x: 0, y: 0 };
    if (p.entering) { inp.x = 1; return inp; }
    const foes = s.enemies; let near = null, nd = 1e9;
    for (const e of foes) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < nd) { nd = d; near = e; } }
    const gate = S.gateInfo(s), eta = Math.hypot(W - 20 - p.x, H / 2 - p.y) / (D.CFG.PLAYER.speed * 60);
    const ready = gate.open ? gate.secs > eta + 0.2 : gate.secs <= eta - 0.2;
    let tx, ty;
    if (ready) { tx = W - 10; ty = H / 2; }
    else if (near) { const a = nd || 1; tx = p.x + (p.x - near.x) / a * 200; ty = p.y + (p.y - near.y) / a * 200; }
    else { tx = 400; ty = H / 2; }
    const d = Math.hypot(tx - p.x, ty - p.y) || 1; inp.x = (tx - p.x) / d; inp.y = (ty - p.y) / d;
    if (near && nd < 75 && !p.cooling && p.charges > 0) inp.dashDir = ready ? { x: W - p.x, y: H / 2 - p.y } : { x: p.x - near.x, y: p.y - near.y };
    return inp;
  };

  return function input() {
    const p = s.player, inp = { x: 0, y: 0 };
    if (p.entering) { inp.x = 1; return inp; }
    const foes = s.enemies.filter(e => !e.dead && e.spawnT <= 0);
    let near = null, nd = 1e9;
    for (const e of foes) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < nd) { nd = d; near = e; } }
    const gate = S.gateInfo(s), L = s.level;

    // 1) dodge incoming attacks by dashing straight through the attacker
    if (!s.classic) {
      for (const e of foes) {
        const T = S.TYPES[e.type], d = Math.hypot(e.x - p.x, e.y - p.y);
        const total = e.state === 'windup' ? T.windup : e.state === 'wind' ? T.wind : T.lungeT;
        if (e._react === undefined) e._react = skill.react + (brng() - 0.5) * 0.12;
        const seen = (total - e.timer) >= e._react;       // has the telegraph been on screen long enough to notice?
        const windup = seen && ((e.state === 'windup' && d < T.strikeR + 20) ||
                       (e.state === 'lunge' && d < 140) || (e.state === 'wind' && e.timer < 0.12 && d < 260));
        if (e.state === 'walk') { e._dec = undefined; e._react = undefined; }
        if (windup && e._dec === undefined) e._dec = brng() < skill.dodge;
        if (windup && e._dec && p.charges >= 1 && !p.dashing) { inp.dashDir = e.state === 'windup' ? { x: e.x - p.x, y: e.y - p.y } : { x: -(e.y - p.y), y: e.x - p.x }; break; }
      }
      for (const b of s.projectiles) {
        const d = Math.hypot(b.x - p.x, b.y - p.y);
        if (b._dec === undefined) b._dec = brng() < skill.dodge;
        if (d < 110 && b._dec && p.charges >= 1 && !p.dashing) {
          const vx = b.vx, vy = b.vy; inp.dashDir = { x: -vy, y: vx }; break;
        }
      }
      if (s.rage >= 100 && foes.filter(e => Math.hypot(e.x - p.x, e.y - p.y) < 200).length >= 2) inp.special = true;
    } else if (!p.cooling && near && nd < 95) {
      inp.dashDir = { x: p.x - near.x, y: p.y - near.y };
    }

    // 2) objective
    let goal;
    const needKeys = L.gate.type === 'keys' && s.stats.keys < L.gate.need;
    if (needKeys) {
      let bd = 1e9; for (const k of s.pickups) if (k.type === 'key' && !k.taken) { const d = Math.hypot(k.x - p.x, k.y - p.y); if (d < bd) { bd = d; goal = k; } }
    } else if (!s.classic && p.hp < p.maxHp - 1) {
      let bd = 1e9; for (const k of s.pickups) if (k.type === 'heart' && !k.taken) { const d = Math.hypot(k.x - p.x, k.y - p.y); if (d < bd && d < 350) { bd = d; goal = k; } }
    }
    const distGate = Math.hypot(W - 20 - p.x, H / 2 - p.y), eta = distGate / (D.CFG.PLAYER.speed * 60);
    let go = null;
    if (!goal) {
      const opensIn = gate.open ? 0 : (gate.secs == null ? 99 : gate.secs);
      const ok = gate.open ? (gate.type !== 'cycle' || gate.secs > eta + 0.3) : (gate.type !== 'keys' && opensIn <= eta - 0.2);
      if (ok) go = { x: W - 10, y: H / 2 };
    } else go = { x: goal.x, y: goal.y };

    // 3) fight / move
    const hunt = L.gate.type === 'clear' && !gate.open;
    const engage = !s.classic && near && !go && (hunt || nd < 330);
    const defend = !s.classic && near && nd < 80;
    if (defend || (engage && nd < 75)) {
      inp.attack = { x: near.x - p.x, y: near.y - p.y };
    }
    if (go) {
      const d = dirTo(go.x, go.y); inp.x = d.x; inp.y = d.y;
      if (near && nd < 60 && !s.classic && !inp.dashDir) inp.attack = { x: near.x - p.x, y: near.y - p.y };
    } else if (engage && nd >= 75) {
      const d = dirTo(near.x, near.y); inp.x = d.x; inp.y = d.y;
    } else if (!engage) {
      // wait in a safe spot mid-arena, away from the nearest enemy
      const hx = 760, hy = H / 2;
      const d = dirTo(hx, hy); const dd = Math.hypot(hx - p.x, hy - p.y);
      if (dd > 60) { inp.x = d.x; inp.y = d.y; }
      if (near && nd < 200) { const a = Math.hypot(p.x - near.x, p.y - near.y) || 1; inp.x = (p.x - near.x) / a; inp.y = (p.y - near.y) / a; }
    }
    // keep the classic bot running away from danger
    if (s.classic && near && nd < 220) { const a = nd || 1; inp.x = (p.x - near.x) / a; inp.y = (p.y - near.y) / a; if (go) { const d = dirTo(go.x, go.y); inp.x = d.x * 0.7 + inp.x * 0.3; inp.y = d.y * 0.7 + inp.y * 0.3; } }
    return inp;
  };
};
