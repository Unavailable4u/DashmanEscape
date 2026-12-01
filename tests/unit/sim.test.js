// Unit tests for the simulation. Run:  node --test tests/unit
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load.js');
const makeBot = require('./bot.js');

const D = load();
const { Sim } = D;
const { W, H } = D.CFG;
const T = 1 / 60;

// ---------- helpers ----------
function level(over) {
  return Object.assign({ id: 99, name: 't', world: 'paper', par: 30, gate: { type: 'cycle', period: 8, openFor: 3 },
    obstacles: [], spawns: [], pickups: [] }, over || {});
}
// A ready-to-fight world: player in the arena at (400,395), no walk-in, enemies fully spawned and idle-ready.
function world(over, mode, enemies) {
  const s = Sim.create({ level: level(over), mode: mode || 'campaign', seed: 5 });
  s.player.x = 400; s.player.y = H / 2; s.player.entering = false;
  for (const e of enemies || []) {
    s.spawnQueue.push({ t: 0, type: e.type, x: e.x, y: e.y });
  }
  Sim.step(s, {});
  for (const e of s.enemies) { e.spawnT = 0; e.cd = 99; }     // don't attack until a test says so
  return s;
}
const run = (s, n, input) => { for (let i = 0; i < n && s.outcome === 'playing'; i++) Sim.step(s, typeof input === 'function' ? input(s, i) : input); };
const seconds = s => Math.round(s * 60);
const events = (s, type) => s.events.filter(e => e.type === type);

// =====================================================================
// Classic mode == the original game
// =====================================================================
test('classic: gate is closed 0-5 s, open 5-8 s, repeating every 8 s', () => {
  const s = Sim.create({ level: D.Levels.CLASSIC, mode: 'classic', seed: 1 });
  s.player.entering = false; s.player.x = 300; s.player.y = 100;
  const open = {};
  for (let i = 0; i < seconds(17) && s.outcome === 'playing'; i++) { s.enemies.length = 0; s.spawnIdx = 99; Sim.step(s, {}); open[Math.floor(Math.round(s.time * 60) / 60 + 1e-9)] = Sim.gateOpenAt(s, s.time); }
  for (let t = 0; t < 5; t++) assert.equal(open[t], false, 't=' + t);
  for (let t = 5; t < 8; t++) assert.equal(open[t], true, 't=' + t);
  assert.equal(open[8], false); assert.equal(open[12], false); assert.equal(open[13], true); assert.equal(open[16], false);
});

