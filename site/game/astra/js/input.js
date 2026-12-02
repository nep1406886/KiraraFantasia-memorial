const keys = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  Space: 'jump',
  KeyJ: 'attack',
  KeyK: 'spell',
  KeyL: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyQ: 'ultimate', KeyR: 'perform',
  Escape: 'pause',
  KeyE: 'interact', Enter: 'interact',
  KeyM: 'map',
};

export class Input {
  constructor() {
    this.sources = new Map();
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.touchStarts = new Map();
    window.addEventListener('keydown', e => {
      const a = keys[e.code];
      if (!a || e.target.matches('input,select,textarea')) return;
      if(e.target.closest('button[data-action]')&&['Enter','Space'].includes(e.code))return;
      if(e.target.closest('.castle-map-panel')&&!['KeyM','Escape'].includes(e.code))return;
      e.preventDefault();
      if (!e.repeat) this.set(e.code, a, true);
    });
    window.addEventListener('keyup', e => {
      const a = keys[e.code];
      if(e.target.closest('.castle-map-panel')&&!['KeyM','Escape'].includes(e.code))return;
      if(e.target.closest('button[data-action]')&&['Enter','Space'].includes(e.code))return;
      if (a) { e.preventDefault(); this.set(e.code, a, false); }
    });
    window.addEventListener('blur', () => this.clear());
    document.querySelectorAll('[data-input]').forEach(el => {
      const action = el.dataset.input;
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch {}
        this.touchStarts.set(e.pointerId, { x: e.clientX, y: e.clientY, action });
        this.set('touch' + e.pointerId, action, true);
      });
      if (action === 'attack') {
        el.addEventListener('pointermove', e => {
          const start = this.touchStarts.get(e.pointerId);
          if (!start) return;
          const dy = e.clientY - start.y;
          if (dy < -24) {
            this.set('swipeUp' + e.pointerId, 'up', true);
            this.set('swipeDown' + e.pointerId, 'down', false);
          } else if (dy > 24) {
            this.set('swipeDown' + e.pointerId, 'down', true);
            this.set('swipeUp' + e.pointerId, 'up', false);
          } else {
            this.set('swipeUp' + e.pointerId, 'up', false);
            this.set('swipeDown' + e.pointerId, 'down', false);
          }
        });
      }
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        el.addEventListener(type, e => {
          this.touchStarts.delete(e.pointerId);
          this.set('touch' + e.pointerId, action, false);
          if (action === 'attack') {
            this.set('swipeUp' + e.pointerId, 'up', false);
            this.set('swipeDown' + e.pointerId, 'down', false);
          }
        });
      }
    });
  }
  set(source, action, value) {
    if (value) {
      if (!this.down.has(action)) this.pressed.add(action);
      this.sources.set(source, action);
      this.down.add(action);
    } else {
      this.sources.delete(source);
      if (![...this.sources.values()].includes(action)) {
        if (this.down.has(action)) this.released.add(action);
        this.down.delete(action);
      }
    }
  }
  has(a) { return this.down.has(a); }
  tap(a) { return this.pressed.has(a); }
  up(a) { return this.released.has(a); }
  end() { this.pressed.clear(); this.released.clear(); }
  clear() { this.sources.clear(); this.down.clear(); this.pressed.clear(); this.released.clear(); this.touchStarts.clear(); }
}
