// Keyboard, gamepad and touch input, merged into one state:
//   x: -1..1 lateral, z: -1..1 altitude (+ climbs), fire: bool
// plus one-shot actions (pause, music) and menu navigation events.

export class Input {
  constructor(settings) {
    this.settings = settings;
    this.down = new Set();
    this.listeners = {};
    this.touch = { active: false, x: 0, z: 0, fire: false, id: null, fireId: null };
    this.pad = { x: 0, z: 0, fire: false, prev: [], connected: false };
    this.capture = null; // key rebinding callback
    this.enabled = true;
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.down.clear());
    window.addEventListener('gamepadconnected', () => { this.pad.connected = true; this.emit('pad', true); });
    window.addEventListener('gamepaddisconnected', () => { this.pad.connected = false; this.emit('pad', false); });
  }

  on(ev, f) { (this.listeners[ev] || (this.listeners[ev] = [])).push(f); }
  emit(ev, a) { for (const f of this.listeners[ev] || []) f(a); }

  bound(action, code) {
    const k = this.settings.keys[action];
    return !!k && k.includes(code);
  }

  onKey(e, isDown) {
    if (this.capture && isDown) {
      e.preventDefault();
      const f = this.capture;
      this.capture = null;
      f(e.code);
      return;
    }
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (isDown) {
      if (!this.down.has(e.code)) {
        for (const a of ['pause', 'music']) if (this.bound(a, e.code)) this.emit(a, e);
        this.emit('key', e);
      }
      this.down.add(e.code);
    } else {
      this.down.delete(e.code);
    }
    if (this.playing && this.isGameKey(e.code)) e.preventDefault();
  }

  isGameKey(code) {
    for (const a of ['left', 'right', 'up', 'down', 'fire']) if (this.bound(a, code)) return true;
    return false;
  }

  held(action) {
    const k = this.settings.keys[action];
    if (!k) return false;
    for (const c of k) if (this.down.has(c)) return true;
    return false;
  }

  // poll reads the gamepads; call once per frame.
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    const pad = this.pad;
    if (!gp) { pad.x = pad.z = 0; pad.fire = false; return; }
    const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const dz = 0.22;
    const ax = (i) => { const v = gp.axes[i] || 0; return Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz); };
    let x = ax(0);
    let y = ax(1);
    if (b(14)) x = -1;
    if (b(15)) x = 1;
    if (b(12)) y = -1;
    if (b(13)) y = 1;
    pad.x = x;
    pad.z = -y;
    pad.fire = b(0) || b(5) || b(7) || b(2);
    const now = gp.buttons.map((_, i) => b(i));
    const edge = (i) => now[i] && !pad.prev[i];
    if (edge(9)) this.emit('pause');
    if (edge(3)) this.emit('music');
    // menu navigation
    if (edge(12) || (y < -0.6 && !pad.navY)) this.emit('nav', 'up');
    if (edge(13) || (y > 0.6 && !pad.navY)) this.emit('nav', 'down');
    if (edge(14) || (x < -0.6 && !pad.navX)) this.emit('nav', 'left');
    if (edge(15) || (x > 0.6 && !pad.navX)) this.emit('nav', 'right');
    pad.navY = Math.abs(y) > 0.6;
    pad.navX = Math.abs(x) > 0.6;
    if (edge(0)) this.emit('nav', 'ok');
    if (edge(1)) this.emit('nav', 'back');
    pad.prev = now;
    pad.connected = true;
  }

  // state returns the merged flight controls.
  state() {
    let x = 0;
    let z = 0;
    if (this.held('left')) x -= 1;
    if (this.held('right')) x += 1;
    if (this.held('up')) z += 1;
    if (this.held('down')) z -= 1;
    x += this.pad.x;
    z += this.pad.z;
    if (this.touch.active) { x += this.touch.x; z += this.touch.z; }
    if (this.settings.invert) z = -z;
    const fire = this.held('fire') || this.pad.fire || this.touch.fire || this.settings.autofire;
    return { x: Math.max(-1, Math.min(1, x)), z: Math.max(-1, Math.min(1, z)), fire };
  }

  // bindTouch wires the on-screen stick and fire button.
  bindTouch(zone, stick, knob, fireBtn) {
    const t = this.touch;
    const R = () => stick.getBoundingClientRect();
    let cx = 0;
    let cy = 0;
    const move = (e) => {
      const r = R();
      const max = r.width / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const l = Math.hypot(dx, dy);
      if (l > max) { dx *= max / l; dy *= max / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      // the stick follows the screen axes of the view: right-down is +x
      t.x = Math.max(-1, Math.min(1, dx / (max * 0.7)));
      t.z = Math.max(-1, Math.min(1, -dy / (max * 0.7)));
    };
    zone.addEventListener('pointerdown', (e) => {
      if (t.id !== null) return;
      e.preventDefault();
      t.id = e.pointerId;
      t.active = true;
      zone.setPointerCapture(e.pointerId);
      const r = R();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === t.id) move(e); });
    const end = (e) => {
      if (e.pointerId !== t.id) return;
      t.id = null;
      t.active = false;
      t.x = t.z = 0;
      knob.style.transform = '';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    fireBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      t.fireId = e.pointerId;
      t.fire = true;
      fireBtn.setPointerCapture(e.pointerId);
      fireBtn.classList.add('on');
    });
    const fend = (e) => {
      if (e.pointerId !== t.fireId) return;
      t.fire = false;
      t.fireId = null;
      fireBtn.classList.remove('on');
    };
    fireBtn.addEventListener('pointerup', fend);
    fireBtn.addEventListener('pointercancel', fend);
  }

  reset() {
    this.down.clear();
    this.touch.x = this.touch.z = 0;
    this.touch.fire = false;
  }

  rumble(strength = 0.6, ms = 180) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      const a = p && p.vibrationActuator;
      if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
    }
  }
}