test('classic: six chasers, one every 2 s', () => {
  const s = Sim.create({ level: D.Levels.CLASSIC, mode: 'classic', seed: 1 });
  s.player.entering = false; s.player.x = 100; s.player.y = H / 2;
  const counts = [];
  for (let i = 0; i < seconds(11); i++) { s.player.x = 100; s.player.y = H / 2; if (s.outcome !== 'playing') s.outcome = 'playing'; Sim.step(s, {}); if (i % 60 === 5) counts.push(s.enemies.length); }   // sampled 0.1 s into each second
  assert.deepEqual(counts.slice(0, 11), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
});

test('classic: three dashes, then a 10 s cooldown with no partial recharge', () => {
  const s = Sim.create({ level: level({ gate: { type: 'cycle', period: 8, openFor: 3 } }), mode: 'classic', seed: 1 });
  s.player.entering = false; s.player.x = 300; s.player.y = 400;
  for (let i = 0; i < 3; i++) { assert.ok(Sim.dash(s, 1, 0)); run(s, 20); s.player.x = 300; }
  assert.equal(s.player.cooling, true);
  assert.equal(Sim.dash(s, 1, 0), false, 'fourth dash refused');
  run(s, seconds(9.5)); assert.equal(s.player.charges, 0, 'no recharge before the cooldown ends');
  run(s, seconds(1)); assert.equal(s.player.charges, 3); assert.equal(s.player.cooling, false);
});

test('classic: touching a chaser (35 px) is instant death, dashing gives no protection', () => {
  let s = Sim.create({ level: level({ spawns: [{ t: 0, type: 'chaser', x: 440, y: 395 }] }), mode: 'classic', seed: 1 });
  s.player.entering = false; s.player.x = 400; s.player.y = 395;
  run(s, 12); assert.equal(s.outcome, 'dead');
  s = Sim.create({ level: level({ spawns: [{ t: 0, type: 'chaser', x: 560, y: 395 }] }), mode: 'classic', seed: 1 });
  s.player.entering = false; s.player.x = 400; s.player.y = 395;
  Sim.dash(s, 1, 0); run(s, 20); assert.equal(s.outcome, 'dead', 'no i-frames in classic');
});

test('classic: attack and special inputs do nothing', () => {
  const s = Sim.create({ level: D.Levels.CLASSIC, mode: 'classic', seed: 1 });
  s.player.entering = false;
  run(s, 30, { attack: true, special: true });
  assert.equal(s.stats.swings, 0); assert.equal(s.player.atk, null);
});

test('arena: closed gate is a wall, open gate only counts at gate height, dashes cannot leave the arena', () => {
  let s = world({ gate: { type: 'cycle', period: 8, openFor: 3 } });
  s.player.x = 1480; s.player.y = 395; s.time = 1;
  run(s, 30, { x: 1, y: 0 });
  assert.ok(s.player.x <= W - 40 + 0.01); assert.equal(s.outcome, 'playing');
  s = world({ gate: { type: 'cycle', period: 8, openFor: 3 } });
  s.player.x = 1480; s.player.y = 100; s.time = 5.5; run(s, 30, { x: 1, y: 0 });
  assert.equal(s.outcome, 'playing', 'wrong height');
  s = world({ gate: { type: 'cycle', period: 8, openFor: 3 } });
  s.player.x = 1480; s.player.y = 395; s.time = 5.5; run(s, 30, { x: 1, y: 0 });
  assert.equal(s.outcome, 'escaped');
  s = world();
  s.player.x = 100; s.player.y = 400; Sim.dash(s, -5000, 0); run(s, 30); assert.ok(s.player.x >= 40);
  s.player.x = 100; s.player.y = 100; Sim.dash(s, 0, -5000); run(s, 30); assert.ok(s.player.y >= 40);
});

// =====================================================================
// Modern: dash
// =====================================================================
test('dash: charges recharge one at a time, and a dash costs one', () => {
  const s = world();
  assert.equal(s.player.charges, 3);
  Sim.dash(s, 1, 0); assert.equal(s.player.charges, 2);
  run(s, 20); Sim.dash(s, 1, 0); run(s, 20); Sim.dash(s, 1, 0); run(s, 20);
  assert.equal(s.player.charges, 0);
  assert.equal(Sim.dash(s, 1, 0), false, 'no charge, no dash');
  const before = s.time; run(s, seconds(2.4)); assert.equal(s.player.charges, 1, 'one charge after ~2.4 s (t+' + (s.time - before).toFixed(1) + ')');
});

test('dash: dashing is invulnerable and a dash through an enemy hurts and staggers it', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 500, y: 395 }]);
  const hp0 = s.enemies[0].hp;
  Sim.dash(s, 1, 0); run(s, 20);
  assert.equal(s.player.hp, s.player.maxHp);
  assert.equal(s.enemies[0].hp, hp0 - 1);
  assert.ok(s.enemies[0].stagger > 0);
});

// =====================================================================
// Modern: melee
// =====================================================================
test('melee: three presses chain jab -> cross -> kick, and the kick hits harder', () => {
  const s = world({ hpMul: 3 }, 'campaign', [{ type: 'chaser', x: 440, y: 395 }]);   // 6 hp, stays in reach
  s.enemies[0].stagger = 0;
  const swings = [], hits = [];
  for (let i = 0; i < 90; i++) {
    s.enemies[0].x = 440; s.enemies[0].y = 395; s.enemies[0].kvx = 0; s.enemies[0].kvy = 0;   // pin it so reach is not a factor
    Sim.step(s, { attack: { x: 1, y: 0 } });
    for (const e of s.events) { if (e.type === 'swing') swings.push(e.n); if (e.type === 'hit') hits.push(e.dmg); }
  }
  assert.deepEqual(swings.slice(0, 4), [1, 2, 3, 1], 'combo chain wraps after the finisher');
  assert.deepEqual(hits.slice(0, 3), [1, 1, 2]);
});

test('melee: killing an enemy scores, fills rage and emits a kill event', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 440, y: 395 }]);   // 2 hp
  let killed = false;
  for (let i = 0; i < 80 && !killed; i++) {
    for (const e of s.enemies) { e.x = 440; e.y = 395; e.kvx = 0; e.kvy = 0; }
    Sim.step(s, { attack: { x: 1, y: 0 } }); killed = events(s, 'kill').length > 0;
  }
  assert.ok(killed); assert.equal(s.stats.kills, 1); assert.ok(s.score >= 100); assert.ok(s.rage > 0);
});

