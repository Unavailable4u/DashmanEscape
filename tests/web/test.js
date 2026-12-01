// Headless-browser tests for the web game (docs/).
//   cd tests/web && npm install && npx playwright install chromium && npm test
// Set SHOTS=some/dir to also save screenshots. The simulation itself is covered by tests/unit.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), nodePath = require('path');

const DOCS = nodePath.resolve(__dirname, '../../docs');
const FILE_URL = 'file://' + nodePath.join(DOCS, 'index.html');
const BOT = fs.readFileSync(nodePath.resolve(__dirname, '../unit/bot.js'), 'utf8');
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const shot = (page, name) => SHOTS ? page.screenshot({ path: SHOTS + '/' + name + '.png' }) : null;

// tiny static server so the service worker / manifest can be tested over http
function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      const f = nodePath.join(DOCS, req.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(DOCS) || !fs.existsSync(f)) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'content-type': types[nodePath.extname(f)] || 'application/octet-stream' }); rsp.end(fs.readFileSync(f));
    }).listen(0, () => res(srv));
  });
}

const G = fn => `(() => { const g = Dashman.Game, s = g.s; ${fn} })()`;
const state = page => page.evaluate(G('return { st: g.state, out: s && s.outcome, t: s && s.time, x: s && s.player.x, y: s && s.player.y, swings: s && s.stats.swings, dashes: s && s.stats.dashes, hp: s && s.player.hp, mode: g.run && g.run.mode };'));
// Replace keyboard polling with the test bot so a whole level can be played through the real loop.
const useBot = (page, skill) => page.evaluate(({ src, skill }) => {
  const module = {}; new Function('module', src)(module);
  const I = Dashman.Input; I.__poll = I.__poll || I.poll;
  const bot = module.exports(Dashman, Dashman.Game.s, skill);
  I.poll = () => bot();
}, { src: BOT, skill });
const noBot = page => page.evaluate(() => { const I = Dashman.Input; if (I.__poll) I.poll = I.__poll; });
const waitFor = async (page, fn, ms) => { try { await page.waitForFunction(fn, null, { timeout: ms || 5000 }); return true; } catch (e) { return false; } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1530, height: 790 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(FILE_URL);
  await page.waitForTimeout(500);

  // ---------------------------------------------------------------- menus
  ok(await page.isVisible('#s-title'), 'title screen visible');
  ok(await page.evaluate(() => document.title === 'Dashman Escape' && !!Dashman.Sim && !!Dashman.Render), 'scripts loaded');
  await shot(page, '1-title');
  await page.click('[data-go=levels]');
  const lv = await page.evaluate(() => Array.from(document.querySelectorAll('.lvl')).map(b => b.disabled));
  ok(lv.length === 12 && lv[0] === false && lv.slice(1).every(Boolean), 'level select: 12 levels, only the first is unlocked');
  await shot(page, '2-levels');
  await page.click('[data-go=title]'); await page.click('[data-go=howto]');
  ok(await page.isVisible('#s-howto'), 'how-to screen opens'); await shot(page, '3-howto');
  await page.keyboard.press('Escape');
  ok(await page.isVisible('#s-title'), 'Escape goes back to the title');

  // ---------------------------------------------------------------- controls
  await page.click('[data-go=levels]'); await page.click('.lvl >> nth=0');
  ok(await waitFor(page, () => Dashman.Game.state === 'playing'), 'campaign level 1 starts');
  await page.waitForTimeout(1300);                               // walk-in
  let a = await state(page);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(500); await page.keyboard.up('KeyD');
  let b = await state(page);
  ok(b.x > a.x + 40, 'D key moves Dashman right (' + Math.round(a.x) + ' -> ' + Math.round(b.x) + ')');
  await page.keyboard.press('KeyJ'); await page.waitForTimeout(150);
  ok((await state(page)).swings === 1, 'J throws a punch');
  await page.waitForTimeout(500);
  await page.mouse.move(900, 300); await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' }); await page.waitForTimeout(150);
  ok((await state(page)).swings === 2, 'left click throws a punch');
  await page.waitForTimeout(500);
  await page.keyboard.press('Space'); await page.waitForTimeout(100);
  ok((await state(page)).dashes === 1, 'Space dashes');
  await page.waitForTimeout(400);
  await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(100);
  ok((await state(page)).dashes === 2, 'right click dashes');
  await shot(page, '4-playing');

  // pause freezes the simulation
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok((await state(page)).st === 'paused' && await page.isVisible('#s-pause'), 'Escape pauses');
  const t1 = (await state(page)).t; await page.waitForTimeout(500);
  ok((await state(page)).t === t1, 'time is frozen while paused');
  await shot(page, '5-paused');
  await page.click('[data-act=resume]'); await page.waitForTimeout(300);
  ok((await state(page)).st === 'playing' && (await state(page)).t > t1, 'resume continues the game');
  await page.keyboard.press('KeyP'); await page.waitForTimeout(150); await page.keyboard.press('KeyP'); await page.waitForTimeout(150);
  ok((await state(page)).st === 'playing', 'P toggles pause');

  // ---------------------------------------------------------------- finishing a level (bot plays the real loop)
  await page.evaluate(() => Dashman.UI.handlers.quit());
  ok(await page.isVisible('#s-title'), 'quit returns to the title');
  await page.evaluate(() => Dashman.UI.handlers.campaign(1));
  await useBot(page, { dodge: 1, react: 0.12 });
  ok(await waitFor(page, () => Dashman.Game.state === 'result', 70000), 'bot finishes level 1');
  const res = await page.evaluate(() => ({ out: Dashman.Game.s.outcome, stars: Dashman.Game.s.result && Dashman.Game.s.result.stars, title: document.getElementById('res-title').textContent, save: JSON.parse(localStorage.getItem('dashman-save-v2')) }));
  ok(res.out === 'escaped' && /escaped/i.test(res.title), 'level 1 escaped: "' + res.title + '"');
  ok(res.save.campaign.levels[1] && res.save.campaign.levels[1].stars >= 1, 'progress saved (' + res.stars + ' stars)');
  ok(await page.isVisible('#res-next'), 'result offers "next level"'); await shot(page, '6-result');
  await page.click('#res-next');
  ok(await waitFor(page, () => Dashman.Game.state === 'playing' && Dashman.Game.run.levelId === 2), 'next level starts (level 2)');
  await page.evaluate(() => Dashman.UI.handlers.quit()); await noBot(page);
  await page.click('[data-go=levels]');
  ok(await page.evaluate(() => !document.querySelectorAll('.lvl')[1].disabled), 'level 2 is now unlocked');

  // ---------------------------------------------------------------- fighting really hurts people
  await page.evaluate(() => Dashman.UI.handlers.campaign(3));
  const fight = await page.evaluate(() => new Promise(done => {
    const g = Dashman.Game; const s = g.s, S = Dashman.Sim;
    // freeze the live loop's input, then drive the sim directly
    g.state = 'menu-test';
    s.player.entering = false; s.player.x = 600; s.player.y = 400; s.spawnQueue = []; s.spawnIdx = 0;
    S.step(s, {});
    s.spawnQueue = [{ t: 0, type: 'chaser', x: 700, y: 400 }]; s.spawnIdx = 0;
    let kills = 0;
    for (let i = 0; i < 400 && !kills; i++) {
      const e = s.enemies[0], near = e && e.spawnT <= 0 && Math.hypot(e.x - s.player.x, e.y - s.player.y) < 90;
      S.step(s, { attack: near ? { x: e.x - s.player.x, y: e.y - s.player.y } : undefined });
      for (const ev of s.events) if (ev.type === 'kill') kills++;
    }
    done({ kills, swings: s.stats.swings, combo: s.comboMax });
  }));
  ok(fight.kills === 1 && fight.swings >= 2, 'punching defeats an enemy (' + fight.swings + ' swings)');
  await page.evaluate(() => Dashman.UI.handlers.quit());

  // ---------------------------------------------------------------- classic keeps the original rules
  await page.evaluate(() => Dashman.UI.handlers.classic());
  await page.waitForTimeout(1300);
  const cl = await page.evaluate(G('return { classic: s.classic, hp: s.player.hp, maxHp: s.player.maxHp };'));
  ok(cl.classic && cl.hp === 1, 'classic mode: one-hit rules');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('btn-attack')).display === 'none' || document.getElementById('touch').hidden), 'classic mode has no attack button');
  await page.mouse.click(1000, 300); await page.waitForTimeout(150);
  ok((await state(page)).dashes === 1, 'classic: left click dashes (original control)');
  await waitFor(page, () => Dashman.Game.s.enemies.length > 0, 8000);
  await page.evaluate(() => { const s = Dashman.Game.s, e = s.enemies[0]; s.player.dashing = false; s.player.x = e.x; s.player.y = e.y; });
  ok(await waitFor(page, () => Dashman.Game.state === 'result', 20000), 'classic: an enemy touch ends the run');
  const cr = await page.evaluate(() => ({ title: document.getElementById('res-title').textContent }));
  ok(/defeated/i.test(cr.title), 'classic: defeat screen shown ("' + cr.title + '")'); await shot(page, '7-classic-dead');
  await page.evaluate(() => Dashman.UI.handlers.quit());

  // ---------------------------------------------------------------- endless
  await page.evaluate(() => Dashman.UI.handlers.endless());
  ok(await waitFor(page, () => Dashman.Game.state === 'playing' && Dashman.Game.run.mode === 'endless'), 'endless starts');
  await useBot(page, { dodge: 1, react: 0.1 });
  ok(await waitFor(page, () => Dashman.Game.state === 'result', 70000), 'endless stage 1 ends');
  const en = await page.evaluate(() => ({ out: Dashman.Game.s.outcome, next: getComputedStyle(document.getElementById('res-next')).display !== 'none' }));
  if (en.out === 'escaped') {
    ok(en.next, 'endless offers the next stage');
    await page.click('#res-next');
    ok(await waitFor(page, () => Dashman.Game.state === 'playing' && Dashman.Game.run.stage === 2), 'endless stage 2 starts and keeps your score');
  } else ok(true, 'endless run ended in defeat (allowed)');
  await page.evaluate(() => Dashman.UI.handlers.quit()); await noBot(page);

  // ---------------------------------------------------------------- settings persist
  await page.click('[data-go=settings]');
  await page.selectOption('#set-difficulty', 'hard'); await page.uncheck('#set-shake'); await page.fill('#set-music', '0.2');
  await page.reload(); await page.waitForTimeout(400);
  await page.click('[data-go=settings]');
  const st = await page.evaluate(() => ({ d: document.getElementById('set-difficulty').value, sh: document.getElementById('set-shake').checked, m: document.getElementById('set-music').value, shakeFx: Dashman.Fx.settings.shake }));
  ok(st.d === 'hard' && st.sh === false && st.m === '0.2' && st.shakeFx === false, 'settings persist across a reload');
  await shot(page, '8-settings');
  await page.evaluate(() => Dashman.UI.handlers.campaign(1));
  ok(await page.evaluate(() => Dashman.Game.s.player.maxHp === 4), 'hard difficulty gives 4 hearts');
  await page.evaluate(() => Dashman.UI.handlers.quit());
  await page.click('[data-go=stats]'); ok(await page.isVisible('#s-stats') && (await page.textContent('#stats-list')).includes('Escapes'), 'stats screen');

  // ---------------------------------------------------------------- corrupt save data must not break the game
  await page.evaluate(() => localStorage.setItem('dashman-save-v2', '{not json'));
  await page.reload(); await page.waitForTimeout(400);
  ok(await page.isVisible('#s-title') && await page.evaluate(() => Dashman.Save.data.v === 2), 'corrupt save falls back to defaults');

  // ---------------------------------------------------------------- touch
  const tctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const tp = await tctx.newPage();
  tp.on('pageerror', e => errors.push('touch pageerror: ' + e.message));
  await tp.goto(FILE_URL); await tp.waitForTimeout(400);
  await tp.tap('[data-go=levels]'); await tp.tap('.lvl >> nth=0'); await tp.waitForTimeout(1400);
  ok(await tp.isVisible('#btn-attack') && await tp.isVisible('#btn-dash') && await tp.isVisible('#btn-special'), 'touch: on-screen buttons shown');
  const box = await tp.locator('#stage').boundingBox();
  ok(box.width <= 844 && box.height <= 390 && Math.abs(box.width / box.height - 1530 / 790) < 0.02, 'touch: stage letterboxed to the phone screen');
  await tp.tap('#btn-attack'); await tp.waitForTimeout(150);
  ok((await state(tp)).swings === 1, 'touch: ATTACK button punches');
  await tp.waitForTimeout(500);
  await tp.tap('#btn-dash'); await tp.waitForTimeout(100);
  ok((await state(tp)).dashes === 1, 'touch: DASH button dashes');
  await shot(tp, '9-touch');
  await tctx.close();

  // ---------------------------------------------------------------- PWA over http
  const srv = await serve(); const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const pctx = await browser.newContext(); const pp = await pctx.newPage();
  pp.on('pageerror', e => errors.push('pwa pageerror: ' + e.message));
  await pp.goto(url); await pp.waitForTimeout(400);
  const sw = await pp.evaluate(async () => { try { const r = await navigator.serviceWorker.ready; return !!r.active; } catch (e) { return false; } });
  ok(sw, 'service worker registers and activates');
  const mf = await pp.evaluate(async () => { const r = await fetch('manifest.webmanifest'); const j = await r.json(); const icons = await Promise.all(j.icons.map(i => fetch(i.src).then(x => x.ok))); return { name: j.name, icons }; });
  ok(mf.name === 'Dashman Escape' && mf.icons.every(Boolean), 'manifest valid, all icons reachable');
  await pctx.close(); srv.close();

  ok(errors.length === 0, 'no console / page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall web tests passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
