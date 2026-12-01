/* Dashman Escape - level data.
 *
 * Level format
 *   id, name, world (theme key), par (seconds for the time star)
 *   gate:      {type:'cycle', period, openFor}   open for the last `openFor` s of every `period` s
 *              {type:'clear'}                    opens for good once every enemy is defeated
 *              {type:'keys',  need}              opens for good once `need` keys are collected
 *              {type:'timed', at}                opens for good after `at` s
 *   obstacles: [[x, y, w, h], ...]               solid rectangles (keep >= 36 thick)
 *   spawns:    [{t, type, side|x,y}]             type: chaser | sprinter | brute | shooter | boss
 *              side: 'right' (default) | 'top' | 'bottom'; y/x optional
 *   pickups:   [{type, x, y}]                    coin | key | shield | chrono
 *   enemySpeed (optional multiplier), hints (optional tutorial messages)
 *
 * Arena is 1530 x 790. The player enters at the left (x < 160) and the gate is
 * on the right wall at y 335..455, so keep those two areas clear.
 */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};
  const { W, H } = D.CFG;

  const R = (x, y, w, h) => [x, y, w, h];
  const E = (t, type, extra) => Object.assign({ t, type }, extra || {});
  const coin = (x, y) => ({ type: 'coin', x, y });
  const key = (x, y) => ({ type: 'key', x, y });

  const WORLDS = {
    paper:   { name: 'Paper',   bg: '#d8d6cf', grid: '#cbc8bf', wall: '#9b9a95', obstacle: '#6f6f73', obstacleTop: '#8a8a90',
               ink: '#15151a', hud: '#15151a', accent: '#12a150', danger: '#e5484d' },
    night:   { name: 'Night',   bg: '#1d2233', grid: '#262c42', wall: '#3b4364', obstacle: '#4a5380', obstacleTop: '#6470a8',
               ink: '#e8ecff', hud: '#e8ecff', accent: '#43e08f', danger: '#ff6b73' },
    furnace: { name: 'Furnace', bg: '#2a1a17', grid: '#36221d', wall: '#5a3a30', obstacle: '#7a4a38', obstacleTop: '#a2644a',
               ink: '#fff0e6', hud: '#fff0e6', accent: '#ffcf4a', danger: '#ff5a4a' },
  };

  const heart = (x, y) => ({ type: 'heart', x, y });
  const many = (type, times, extra) => times.map(t => E(t, type, extra));

  const CAMPAIGN = [
    { id: 1, name: 'First Steps', world: 'paper', par: 24,
      gate: { type: 'clear' }, enemySpeed: 0.8, obstacles: [],
      spawns: [...many('chaser', [2, 7, 12])],
      pickups: [coin(420, 280), coin(780, 500), coin(1130, 290)],
      hints: [
        { text: 'Move with W A S D or the arrow keys', textTouch: 'Drag on the left side of the screen to move', until: 'move' },
        { text: 'Press J or click to PUNCH. Chain three hits for a finishing kick!', textTouch: 'Tap ATTACK to punch. Chain three hits for a finishing kick!', after: 'move', until: 'attack' },
        { text: 'Defeat every stickman to open the gate, then run for it', textTouch: 'Defeat every stickman to open the gate, then run for it', after: 'attack', t1: 22 },
      ] },
    { id: 2, name: 'Closing Time', world: 'paper', par: 20,
      gate: { type: 'cycle', period: 8, openFor: 3 }, obstacles: [],
      spawns: [...many('chaser', [0, 2, 4, 6, 8, 10])],
      pickups: [coin(460, 200), coin(760, 600), coin(1100, 330), heart(300, 395)],
      hints: [
        { text: 'DASH (Space / right-click) makes you untouchable. Dash through an enemy mid-swing for a PERFECT DODGE', textTouch: 'DASH makes you untouchable. Dash through an enemy mid-swing for a PERFECT DODGE', t0: 3, t1: 14 },
      ] },
    { id: 3, name: 'Pillars', world: 'paper', par: 26,
      gate: { type: 'clear' },
      obstacles: [R(450, 170, 60, 70), R(450, 550, 60, 70), R(800, 360, 70, 70), R(1040, 160, 60, 70), R(1040, 560, 60, 70), R(1250, 250, 50, 60), R(1250, 480, 50, 60)],
      spawns: [...many('chaser', [1, 3, 5, 7, 9, 11, 13, 15])],
      pickups: [coin(480, 395), coin(830, 160), coin(830, 640), heart(780, 270)] },
    { id: 4, name: 'Quick Feet', world: 'paper', par: 20,
      gate: { type: 'cycle', period: 8, openFor: 3.5 },
      obstacles: [R(700, 0, 40, 250), R(700, 540, 40, 250)],
      spawns: [...many('chaser', [0, 4, 8]), ...many('sprinter', [2, 6, 10])],
      pickups: [coin(380, 160), coin(380, 630), coin(1050, 395)],
      hints: [{ text: 'Orange runners flash before they lunge. Dash through them, or punch them while they are dazed!', textTouch: 'Orange runners flash before they lunge. Dash through them!', t0: 2.5, t1: 11 }] },

    { id: 5, name: 'Key Master', world: 'night', par: 22, hpMul: 1.5, enemySpeed: 1.0,
      gate: { type: 'keys', need: 3 },
      obstacles: [R(560, 120, 40, 250), R(560, 520, 40, 270), R(1000, 0, 40, 270), R(1000, 450, 40, 250)],
      spawns: [...many('chaser', [2, 5, 8, 11, 14, 17]), ...many('sprinter', [6, 12])],
      pickups: [key(450, 650), key(800, 150), key(1180, 620), coin(820, 640), coin(300, 150), coin(1250, 150), heart(800, 400)],
      hints: [{ text: 'The gate stays shut until you collect every key', t0: 0.5, t1: 8 }] },
    { id: 6, name: 'The Corridor', world: 'night', par: 30, hpMul: 1.5, enemySpeed: 1.0,
      gate: { type: 'clear' },
      obstacles: [R(220, 190, 850, 40), R(450, 560, 880, 40)],
      spawns: [...many('sprinter', [1, 5, 9, 13]), ...many('chaser', [3, 7, 11, 15, 18])],
      pickups: [coin(560, 120), coin(900, 395), coin(700, 670), heart(1200, 395)] },
    { id: 7, name: 'Heavy Hands', world: 'night', par: 20, hpMul: 1.5, enemySpeed: 1.0,
      gate: { type: 'cycle', period: 8, openFor: 3.5 },
      obstacles: [R(520, 250, 60, 60), R(520, 480, 60, 60), R(980, 250, 60, 60), R(980, 480, 60, 60)],
      spawns: [E(1, 'brute'), E(12, 'brute'), ...many('chaser', [3, 5, 7, 9, 14, 16])],
      pickups: [{ type: 'chrono', x: 760, y: 395 }, coin(760, 140), coin(760, 650), coin(1250, 395), heart(300, 395)],
      hints: [{ text: 'Brutes are armored: only the 3rd-hit kick and your dash stagger them. Watch the slam!', textTouch: 'Brutes are armored: only the 3rd-hit kick staggers them. Watch the slam!', t0: 1.5, t1: 10 }] },
    { id: 8, name: 'Crossfire', world: 'night', par: 34, hpMul: 1.5, enemySpeed: 1.0,
      gate: { type: 'clear' },
      obstacles: [R(700, 300, 50, 60), R(700, 440, 50, 60), R(1120, 120, 50, 60), R(1120, 610, 50, 60)],
      spawns: [E(0, 'shooter', { x: 1250, y: 170 }), E(0.5, 'shooter', { x: 1250, y: 620 }), ...many('chaser', [2, 5, 8, 11, 14]), ...many('sprinter', [6, 12])],
      pickups: [{ type: 'shield', x: 560, y: 395 }, coin(900, 130), coin(900, 660), coin(1000, 395), heart(400, 200)],
      hints: [{ text: 'Turrets show a red aim line before they fire. Dash through a turret and punch it down', textTouch: 'Turrets show a red aim line before they fire', t0: 1, t1: 10 }] },

    { id: 9, name: 'Maze Runner', world: 'furnace', par: 28, hpMul: 2, enemySpeed: 1.08,
      gate: { type: 'keys', need: 3 },
      obstacles: [R(330, 0, 40, 540), R(580, 250, 40, 540), R(830, 0, 40, 540), R(1080, 250, 40, 540), R(1280, 0, 40, 300), R(1280, 490, 40, 300)],
      spawns: [...many('chaser', [3, 6, 9, 12, 15, 18, 21]), ...many('sprinter', [10, 19])],
      pickups: [key(470, 660), key(720, 130), key(960, 650), coin(220, 700), coin(470, 120), coin(1200, 130), coin(1200, 660), { type: 'shield', x: 720, y: 660 }, heart(470, 400)] },
    { id: 10, name: 'Stampede', world: 'furnace', par: 28, hpMul: 2, enemySpeed: 1.08,
      gate: { type: 'clear' },
      obstacles: [R(760, 300, 50, 190)],
      spawns: [...many('sprinter', [0.5, 2, 4, 6, 8, 10, 12]), ...many('chaser', [3, 7, 11, 15]), E(9, 'brute')],
      pickups: [{ type: 'shield', x: 500, y: 395 }, coin(560, 140), coin(560, 650), coin(1100, 395), heart(300, 200), heart(300, 600)] },
    { id: 11, name: 'Gauntlet', world: 'furnace', par: 24, hpMul: 2, enemySpeed: 1.08,
      gate: { type: 'keys', need: 3 },
      obstacles: [R(500, 200, 50, 130), R(500, 460, 50, 130), R(900, 0, 40, 220), R(900, 570, 40, 220), R(1150, 300, 50, 190)],
      spawns: [E(0, 'shooter', { x: 1300, y: 140 }), E(0.5, 'shooter', { x: 1300, y: 650 }), E(2, 'brute'), E(14, 'brute'), E(26, 'brute'), ...many('sprinter', [6, 18]), ...many('chaser', [10, 22])],
      pickups: [key(700, 130), key(700, 660), key(1050, 395), { type: 'chrono', x: 380, y: 395 }, { type: 'shield', x: 800, y: 395 }, coin(300, 130), coin(300, 660), coin(1250, 395), heart(400, 250), heart(400, 540)] },
    { id: 12, name: "Dashman's Last Stand", world: 'furnace', par: 60, hpMul: 2, enemySpeed: 1.1,
      gate: { type: 'clear' }, bossHp: 45,
      obstacles: [R(560, 260, 60, 60), R(560, 470, 60, 60), R(1000, 260, 60, 60), R(1000, 470, 60, 60)],
      spawns: [E(0, 'shooter', { x: 1300, y: 150 }), E(0.5, 'shooter', { x: 1300, y: 640 }),
               ...many('chaser', [1, 3, 5]), E(8, 'boss', { y: 395 }), ...many('sprinter', [14, 22]), ...many('chaser', [16, 18]), E(26, 'brute')],
      pickups: [{ type: 'shield', x: 780, y: 160 }, { type: 'shield', x: 780, y: 640 }, { type: 'chrono', x: 780, y: 395 },
                coin(300, 395), coin(1200, 160), coin(1200, 630), heart(300, 200), heart(300, 600), heart(780, 395)],
      hints: [{ text: 'Defeat everything, including the boss, to open the gate!', t0: 0.5, t1: 6 }] },
  ];

  // The original game, byte for byte in rules: 6 chasers, 2 s apart, no obstacles.
  const CLASSIC = {
    id: 0, name: 'Classic', world: 'paper', par: 0,
    gate: { type: 'cycle', period: 8, openFor: 3 }, obstacles: [], pickups: [],
    spawns: [0, 1, 2, 3, 4, 5].map(i => E(i * 2, 'chaser')),
  };

  // ---------------------------------------------------------------------
  // Endless mode: stage n is generated from a seed, so a run is reproducible.
  // ---------------------------------------------------------------------
  function endless(stage, seed) {
    const rng = D.makeRng((seed >>> 0) * 31 + stage * 7919);
    const worldKeys = ['paper', 'night', 'furnace'];
    const world = worldKeys[Math.floor((stage - 1) / 4) % 3];

    // Pillars outside the entry lane and the gate lane.
    const obstacles = [];
    const want = Math.min(2 + Math.floor(stage / 2), 8);
    for (let tries = 0; obstacles.length < want && tries < 80; tries++) {
      const w = rng.int(50, 80), h = rng.int(60, 150);
      const x = rng.int(280, 1180), y = rng.int(40, H - 40 - h);
      const r = [x, y, w, h];
      const ok = obstacles.every(o => x > o[0] + o[2] + 150 || x + w + 150 < o[0] || y > o[1] + o[3] + 110 || y + h + 110 < o[1]);
      if (ok) obstacles.push(r);
    }

    const n = Math.min(3 + Math.floor(stage * 1.4), 14);
    const spawns = [];
    let t = 0.5;
    for (let i = 0; i < n; i++) {
      const roll = rng();
      let type = 'chaser';
      if (stage >= 2 && roll > 0.72) type = 'sprinter';
      if (stage >= 4 && roll > 0.9) type = 'brute';
      spawns.push(E(t, type));
      t += Math.max(1.1, 2.6 - stage * 0.12);
    }
    if (stage >= 3) spawns.push(E(0, 'shooter', { x: 1300, y: rng.int(120, 300) }));
    if (stage >= 6) spawns.push(E(0.5, 'shooter', { x: 1300, y: rng.int(480, 680) }));

    const pickups = [];
    const free = () => {
      for (let i = 0; i < 40; i++) {
        const x = rng.int(260, 1250), y = rng.int(80, H - 80);
        if (obstacles.every(o => x < o[0] - 56 || x > o[0] + o[2] + 56 || y < o[1] - 56 || y > o[1] + o[3] + 56)) return [x, y];
      }
      return [760, 395];
    };
    for (let i = 0; i < 3; i++) { const [x, y] = free(); pickups.push(coin(x, y)); }
    if (stage % 2 === 0) { const [x, y] = free(); pickups.push({ type: 'shield', x, y }); }
    if (stage % 3 === 0) { const [x, y] = free(); pickups.push({ type: 'chrono', x, y }); }

    const openFor = Math.max(2.4, 4 - stage * 0.1);
    return {
      id: 1000 + stage, name: 'Stage ' + stage, world, par: 0, stage,
      gate: { type: 'cycle', period: 8, openFor }, obstacles, spawns, pickups,
    };
  }

  D.WORLDS = WORLDS;
  D.Levels = { CAMPAIGN, CLASSIC, endless, count: CAMPAIGN.length, get: id => CAMPAIGN.find(l => l.id === id) };
})(typeof window !== 'undefined' ? window : globalThis);
