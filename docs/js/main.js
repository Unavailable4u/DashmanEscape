/* Dashman Escape - game shell: state machine, fixed-timestep loop, saving, PWA. */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};
  const C = D.CFG, W = C.W, H = C.H, TICK = C.TICK;
  const Sim = D.Sim, Fx = D.Fx, Save = D.Save, Audio = D.Audio, Input = D.Input, UI = D.UI;

  const stage = document.getElementById('stage');
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // The one global the tests (and curious people in the console) can poke at.
  const G = D.Game = {
    state: 'menu',            // menu | playing | paused | result
    s: null,                  // live simulation state
    run: null,                // {mode, levelId, stage, seed, carryScore, carryHp}
    acc: 0, last: 0, hitStop: 0, endT: 0, now: 0, frames: 0, bgWorld: 'night',
  };

  // ---------------------------------------------------------------- layout
  function fit() {
    const vw = root.innerWidth, vh = root.innerHeight;
    let w = vw, h = vw * H / W;
    if (h > vh) { h = vh; w = vh * W / H; }
    stage.style.width = Math.floor(w) + 'px'; stage.style.height = Math.floor(h) + 'px';
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    document.documentElement.style.setProperty('--u', (w / W) + 'px');
  }
  root.addEventListener('resize', fit);
  root.addEventListener('orientationchange', () => setTimeout(fit, 120));

  function wantsTouch() { return Input.touchUsed || (root.matchMedia && root.matchMedia('(pointer: coarse)').matches); }
  function syncTouchUI() {
    const touch = wantsTouch(), playing = G.state === 'playing';
    const t = document.getElementById('touch');
    t.hidden = !(touch && playing);
    document.getElementById('btn-attack').style.display = G.run && G.run.mode === 'classic' ? 'none' : '';
    document.getElementById('btn-special').style.display = G.run && G.run.mode === 'classic' ? 'none' : '';
    document.body.classList.toggle('touch-left-swap', Save.data.settings.touchSide === 'right');
    UI.setPauseButton(playing);
    Input.side = Save.data.settings.touchSide;
  }

  // ---------------------------------------------------------------- settings
  function applySettings() {
    const st = Save.data.settings;
    Fx.settings.shake = st.shake; Fx.settings.particles = st.particles;
    Audio.setVolumes({ master: st.master, sfx: st.sfx, music: st.music });
    syncTouchUI();
  }

  // ---------------------------------------------------------------- runs
  function levelFor(run) {
    if (run.mode === 'classic') return D.Levels.CLASSIC;
    if (run.mode === 'endless') return D.Levels.endless(run.stage, run.seed);
    return D.Levels.get(run.levelId);
  }

  function begin(run) {
    G.run = run;
    const level = levelFor(run);
    G.s = Sim.create({
      level, mode: run.mode, difficulty: Save.data.settings.difficulty,
      seed: run.mode === 'campaign' ? run.levelId * 101 + 7 : run.seed + (run.stage || 0) * 977,
      carryScore: run.carryScore || 0, carryHp: run.carryHp,
    });
    G.bgWorld = level.world;
    G.acc = 0; G.hitStop = 0; G.endT = 0; G.state = 'playing';
    Fx.reset();
    Fx.say(run.mode === 'campaign' ? 'LEVEL ' + level.id + ': ' + level.name.toUpperCase() : run.mode === 'endless' ? 'STAGE ' + run.stage : 'CLASSIC', 1.6);
    Input.clear(); Input.setMode(run.mode === 'classic'); Input.setEnabled(true);
    Save.data.stats.plays++;
    UI.hideAll(); syncTouchUI();
    Audio.unlock(); Audio.startMusic();
  }

  const newSeed = () => (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  const startCampaign = id => begin({ mode: 'campaign', levelId: id });
  const startEndless = () => begin({ mode: 'endless', stage: 1, seed: newSeed(), carryScore: 0 });
  const startClassic = () => begin({ mode: 'classic', seed: newSeed() });

  function toMenu(screen) {
    G.state = 'menu'; G.s = null; Input.setEnabled(false);
    Audio.setIntensity(0); Save.save();
    UI.show(screen || 'title'); syncTouchUI();
  }

  function pause() {
    if (G.state === 'playing') { G.state = 'paused'; Input.clear(); UI.show('pause'); syncTouchUI(); }
    else if (G.state === 'paused') resume();
  }
  function resume() { if (G.state !== 'paused') return; G.state = 'playing'; G.last = performance.now(); Input.clear(); UI.hideAll(); syncTouchUI(); }

  function restart() {
    const r = G.run; if (!r) return;
    if (r.mode === 'endless') begin({ mode: 'endless', stage: 1, seed: newSeed(), carryScore: 0 });
    else begin(Object.assign({}, r, { carryScore: 0, carryHp: undefined }));
  }

  function next() {
    const r = G.run, s = G.s; if (!r || !s) return;
    if (r.mode === 'campaign' && r.levelId < D.Levels.count) startCampaign(r.levelId + 1);
    else if (r.mode === 'endless') begin({ mode: 'endless', stage: r.stage + 1, seed: r.seed, carryScore: s.score, carryHp: Math.min(s.player.maxHp, s.player.hp + 1) });
  }

  // Called once, when the run's outcome flips.
  function finishRun() {
    const s = G.s, r = G.run, st = Save.data.stats, win = s.outcome === 'escaped';
    st.seconds += s.time; st.kills += s.stats.kills; st.dodges += s.stats.dodges; st.dashes += s.stats.dashes; st.coins += s.stats.coins;
    if (win) st.escapes++; else st.deaths++;
    const info = { outcome: s.outcome, mode: r.mode, result: s.result, time: s.time, score: s.score, kills: s.stats.kills, cause: s.cause, par: s.level.par, stage: r.stage, next: false, note: '' };
    if (r.mode === 'campaign') {
      if (win) {
        const better = Save.recordLevel(r.levelId, s.result.stars, s.result.time, s.result.score);
        info.next = r.levelId < D.Levels.count;
        info.note = r.levelId === D.Levels.count ? 'You broke out of the Warden\'s prison. Try for three stars on every level!'
          : (better ? 'Level ' + (r.levelId + 1) + ' unlocked' : '');
        if (s.result.flawless) info.note = 'Flawless! ' + info.note;
      } else info.note = 'Tip: dash through attacks and punch in combos.';
    } else if (r.mode === 'endless') {
      const e = Save.data.endless;
      if (win) { info.next = true; info.nextLabel = 'Next stage'; e.bestStage = Math.max(e.bestStage, r.stage); e.bestScore = Math.max(e.bestScore, s.score); info.note = 'You keep ' + Math.min(s.player.maxHp, s.player.hp + 1) + ' hearts and your score.'; }
      else { if (s.score > e.bestScore) { e.bestScore = s.score; info.note = 'New best score!'; } }
    } else {
      const c = Save.data.classic;
      if (win) { info.best = c.best == null ? s.time : Math.min(c.best, s.time); if (c.best == null || s.time < c.best) { c.best = s.time; info.note = 'New best time!'; } }
    }
    Save.save();
    G.state = 'result'; Input.setEnabled(false); Input.clear();
    UI.setPauseButton(false); syncTouchUI();
    UI.showResult(info);
  }

  // ---------------------------------------------------------------- hints
  function currentHint(s) {
    const hints = s.level.hints; if (!hints || !Save.data.settings.hints) return '';
    const done = k => k === 'move' ? s.stats.moved > 40 : k === 'attack' ? s.stats.swings > 0 : k === 'dash' ? s.stats.dashes > 0 : true;
    for (const h of hints) {
      if (h.after && !done(h.after)) continue;
      if (h.until && done(h.until)) continue;
      if (s.time < (h.t0 || 0) || s.time > (h.t1 == null ? 9999 : h.t1)) continue;
      return wantsTouch() && h.textTouch ? h.textTouch : h.text;
    }
    return '';
  }

  // ---------------------------------------------------------------- loop
  function updatePlaying(dt) {
    const s = G.s;
    if (s.outcome === 'playing') {
      let scale = s.slowmo > 0 ? 0.35 : 1;
      if (G.hitStop > 0) { G.hitStop -= dt; scale = 0; }
      G.acc += Math.min(dt, 0.1) * scale;
      let guard = 0;
      while (G.acc >= TICK && guard++ < 8 && s.outcome === 'playing') {
        G.acc -= TICK;
        Sim.step(s, Input.poll(s));
        const ev = s.events;
        if (ev.length) {
          const r = Fx.handle(ev, { palette: { dust: (D.WORLDS[s.level.world] || D.WORLDS.paper).grid, danger: (D.WORLDS[s.level.world] || D.WORLDS.paper).danger }, W, H });
          Audio.playAll(ev);
          if (r.stop > 0 && Save.data.settings.particles !== false) { G.hitStop = Math.max(G.hitStop, r.stop / 1000); break; }
        }
        const p = s.player;
        if (p.dashing) { Fx.trail.unshift({ x: p.x, y: p.y, face: p.face }); if (Fx.trail.length > 5) Fx.trail.pop(); }
        else if (Fx.trail.length) Fx.trail.pop();
      }
      const alive = s.enemies.length;
      Audio.setIntensity(Math.min(1, 0.25 + alive / 7) * (s.enemies.some(e => e.type === 'boss') ? 1.3 : 1));
    } else {
      G.endT += dt;                                  // let the death / escape effects play out
      if (G.endT > (s.outcome === 'dead' ? 0.9 : 0.55)) finishRun();
    }
    Fx.update(dt * (G.hitStop > 0 ? 0.15 : 1));
    if (s.outcome === 'playing' && Input.takePause()) pause();
  }

  function frame(now) {
    root.requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (G.last || now)) / 1000); G.last = now; G.now = now / 1000; G.frames++;
    if (Input.takeMute()) { Audio.setMuted(!Audio.muted); Fx.say(Audio.muted ? 'MUTED' : 'SOUND ON', 0.8); }
    Input.pollPad();
    const R = D.Render;
    if (G.state === 'playing') updatePlaying(dt);
    else if (G.state === 'paused') { if (Input.takePause()) resume(); }
    else if (G.state === 'result') Fx.update(dt);
    else {                                           // menus: Esc goes back
      if (Input.takePause() && UI.cur && UI.cur !== 'title') { Audio.ui('back'); UI.show('title'); }
    }
    if (G.s && G.state !== 'menu') {
      const s = G.s, level = s.level;
      const title = G.run.mode === 'campaign' ? 'Lv ' + level.id + '  ' + level.name : G.run.mode === 'endless' ? 'Endless  stage ' + G.run.stage : 'Classic';
      R.drawFrame(ctx, canvas, s, {
        now: G.now, title, best: G.run.mode === 'classic' ? Save.data.classic.best : null,
        hint: G.state === 'playing' ? currentHint(s) : '', joystick: G.state === 'playing' ? Input.joystick() : null,
      });
    } else R.drawBackdrop(ctx, canvas, G.bgWorld, G.now);
  }

  // ---------------------------------------------------------------- boot
  function boot() {
    Save.load(); fit();
    if (Save.data.stats.plays === 0 && root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) { Save.data.settings.shake = false; Save.data.settings.particles = false; }
    Input.init(stage, canvas);
    Input.onFirstGesture = () => { Audio.unlock(); if (Audio.ctx) { applySettings(); Audio.startMusic(); Audio.setIntensity(G.state === 'menu' ? 0 : Audio.music.intensity); } };
    UI.init({
      campaign: startCampaign, endless: startEndless, classic: startClassic,
      resume, restart, next, quit: () => toMenu('title'), pause,
      settings: applySettings, screen: () => syncTouchUI(),
    });
    applySettings();
    root.addEventListener('blur', () => { if (G.state === 'playing') pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') pause(); });
    root.addEventListener('beforeunload', () => Save.save());
    root.requestAnimationFrame(frame);

    // Offline play: only meaningful over http(s); file:// just skips it.
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* optional */ });
    }
  }
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
