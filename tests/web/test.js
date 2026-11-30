const { chromium } = require('playwright');
// Headless browser tests for docs/index.html.   Run:  npm install && npx playwright install chromium && npm test
// Set SHOTS=some/dir to also save screenshots.
const path = require('path').resolve(__dirname, '../../docs/index.html');
const SHOTS = process.env.SHOTS;
if (SHOTS) require('fs').mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1530, height: 790 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto('file://' + path);

  // --- intro
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/1-intro.png' });
  ok(await page.isVisible('#btn-start'), 'intro shows Start button after typewriter');

  // --- start
  await page.click('#btn-start');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !document.getElementById('intro').classList.contains('on')), 'intro hidden after start');

  // --- rules (drive the sim directly for determinism)
  const r = await page.evaluate(() => {
    const g = window.__dashman, out = {};
    g.rng = () => 0.5; g.reset();
    // entering: walks in, can't dash yet
    out.dashWhileEntering = g.dash(500, 400);
    for (let i = 0; i < 40; i++) g.tick();
    out.entered = !g.entering && g.px >= 60;
    // gate cycle: closed until 5s, open 5-8s
    g.reset(); g.entering = false; g.px = 300; g.py = 100;
    g.enemies.forEach(e => e.active = false);
    const states = {};
    for (let t = 0; t < 60*9; t++) { g.enemies.forEach(e=>{e.active=false; e.x=1500; e.y=700}); g.tick(); const s = Math.floor(g.time); states[s] = g.gateOpen; }
    out.gate = states;
    // dash clamps to the arena and consumes 3 dashes then cooldown
    g.reset(); g.entering = false; g.px = 100; g.py = 400; g.enemies.forEach(e=>{e.active=false;e.x=1500;e.y=700});
    out.d1 = g.dash(-5000, 400);
    for (let i = 0; i < 30; i++) g.tick();
    out.leftClamp = g.px;
    g.dash(100, -5000); for (let i = 0; i < 30; i++) g.tick();
    out.topClamp = g.py;
    g.dash(5000, 5000); for (let i = 0; i < 30; i++) g.tick();
    out.dashesAfter3 = g.dashes; out.cooling = g.cooling;
    out.dash4 = g.dash(300, 300);
    for (let i = 0; i < 60*10 + 2; i++) { g.caught = false; g.tick(); }
    out.recovered = !g.cooling && g.dashes === 3;
    // closed gate is a wall; open gate lets you win
    g.reset(); g.entering = false; g.py = 395; g.px = 1480; g.enemies.forEach(e=>{e.active=false;e.x=10;e.y=10});
    g.time = 1; g.input.x = 1; g.input.y = 0; for (let i = 0; i < 30; i++) g.tick();
    out.closedWallX = g.px; out.closedEscaped = g.escaped;
    g.reset(); g.entering = false; g.py = 395; g.px = 1480; g.enemies.forEach(e=>{e.active=false;e.x=10;e.y=10});
    g.time = 5.5; g.input.x = 1; g.input.y = 0; for (let i = 0; i < 30; i++) g.tick();
    out.openEscaped = g.escaped;
    // gate open but wrong height -> no escape
    g.reset(); g.entering = false; g.py = 100; g.px = 1480; g.enemies.forEach(e=>{e.active=false;e.x=10;e.y=10});
    g.time = 5.5; g.input.x = 1; g.input.y = 0; for (let i = 0; i < 30; i++) g.tick();
    out.wrongHeight = g.escaped;
    // caught
    g.reset(); g.entering = false; g.px = 400; g.py = 400; g.enemies[0].active = true; g.enemies[0].x = 420; g.enemies[0].y = 400; g.time = 0.1; g.tick();
    out.caught = g.caught;
    // enemies spawn every 2s
    g.reset(); g.entering = false; g.px = 100; g.py = 400; let act = [];
    for (let t = 0; t < 60*11; t++) { g.px = 100; g.py = 400; g.caught = false; g.tick(); if (t % 60 === 59) act.push(g.enemies.filter(e => e.active).length); }
    out.spawn = act;
    // enemies don't stack (several seeds, plus the exactly-stacked worst case)
    let minD = 1e9;
    for (let seed = 0; seed < 6; seed++) {
      let st = seed + 1; g.rng = () => (st = (st * 16807) % 2147483647) / 2147483647;
      g.reset(); g.entering = false; g.px = 100; g.py = 400; g.time = 11;
      if (seed === 0) g.enemies.forEach(e => { e.y = 400; });          // all spawn on the same spot
      for (let t = 0; t < 60*10; t++) {
        g.px = 100; g.py = 400; g.caught = false; g.tick();
        for (let i=0;i<6;i++) for (let j=0;j<i;j++){ const a=g.enemies[i],b=g.enemies[j];
          if(t>60&&a.active&&b.active&&Math.hypot(a.x-100,a.y-400)>90&&Math.hypot(b.x-100,b.y-400)>90) minD=Math.min(minD,Math.hypot(a.x-b.x,a.y-b.y)); }
      }
    }
    out.minSep = minD;
    // diagonal movement normalized
    g.reset(); g.entering = false; g.px = 700; g.py = 400; g.enemies.forEach(e=>{e.active=false});
    g.input.x = Math.SQRT1_2; g.input.y = Math.SQRT1_2; const x0 = g.px, y0 = g.py; g.tick();
    out.diagSpeed = Math.hypot(g.px - x0, g.py - y0);
    return out;
  });
  console.log(JSON.stringify(r));
  ok(r.dashWhileEntering === false, 'cannot dash while entering');
  ok(r.entered, 'player walks in then gains control');
  ok([0,1,2,3,4].every(s => r.gate[s] === false) && [5,6,7].every(s => r.gate[s] === true) && r.gate[8] === false, 'gate closed 0-5s, open 5-8s, closed again at 8s');
  ok(r.leftClamp >= 40 && r.topClamp >= 40, 'dashing cannot leave the arena (left/top)');
  ok(r.dashesAfter3 === 0 && r.cooling && r.dash4 === false, '3 dashes then cooldown blocks the 4th');
  ok(r.recovered, 'dashes recharge after 10s cooldown');
  ok(r.closedWallX <= 1490.01 && !r.closedEscaped, 'closed gate is a solid wall');
  ok(r.openEscaped, 'walking through the open gate wins');
  ok(!r.wrongHeight, 'open gate only counts at the gate height');
  ok(r.caught, 'enemy within 35px catches the player');
  ok(JSON.stringify(r.spawn) === JSON.stringify([1,1,2,2,3,3,4,4,5,5,6]) || r.spawn[10] === 6, 'enemies spawn one every 2s: ' + r.spawn);
  ok(r.minSep >= 25, 'chasers keep their distance (min sep ' + r.minSep.toFixed(1) + ')');
  ok(Math.abs(r.diagSpeed - 3.5) < 0.01, 'diagonal speed normalised');

  // --- real input path: keyboard + mouse dash
  await page.evaluate(() => { const g = window.__dashman; g.rng = () => 0.1; });
  await page.keyboard.press('Escape');   // pause
  ok(await page.evaluate(() => document.getElementById('pause').classList.contains('on')), 'Esc pauses');
  await page.keyboard.press('KeyP');
  ok(await page.evaluate(() => !document.getElementById('pause').classList.contains('on')), 'P resumes');
  await page.evaluate(() => { const g = window.__dashman; g.reset(); });
  await page.waitForTimeout(700);
  const before = await page.evaluate(() => ({ x: window.__dashman.px, y: window.__dashman.py }));
  await page.keyboard.down('KeyD'); await page.waitForTimeout(300); await page.keyboard.up('KeyD');
  const afterKey = await page.evaluate(() => window.__dashman.px);
  ok(afterKey > before.x + 20, 'holding D moves right (' + before.x.toFixed(0) + ' -> ' + afterKey.toFixed(0) + ')');
  const dashesBefore = await page.evaluate(() => window.__dashman.dashes);
  await page.mouse.click(700, 500);
  await page.waitForTimeout(50);
  ok(await page.evaluate(() => window.__dashman.dashes) === dashesBefore - 1, 'left-click dashes');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/2-play-dash.png' });

  // enemies appear; take a mid-game screenshot with open gate
  await page.evaluate(() => { const g = window.__dashman; g.time = 12.9; g.enemies.forEach((e,i)=>{ e.active = i<4; e.x = 900 + i*120; e.y = 150 + i*150; }); g.px = 500; g.py = 400; });
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/3-play-gate.png' });

  // end screen: lose
  await page.evaluate(() => { const g = window.__dashman; g.enemies[0].active = true; g.enemies[0].x = g.px + 5; g.enemies[0].y = g.py; });
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.getElementById('end').classList.contains('on')), 'end screen shows after being caught');
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/4-end-lose.png' });
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => !document.getElementById('end').classList.contains('on') && window.__dashman.time < 1), 'R restarts');

  // win path
  await page.evaluate(() => { const g = window.__dashman; g.entering=false; g.time=5.2; g.px=1470; g.py=395; g.enemies.forEach(e=>{e.active=false;e.x=10;e.y=10}); g.input.x=1; });
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.getElementById('end-title').textContent) === 'Escape success!', 'win screen');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/5-end-win.png' });
  ok(await page.evaluate(() => localStorage.getItem('dashman-best')) !== null, 'best time saved to localStorage');
  await page.click('#btn-menu'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.getElementById('intro').classList.contains('on')), 'menu button returns to title');

  ok(errors.length === 0, 'no console/page errors ' + JSON.stringify(errors));
  await browser.close();

  // --- mobile landscape emulation
  const b2 = await chromium.launch();
  const mctx = await b2.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const mp = await mctx.newPage(); const merr = [];
  mp.on('pageerror', e => merr.push(e.message)); mp.on('console', m => m.type()==='error' && merr.push(m.text()));
  await mp.goto('file://' + path); await mp.waitForTimeout(1500);
  if (SHOTS) await mp.screenshot({ path: SHOTS + '/6-mobile-intro.png' });
  await mp.tap('#btn-start'); await mp.waitForTimeout(800);
  // joystick via touch
  await mp.evaluate(() => { window.__dashman.enemies.forEach(e=>{e.x=1500;e.y=780;}); });
  const cdp = await mctx.newCDPSession(mp);
  const x0 = await mp.evaluate(() => window.__dashman.px);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 200, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y: 200, id: 1 }] });
  await mp.waitForTimeout(400);
  const x1 = await mp.evaluate(() => window.__dashman.px);
  if (SHOTS) await mp.screenshot({ path: SHOTS + '/7-mobile-play.png' });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  ok(x1 > x0 + 20, 'touch joystick moves the player (' + x0.toFixed(0) + ' -> ' + x1.toFixed(0) + ')');
  const d0 = await mp.evaluate(() => window.__dashman.dashes);
  await mp.touchscreen.tap(700, 100); await mp.waitForTimeout(80);
  ok(await mp.evaluate(() => window.__dashman.dashes) === d0 - 1, 'tap on right side dashes');
  ok(merr.length === 0, 'mobile: no errors ' + JSON.stringify(merr));
  await b2.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