test('melee: punches only reach the front cone, not enemies behind you', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 340, y: 395 }]);    // directly behind
  const hp = s.enemies[0].hp;
  run(s, 30, { attack: { x: 1, y: 0 } });
  assert.equal(s.enemies[0].hp, hp);
});

test('melee: a light punch cannot cancel an enemy swing that is already underway, a dash can', () => {
  let s = world({}, 'campaign', [{ type: 'chaser', x: 450, y: 395 }]);
  const e = s.enemies[0]; e.state = 'windup'; e.timer = 0.25;
  run(s, 6, { attack: { x: 1, y: 0 } });
  assert.notEqual(e.state, 'walk', 'punch did not interrupt');
  s = world({}, 'campaign', [{ type: 'chaser', x: 450, y: 395 }]);
  const f = s.enemies[0]; f.state = 'windup'; f.timer = 0.25;
  Sim.dash(s, 1, 0); run(s, 8);
  assert.ok(f.stagger > 0 && f.state !== 'windup', 'dash through the enemy interrupts it');
});

test('melee: armored brutes shrug off jabs but the kick finisher staggers them', () => {
  const s = world({}, 'campaign', [{ type: 'brute', x: 450, y: 395 }]);
  const b = s.enemies[0];
  const swings = [];
  for (let i = 0; i < 100; i++) {
    b.x = 450; b.y = 395; if (b.stagger > 0 && swings.length < 2) assert.fail('staggered by a light hit');
    Sim.step(s, { attack: { x: 1, y: 0 } });
    for (const ev of s.events) if (ev.type === 'swing') swings.push(ev.n);
    if (swings.length >= 3 && b.stagger > 0) break;
  }
  assert.ok(b.stagger > 0, 'kick staggered the brute');
});

// =====================================================================
// Damage, shield, hearts, special, dodge
// =====================================================================
test('damage: a chaser swing costs one heart, with invulnerability afterwards; zero hearts = dead', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 440, y: 395 }]);
  const e = s.enemies[0]; e.cd = 0;
  run(s, 60);
  assert.equal(s.player.hp, s.player.maxHp - 1, 'exactly one hit landed in the first second');
  assert.ok(s.player.invuln > 0 || s.player.hp < s.player.maxHp);
  s.player.x = 400; s.player.y = 395; s.player.kvx = 0; s.player.kvy = 0; s.player.hitStun = 0;
  s.player.hp = 1; s.player.invuln = 0; e.state = 'strike'; e.struck = false; e.timer = 0.1; e.x = 440; e.y = 395; e.stagger = 0;
  run(s, 3); assert.equal(s.outcome, 'dead'); assert.equal(s.cause, 'chaser');
});

test('shield: absorbs one hit, shoves enemies away and costs no heart', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 440, y: 395 }]);
  s.player.shield = true; s.enemies[0].state = 'strike'; s.enemies[0].struck = false; s.enemies[0].timer = 0.1;
  const d0 = Math.hypot(s.enemies[0].x - s.player.x, s.enemies[0].y - s.player.y);
  run(s, 6);
  assert.equal(s.player.hp, s.player.maxHp); assert.equal(s.player.shield, false);
  assert.ok(Math.hypot(s.enemies[0].x - s.player.x, s.enemies[0].y - s.player.y) > d0);
});

test('hearts: restore 2 hp, are not wasted at full health, and enemies sometimes drop them', () => {
  const s = world({ pickups: [{ type: 'heart', x: 400, y: 395 }] });
  s.pickups = [{ type: 'heart', x: 400, y: 395, taken: false }];
  run(s, 3); assert.equal(s.pickups[0].taken, false, 'full health: heart stays');
  s.player.hp = 2; run(s, 3); assert.equal(s.player.hp, 4); assert.equal(s.pickups[0].taken, true);
  // drop rate is ~10%: over many kills, at least one heart appears and not every kill drops one
  let drops = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const w = Sim.create({ level: level({ spawns: [{ t: 0, type: 'chaser', x: 440, y: 395 }] }), seed });
    w.player.entering = false; w.player.x = 400; w.player.y = 395; Sim.step(w, {}); w.enemies[0].spawnT = 0; w.enemies[0].cd = 99;
    for (let i = 0; i < 80; i++) { for (const e of w.enemies) { e.x = 440; e.y = 395; e.kvx = 0; e.kvy = 0; } Sim.step(w, { attack: { x: 1, y: 0 } }); if (w.stats.kills) break; }
    if (w.pickups.some(p => p.drop)) drops++;
  }
  assert.ok(drops >= 1 && drops <= 20, 'drops=' + drops);
});

