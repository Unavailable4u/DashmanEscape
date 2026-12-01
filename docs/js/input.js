/* Dashman Escape - input. Keyboard, mouse, touch (virtual joystick + buttons) and gamepad
 * all feed one small "pending" structure that the game loop turns into a simulation input
 * each tick. Presses are latched so a quick tap between two ticks is never lost. */
(function (root) {
  'use strict';
  const D = root.Dashman = root.Dashman || {};
  const { W, H } = D.CFG;

  const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  const ATTACK = ['KeyJ', 'KeyZ', 'KeyF'];
  const DASH = ['Space', 'KeyK', 'ShiftLeft', 'ShiftRight', 'KeyX'];
  const SPECIAL = ['KeyE', 'KeyL', 'KeyC'];

  const Input = D.Input = {
    canvas: null, stage: null, keys: Object.create(null),
    mouse: { x: W / 2, y: H / 2, active: false },
    pending: { attack: null, dash: null, special: false, pause: false, mute: false, any: false },
    stick: null,           // {id, ox, oy, x, y, dx, dy} while a finger is on the joystick
    touchUsed: false, enabled: false, classic: false, side: 'left',
    pad: { prev: [], x: 0, y: 0, connected: false },
    onFirstGesture: null,

    init(stage, canvas) {
      this.stage = stage; this.canvas = canvas;
      const gesture = () => { if (this.onFirstGesture) this.onFirstGesture(); };

      root.addEventListener('keydown', e => {
        if (e.repeat) { if (this.enabled && (MOVE[e.code] || e.code === 'Space')) e.preventDefault(); return; }
        gesture();
        const typing = e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
        if (typing) return;
        if (e.code === 'Escape' || e.code === 'KeyP') { this.pending.pause = true; e.preventDefault(); }
        else if (e.code === 'KeyM') this.pending.mute = true;
        if (!this.enabled) return;
        if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
        this.keys[e.code] = true;
        if (ATTACK.includes(e.code) && !this.classic) this.pending.attack = true;
        if (DASH.includes(e.code)) this.pending.dash = 'keyboard';
        if (SPECIAL.includes(e.code)) this.pending.special = true;
      });
      root.addEventListener('keyup', e => { delete this.keys[e.code]; });
      root.addEventListener('blur', () => { this.keys = Object.create(null); this.stick = null; });

      // Mouse: left = attack (aims at the cursor), right = dash toward the cursor.
      // Classic mode keeps the original control: left click dashes toward the cursor.
      canvas.addEventListener('mousemove', e => this.trackMouse(e));
      canvas.addEventListener('mousedown', e => {
        if (e.pointerType === 'touch') return;
        gesture(); this.trackMouse(e);
        if (!this.enabled) return;
        if (e.button === 0) { if (this.classic) this.pending.dash = 'mouse'; else this.pending.attack = 'mouse'; }
        else if (e.button === 2) this.pending.dash = 'mouse';
        else if (e.button === 1) { this.pending.special = true; e.preventDefault(); }
      });
      canvas.addEventListener('contextmenu', e => e.preventDefault());

      // Touch: a floating joystick anywhere on the movement half of the screen.
      const opts = { passive: false };
      stage.addEventListener('touchstart', e => {
        gesture(); this.touchUsed = true;
        if (!this.enabled) return;
        for (const t of e.changedTouches) {
          if (t.target.closest && t.target.closest('.tbtn')) continue;
          const g = this.toGame(t.clientX, t.clientY);
          const onMoveSide = this.side === 'left' ? g.x < W * 0.55 : g.x > W * 0.45;
          if (!this.stick && onMoveSide) { this.stick = { id: t.identifier, ox: g.x, oy: g.y, x: g.x, y: g.y, dx: 0, dy: 0 }; e.preventDefault(); }
          else if (this.classic) { this.mouse.x = g.x; this.mouse.y = g.y; this.mouse.active = true; this.pending.dash = 'mouse'; e.preventDefault(); }
          else if (!this.stick || t.identifier !== this.stick.id) { this.mouse.x = g.x; this.mouse.y = g.y; this.pending.attack = 'mouse'; e.preventDefault(); }
        }
      }, opts);
      stage.addEventListener('touchmove', e => {
        if (!this.stick) return;
        for (const t of e.changedTouches) {
          if (t.identifier !== this.stick.id) continue;
          const g = this.toGame(t.clientX, t.clientY), s = this.stick;
          let dx = g.x - s.ox, dy = g.y - s.oy; const d = Math.hypot(dx, dy), R = 70;
          if (d > R) { s.ox += dx / d * (d - R); s.oy += dy / d * (d - R); dx = g.x - s.ox; dy = g.y - s.oy; }   // drag the base along
          s.x = g.x; s.y = g.y; s.dx = dx / R; s.dy = dy / R;
          e.preventDefault();
        }
      }, opts);
      const end = e => { if (!this.stick) return; for (const t of e.changedTouches) if (t.identifier === this.stick.id) this.stick = null; };
      stage.addEventListener('touchend', end, opts); stage.addEventListener('touchcancel', end, opts);

      // On-screen buttons
      const bind = (id, fn) => {
        const el = document.getElementById(id); if (!el) return;
        el.addEventListener('pointerdown', e => { e.preventDefault(); gesture(); this.touchUsed = true; if (this.enabled) fn(); el.classList.add('down'); });
        const up = () => el.classList.remove('down');
        el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
      };
      bind('btn-attack', () => { this.pending.attack = true; });
      bind('btn-dash', () => { this.pending.dash = 'move'; });
      bind('btn-special', () => { this.pending.special = true; });

      root.addEventListener('gamepadconnected', () => { this.pad.connected = true; });
      root.addEventListener('gamepaddisconnected', () => { this.pad.connected = false; });
    },

    toGame(cx, cy) {
      const r = this.canvas.getBoundingClientRect();
      return { x: (cx - r.left) / r.width * W, y: (cy - r.top) / r.height * H };
    },
    trackMouse(e) { const g = this.toGame(e.clientX, e.clientY); this.mouse.x = g.x; this.mouse.y = g.y; this.mouse.active = true; },

    setMode(classic) { this.classic = !!classic; },
    setEnabled(on) {
      this.enabled = on;
      if (!on) { this.keys = Object.create(null); this.stick = null; this.pending.attack = null; this.pending.dash = null; this.pending.special = false; }
    },

    pollPad() {
      const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
      let gp = null; for (const p of pads) if (p && p.connected) { gp = p; break; }
      const st = this.pad;
      if (!gp) { st.x = st.y = 0; return; }
      st.connected = true;
      const dz = v => (Math.abs(v) < 0.22 ? 0 : v);
      st.x = dz(gp.axes[0] || 0); st.y = dz(gp.axes[1] || 0);
      if (gp.buttons[14] && gp.buttons[14].pressed) st.x = -1; if (gp.buttons[15] && gp.buttons[15].pressed) st.x = 1;
      if (gp.buttons[12] && gp.buttons[12].pressed) st.y = -1; if (gp.buttons[13] && gp.buttons[13].pressed) st.y = 1;
      const down = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const edge = i => down(i) && !st.prev[i];
      if (this.enabled) {
        if (edge(2) && !this.classic) this.pending.attack = true;            // X: attack
        if (edge(0) || edge(1) || edge(5) || edge(7)) this.pending.dash = 'move';   // A / B / RB / RT: dash
        if (edge(3) || edge(4) || edge(6)) this.pending.special = true;      // Y / LB / LT: shockwave
      }
      if (edge(9)) this.pending.pause = true;                                // Start
      st.prev = gp.buttons.map((b, i) => down(i));
    },

    // Called once per simulation tick while playing. Returns the input for Sim.step.
    poll(s) {
      this.pollPad();
      const p = s.player;
      let x = 0, y = 0;
      for (const k in this.keys) { const m = MOVE[k]; if (m) { x += m[0]; y += m[1]; } }
      x += this.pad.x; y += this.pad.y;
      if (this.stick) { x += this.stick.dx; y += this.stick.dy; }
      const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }

      const out = { x, y };
      const pend = this.pending;
      if (pend.attack) {
        if (pend.attack === 'mouse') {
          const dx = this.mouse.x - p.x, dy = this.mouse.y - p.y;
          out.attack = Math.hypot(dx, dy) > 24 ? { x: dx, y: dy } : true;
        } else out.attack = true;
      }
      if (pend.dash) {
        let dd = null;
        if (pend.dash === 'mouse') dd = { x: this.mouse.x - p.x, y: this.mouse.y - p.y };
        if (!dd || Math.hypot(dd.x, dd.y) < 8) dd = len > 0.2 ? { x, y } : { x: p.face || 1, y: 0 };
        out.dashDir = dd;
      }
      if (pend.special) out.special = true;
      pend.attack = null; pend.dash = null; pend.special = false;
      return out;
    },

    joystick() { return this.stick ? { ox: this.stick.ox, oy: this.stick.oy, x: this.stick.x, y: this.stick.y } : null; },
    takePause() { const v = this.pending.pause; this.pending.pause = false; return v; },
    takeMute() { const v = this.pending.mute; this.pending.mute = false; return v; },
    clear() { this.keys = Object.create(null); this.stick = null; this.pending.attack = null; this.pending.dash = null; this.pending.special = false; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
