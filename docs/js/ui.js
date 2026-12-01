/* Dashman Escape - menus and overlays (plain DOM on top of the canvas). */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};
  const $ = id => document.getElementById(id);

  const fmtTime = t => (t == null ? '--' : t.toFixed(1) + 's');
  const fmtNum = n => Math.round(n).toLocaleString('en-US');
  const starsHtml = (n, total) => { let h = ''; for (let i = 0; i < total; i++) h += i < n ? '&#9733;' : '<span class="off">&#9733;</span>'; return h; };

  const UI = D.UI = {
    cur: 'title', handlers: {},

    init(handlers) {
      this.handlers = handlers;
      document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { D.Audio.ui('back'); this.show(b.dataset.go); }));
      document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => { D.Audio.ui('click'); handlers[b.dataset.act] && handlers[b.dataset.act](); }));
      $('btn-pause').addEventListener('click', () => handlers.pause && handlers.pause());
      this.bindSettings();
      this.show('title');
    },

    show(name) {
      this.cur = name;
      document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + name));
      if (name === 'levels') this.buildLevels();
      if (name === 'title') this.refreshTitle();
      if (name === 'settings') this.loadSettings();
      if (name === 'stats') this.buildStats();
      const first = document.querySelector('#s-' + name + ' button.primary, #s-' + name + ' button');
      if (first && name !== 'levels' && !('ontouchstart' in root)) first.focus({ preventScroll: true });
      if (this.handlers.screen) this.handlers.screen(name);
    },
    hideAll() { this.cur = null; document.querySelectorAll('.screen').forEach(s => s.classList.remove('on')); },

    refreshTitle() {
      const S = D.Save, d = S.data;
      const bits = [S.totalStars() + ' / ' + D.Levels.count * 3 + ' stars'];
      if (d.endless.bestStage) bits.push('Endless best: stage ' + d.endless.bestStage);
      if (d.classic.best) bits.push('Classic best: ' + d.classic.best.toFixed(1) + 's');
      $('title-foot').textContent = bits.join('   •   ');
    },

    buildLevels() {
      const S = D.Save, grid = $('level-grid');
      grid.innerHTML = '';
      D.Levels.CAMPAIGN.forEach(L => {
        const info = S.levelInfo(L.id), open = S.isUnlocked(L.id);
        const b = document.createElement('button');
        b.className = 'lvl' + (open ? '' : ' locked') + (L.id === D.Levels.count ? ' boss' : '');
        b.disabled = !open;
        b.innerHTML = '<b>' + (open ? L.id : '&#128274;') + '</b><span>' + L.name + '</span><div class="st">' + starsHtml(info ? info.stars : 0, 3) + '</div>';
        b.addEventListener('click', () => { D.Audio.ui('start'); this.handlers.campaign(L.id); });
        grid.appendChild(b);
      });
      $('levels-sub').textContent = S.totalStars() + ' / ' + D.Levels.count * 3 + ' stars • difficulty: ' + S.data.settings.difficulty;
      const first = grid.querySelector('button:not(:disabled):last-of-type');
      const cur = Array.from(grid.querySelectorAll('button:not(:disabled)')).pop();
      if (cur) cur.focus({ preventScroll: true });
    },

    buildStats() {
      const d = D.Save.data, st = d.stats;
      const rows = [
        ['Stars', D.Save.totalStars() + ' / ' + D.Levels.count * 3],
        ['Runs started', st.plays], ['Escapes', st.escapes], ['Defeats', st.deaths],
        ['Enemies defeated', fmtNum(st.kills)], ['Perfect dodges', fmtNum(st.dodges)], ['Dashes', fmtNum(st.dashes)],
        ['Coins collected', fmtNum(st.coins)], ['Time played', Math.floor(st.seconds / 60) + ' min'],
        ['Endless best', d.endless.bestStage ? 'stage ' + d.endless.bestStage + ' (' + fmtNum(d.endless.bestScore) + ' pts)' : '--'],
        ['Classic best', d.classic.best ? d.classic.best.toFixed(1) + 's' : '--'],
      ];
      $('stats-list').innerHTML = rows.map(r => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('');
    },

    // ---- settings ----
    bindSettings() {
      const S = D.Save;
      const apply = () => { this.handlers.settings && this.handlers.settings(); };
      ['master', 'sfx', 'music'].forEach(k => $('set-' + k).addEventListener('input', e => { S.data.settings[k] = parseFloat(e.target.value); S.save(); apply(); }));
      ['difficulty', 'touchSide'].forEach(k => $('set-' + k).addEventListener('change', e => { S.data.settings[k] = e.target.value; S.save(); apply(); }));
      ['shake', 'particles', 'hints'].forEach(k => $('set-' + k).addEventListener('change', e => { S.data.settings[k] = e.target.checked; S.save(); apply(); }));
      $('btn-reset').addEventListener('click', () => {
        if (root.confirm('Erase all progress and settings?')) { S.reset(); this.loadSettings(); apply(); }
      });
    },
    loadSettings() {
      const s = D.Save.data.settings;
      ['master', 'sfx', 'music'].forEach(k => { $('set-' + k).value = s[k]; });
      ['difficulty', 'touchSide'].forEach(k => { $('set-' + k).value = s[k]; });
      ['shake', 'particles', 'hints'].forEach(k => { $('set-' + k).checked = !!s[k]; });
    },

    // ---- result ----
    showResult(info) {
      const win = info.outcome === 'escaped', r = info.result, rows = [];
      $('res-title').textContent = win ? (info.mode === 'endless' ? 'Stage ' + info.stage + ' cleared' : 'Escaped!') : (info.mode === 'endless' ? 'Run over' : 'Defeated');
      $('res-title').className = win ? 'win' : 'lose';
      $('res-stars').innerHTML = win && r.stars ? starsHtml(r.stars, 3) : '';
      if (win && info.mode === 'classic') rows.push(['Time', fmtTime(r.time)], ['Best', fmtTime(info.best)]);
      else if (win) {
        rows.push(['Time', fmtTime(r.time) + (info.par ? '  (par ' + info.par + 's)' : '')]);
        rows.push(['Score', fmtNum(r.score) + '  (+' + fmtNum(r.bonus) + ' bonus)']);
        rows.push(['Defeated', r.kills], ['Best combo', r.comboMax], ['Perfect dodges', r.dodges]);
        if (r.coinsTotal) rows.push(['Coins', r.coins + ' / ' + r.coinsTotal]);
        if (r.flawless) rows.push(['Flawless', 'no damage taken']);
      } else {
        rows.push(['Survived', fmtTime(info.time)]);
        if (info.mode !== 'classic') rows.push(['Score', fmtNum(info.score)], ['Defeated', info.kills]);
        if (info.mode === 'endless') rows.push(['Reached', 'stage ' + info.stage]);
        if (info.cause && info.mode === 'classic') rows.push(['Caught by', info.cause]);
      }
      $('res-list').innerHTML = rows.map(r2 => '<dt>' + r2[0] + '</dt><dd>' + r2[1] + '</dd>').join('');
      $('res-note').textContent = info.note || '';
      const next = $('res-next');
      next.style.display = info.next ? '' : 'none';
      next.textContent = info.nextLabel || 'Next level';
      $('res-retry').textContent = info.mode === 'endless' && win ? 'Restart run' : 'Retry';
      this.show('result');
    },

    setPauseButton(on) { $('btn-pause').hidden = !on; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