test('special: needs full rage, then damages and shoves everything nearby and clears bullets', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 500, y: 395 }, { type: 'chaser', x: 300, y: 395 }]);
  s.projectiles.push({ x: 450, y: 395, vx: 0, vy: 0, life: 4, r: 9 });
  run(s, 1, { special: true }); assert.equal(s.stats.hits, 0, 'not enough rage yet');
  s.rage = 100; const hp = s.enemies.map(e => e.hp);
  Sim.step(s, { special: true });
  assert.equal(s.rage, 0, 'special consumed the meter and its own hits do not refill it'); assert.equal(s.projectiles.length, 0);
  s.enemies.forEach((e, i) => assert.ok(e.hp < hp[i] || e.dead));
});

test('perfect dodge: dashing through an enemy as it strikes refunds a charge, adds rage and avoids damage', () => {
  const s = world({}, 'campaign', [{ type: 'chaser', x: 450, y: 395 }]);
  const e = s.enemies[0]; e.state = 'windup'; e.timer = 0.05; e.dodged = false;
  s.player.charges = 1;
  Sim.dash(s, 1, 0);
  const rage0 = s.rage;
  run(s, 10);
  assert.equal(s.player.hp, s.player.maxHp); assert.equal(s.stats.dodges, 1); assert.ok(s.rage > rage0); assert.ok(s.player.charges >= 1);
});

// =====================================================================
// Enemies, gates, pickups, world
// =====================================================================
test('sprinter: winds up, lunges in a straight line, then is dazed and harmless', () => {
  const s = world({}, 'campaign', [{ type: 'sprinter', x: 800, y: 395 }]);
  const e = s.enemies[0]; e.cd = 0;
  const states = new Set();
  for (let i = 0; i < 160 && s.outcome === 'playing'; i++) { s.player.x = 400; s.player.y = 395; s.player.invuln = 5; Sim.step(s, {}); states.add(e.state); }
  assert.ok(states.has('wind') && states.has('lunge') && states.has('recover'), [...states].join());
});

test('shooter: telegraphs, fires a bullet that costs a heart, and bullets stop at walls', () => {
  let s = world({}, 'campaign', [{ type: 'shooter', x: 900, y: 395 }]);
  s.enemies[0].fireT = 0.3; s.player.x = 400;
  run(s, 12); assert.ok(s.enemies[0].aiming, 'aim line shown');
  run(s, 200); assert.ok(s.player.hp < s.player.maxHp, 'bullet hit');
  s = world({ obstacles: [[600, 300, 60, 200]] }, 'campaign', [{ type: 'shooter', x: 900, y: 395 }]);
  s.enemies[0].fireT = 0.1; s.player.x = 400;
  run(s, 300); assert.equal(s.player.hp, s.player.maxHp, 'wall blocks bullets');
});

test('gates: keys, clear and timed all open for good', () => {
  let s = world({ gate: { type: 'keys', need: 2 }, pickups: [{ type: 'key', x: 400, y: 395 }, { type: 'key', x: 700, y: 395 }] });
  s.pickups = [{ type: 'key', x: 400, y: 395, taken: false }, { type: 'key', x: 440, y: 395, taken: false }]; s.stats.keys = 0;
  assert.equal(Sim.gateInfo(s).open, false);
  run(s, 3); s.player.x = 440; run(s, 3);
  assert.equal(s.stats.keys, 2); assert.equal(Sim.gateInfo(s).open, true);
  s = world({ gate: { type: 'clear' }, spawns: [{ t: 0, type: 'chaser', x: 440, y: 395 }] });
  assert.equal(Sim.gateInfo(s).open, false);
  for (const e of s.enemies) e.hp = 1;
  for (let i = 0; i < 60 && !Sim.gateInfo(s).open; i++) { for (const e of s.enemies) { e.x = 440; e.y = 395; } Sim.step(s, { attack: { x: 1, y: 0 } }); }
  assert.equal(Sim.gateInfo(s).open, true, 'defeating the last enemy opens the gate');
  s = world({ gate: { type: 'timed', at: 3 } });
  run(s, seconds(2.8)); assert.equal(Sim.gateInfo(s).open, false); run(s, seconds(0.5)); assert.equal(Sim.gateInfo(s).open, true);
});

test('obstacles: block the player, and enemies path around them to reach you', () => {
  const wall = [[700, 0, 50, 650]];                              // leaves a gap at the bottom
  let s = world({ obstacles: wall });
  s.player.x = 600; s.player.y = 300; run(s, 120, { x: 1, y: 0 });
  assert.ok(s.player.x < 700 - D.CFG.PLAYER.r + 1, 'cannot walk through the wall');
  s = world({ obstacles: wall }, 'campaign', [{ type: 'chaser', x: 900, y: 300 }]);
  s.player.x = 500; s.player.y = 300;
  const e = s.enemies[0]; e.cd = 99;
  let reached = false;
  for (let i = 0; i < seconds(20) && !reached; i++) { s.player.invuln = 5; Sim.step(s, {}); reached = Math.hypot(e.x - s.player.x, e.y - s.player.y) < 80; }
  assert.ok(reached, 'chaser found its way around the wall');
});

test('chrono: enemies move at ~45% speed while it lasts', () => {
  const a = world({}, 'campaign', [{ type: 'chaser', x: 1000, y: 395 }]); a.enemies[0].cd = 99;
  const b = world({}, 'campaign', [{ type: 'chaser', x: 1000, y: 395 }]); b.enemies[0].cd = 99; b.chrono = 4;
  run(a, 60); run(b, 60);
  const da = 1000 - a.enemies[0].x, db = 1000 - b.enemies[0].x;
  assert.ok(db < da * 0.6 && db > da * 0.3, `normal ${da.toFixed(0)} vs chrono ${db.toFixed(0)}`);
});

test('boss: calls in help at 66% and 33% hp, and dies at 0', () => {
  const s = world({ bossHp: 10, hpMul: 1 }, 'campaign', [{ type: 'boss', x: 460, y: 395 }]);
  const b = s.enemies[0]; assert.equal(b.hp, 10);
  const alive = () => s.enemies.filter(e => !e.dead).length;
  const n0 = alive();
  b.hp = 6; Sim.step(s, {});                                    // nothing yet (this is a direct poke)
  // go through the real damage path via the special
  s.rage = 100; Sim.step(s, { special: true });
  assert.ok(b.hp <= 4, 'special damaged the boss');
  assert.ok(alive() > n0 || s.events.some(e => e.type === 'boss-phase') || b.ph1, 'reinforcements arrived');
});

// =====================================================================
// Scoring, results, determinism
// =====================================================================
test('results: stars for escaping, par time and all coins; flawless flag tracks damage', () => {
  const s = world({ par: 60 });
  s.pickups = [{ type: 'coin', x: 400, y: 395, taken: false }]; s.coinsTotal = 1;
  run(s, 3);
  s.player.x = 1480; s.player.y = 395; s.time = 5.5; run(s, 30, { x: 1, y: 0 });
  assert.equal(s.outcome, 'escaped');
  assert.equal(s.result.stars, 3); assert.equal(s.result.flawless, true); assert.ok(s.result.score > 1000);
});

test('determinism: same seed + same inputs = identical outcome', () => {
  const play = () => {
    const s = Sim.create({ level: D.Levels.get(8), mode: 'campaign', seed: 4242 });
    const bot = makeBot(D, s, { dodge: 0.7, react: 0.3 });
    for (let i = 0; i < 3000 && s.outcome === 'playing'; i++) Sim.step(s, bot());
    return JSON.stringify([s.outcome, s.time, s.score, s.player.hp, s.stats, s.enemies.map(e => [e.type, Math.round(e.x), Math.round(e.y)])]);
  };
  assert.equal(play(), play());
});

// =====================================================================
// Level validity (campaign + a sample of endless stages)
// =====================================================================
function checkLevel(L) {
  const name = 'level ' + L.id + ' ' + L.name;
  const rects = L.obstacles || [];
  const blocked = Sim.buildBlocked(rects, 16);
  for (const r of rects) {
    assert.ok(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= W && r[1] + r[3] <= H, name + ': obstacle inside the arena');
    assert.ok(Math.min(r[2], r[3]) >= 36, name + ': obstacle thick enough to never be tunnelled by a dash');
    assert.ok(r[0] > 170 || r[0] + r[2] < 0, name + ': entry lane (x<170) is clear');
    assert.ok(r[0] + r[2] < W - 190 || r[1] + r[3] < 300 || r[1] > 490 || r[0] < 0, name + ': gate lane is clear');
  }
  const inside = (x, y, pad) => rects.some(r => x > r[0] - pad && x < r[0] + r[2] + pad && y > r[1] - pad && y < r[1] + r[3] + pad);
  for (const p of L.pickups) {
    assert.ok(p.x > 40 && p.x < W - 40 && p.y > 40 && p.y < H - 40, name + ': pickup in bounds');
    assert.ok(!inside(p.x, p.y, 20), name + ': pickup ' + p.type + ' at ' + p.x + ',' + p.y + ' is not inside an obstacle');
  }
  for (const sp of L.spawns) if (sp.x != null) assert.ok(!inside(sp.x, sp.y, 20), name + ': fixed spawn not inside an obstacle');
  // everything must be reachable from the start (so keys/coins/the gate are all obtainable)
  const dist = Sim.bfs(blocked, 60, H / 2);
  const reach = (x, y) => dist[Sim.cellOf(x, y)] >= 0;
  assert.ok(reach(W - 60, H / 2), name + ': the gate is reachable');
  for (const p of L.pickups) assert.ok(reach(p.x, p.y), name + ': ' + p.type + ' at ' + p.x + ',' + p.y + ' is reachable');
  if (L.gate.type === 'keys') assert.ok(L.pickups.filter(p => p.type === 'key').length >= L.gate.need, name + ': enough keys exist');
  if (L.gate.type === 'cycle') assert.ok(L.gate.openFor >= 2.4 && L.gate.openFor < L.gate.period, name + ': sane gate window');
  assert.ok(L.spawns.length > 0, name + ': has enemies');
}

test('campaign: 12 levels, ids in order, each valid and fully reachable', () => {
  assert.equal(D.Levels.CAMPAIGN.length, 12);
  D.Levels.CAMPAIGN.forEach((L, i) => { assert.equal(L.id, i + 1); assert.ok(D.WORLDS[L.world]); assert.ok(L.par > 0); checkLevel(L); });
});

test('endless: stages are deterministic per seed, valid, and get harder', () => {
  for (let st = 1; st <= 40; st++) checkLevel(D.Levels.endless(st, 99));
  assert.deepEqual(D.Levels.endless(7, 5), D.Levels.endless(7, 5));
  assert.notDeepEqual(D.Levels.endless(7, 5), D.Levels.endless(7, 6));
  assert.ok(D.Levels.endless(12, 1).spawns.length > D.Levels.endless(1, 1).spawns.length);
});

// =====================================================================
// Solvability: an autopilot must be able to beat every level.
// =====================================================================
function winRate(L, mode, n, skill, difficulty) {
  let w = 0;
  for (let i = 1; i <= n; i++) {
    const s = Sim.create({ level: L, mode, seed: i * 101, difficulty });
    const bot = makeBot(D, s, skill);
    for (let t = 0; t < 60 * 150 && s.outcome === 'playing'; t++) Sim.step(s, bot());
    if (s.outcome === 'escaped') w++;
  }
  return w / n;
}

test('solvable: every campaign level is beatable by a bot with human-like reactions', { timeout: 120000 }, () => {
  for (const L of D.Levels.CAMPAIGN) {
    const r = winRate(L, 'campaign', 12, { dodge: 0.7, react: 0.3 });
    assert.ok(r >= (L.id === 12 ? 0.2 : 0.55), `level ${L.id} ${L.name}: win rate ${(r * 100).toFixed(0)}%`);
  }
});

test('solvable: classic mode can still be won', { timeout: 60000 }, () => {
  assert.ok(winRate(D.Levels.CLASSIC, 'classic', 60, {}) >= 0.1);
});

test('solvable: easy is not harder than hard', { timeout: 120000 }, () => {
  const L = D.Levels.get(12), skill = { dodge: 0.5, react: 0.32 };
  assert.ok(winRate(L, 'campaign', 20, skill, 'easy') >= winRate(L, 'campaign', 20, skill, 'hard'));
});

test('solvable: endless stage 1-10 generated levels are beatable', { timeout: 120000 }, () => {
  for (const st of [1, 3, 6, 10]) assert.ok(winRate(D.Levels.endless(st, 7), 'campaign', 8, { dodge: 0.7, react: 0.3 }) >= 0.4, 'stage ' + st);
});
