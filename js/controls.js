// SPECTRE-130 — Contrôles Desktop (souris, molette, 1-2-3, T, Z, WASD/ZQSD) & Mobile Tactile (glissement gauche, tir droite)

export class ControlManager {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.cb = callbacks;

    this.isTouchDevice =
      'ontouchstart' in window ||
      (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
      window.matchMedia('(pointer: coarse)').matches;

    this.active = false;
    this.firing = false;
    this.keys = new Set();
    this.sensitivity = 1.0;

    // Coordonnées du réticule en pixels écran
    this.reticleX = window.innerWidth * 0.5;
    this.reticleY = window.innerHeight * 0.5;
    this.mouseActive = false;

    // État du pavé tactile gauche (mobile/tablette)
    this.aimTouchId = null;
    this.lastTouchX = 0;
    this.lastTouchY = 0;
    this.pendingTouchPanX = 0;
    this.pendingTouchPanY = 0;

    this.bindDesktopEvents();
    this.bindTouchEvents();
  }

  setSensitivity(val = 1.0) {
    this.sensitivity = Math.max(0.4, Math.min(2.0, val));
  }

  setActive(active) {
    this.active = active;
    if (!active) {
      this.firing = false;
      this.keys.clear();
      this.aimTouchId = null;
    }
  }

  reset() {
    this.reticleX = window.innerWidth * 0.5;
    this.reticleY = window.innerHeight * 0.5;
    this.firing = false;
    this.keys.clear();
    this.aimTouchId = null;
    this.pendingTouchPanX = 0;
    this.pendingTouchPanY = 0;
  }

  getReticleScreen() {
    if (this.isTouchDevice && !this.mouseActive) {
      return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    }
    return { x: this.reticleX, y: this.reticleY };
  }

  getReticleNdc() {
    const pos = this.getReticleScreen();
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    return {
      x: (pos.x / w) * 2 - 1,
      y: -(pos.y / h) * 2 + 1,
    };
  }

  bindDesktopEvents() {
    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      this.mouseActive = true;
      this.reticleX = e.clientX;
      this.reticleY = e.clientY;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      if (e.button === 0) {
        this.mouseActive = true;
        this.reticleX = e.clientX;
        this.reticleY = e.clientY;
        this.firing = true;
      } else if (e.button === 2) {
        if (this.cb.onCycleZoom) this.cb.onCycleZoom(1);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
    });

    window.addEventListener('blur', () => {
      this.firing = false;
      this.keys.clear();
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });

    // Molette souris : changement d'arme (25mm / 40mm / 105mm)
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        if (this.cb.onCycleWeapon) this.cb.onCycleWeapon(dir);
      },
      { passive: false }
    );

    // Raccourcis clavier (1, 2, 3, T, Z/Space, R, M, Esc, WASD/ZQSD/Flèches)
    window.addEventListener('keydown', (e) => {
      // Ne pas capturer les touches dans un champ texte (callsign)
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.cb.onPause) this.cb.onPause();
        return;
      }

      if (!this.active) return;

      const k = e.key.toLowerCase();
      this.keys.add(e.code);

      if (e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1') {
        this.cb.onSelectWeapon?.('25mm');
      } else if (e.key === '2' || e.code === 'Digit2' || e.code === 'Numpad2') {
        this.cb.onSelectWeapon?.('40mm');
      } else if (e.key === '3' || e.code === 'Digit3' || e.code === 'Numpad3') {
        this.cb.onSelectWeapon?.('105mm');
      } else if (e.key === '4' || e.code === 'Digit4' || e.code === 'Numpad4' || k === 'g') {
        this.cb.onFireLaserMissile?.();
      } else if (k === 'c') {
        this.cb.onToggleAutotrack?.();
      } else if (k === 't') {
        this.cb.onToggleFlir?.();
      } else if (k === 'v') {
        this.cb.onToggleDayMode?.();
      } else if (e.code === 'Space' || e.key === 'e' || e.key === 'E' || e.key === '+') {
        e.preventDefault();
        this.cb.onCycleZoom?.(1);
      } else if (e.key === '-') {
        this.cb.onCycleZoom?.(-1);
      } else if (k === 'r') {
        this.cb.onReload?.();
      } else if (k === 'f') {
        this.cb.onDeployFlares?.();
      } else if (e.code === 'Tab') {
        e.preventDefault();
        this.cb.onToggleRadar?.();
      } else if (k === 'm') {
        this.cb.onToggleMute?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  bindTouchEvents() {
    // Zone tactile gauche de l'écran : glissement du doigt pour déplacer le viseur / gimbal
    const touchPad = document.getElementById('touch-aim-zone');
    const targetEl = touchPad || this.canvas;

    targetEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active) return;
        this.isTouchDevice = true;
        this.mouseActive = false;
        for (const t of e.changedTouches) {
          if (this.aimTouchId === null && t.clientX < window.innerWidth * 0.68) {
            this.aimTouchId = t.identifier;
            this.lastTouchX = t.clientX;
            this.lastTouchY = t.clientY;
            e.preventDefault();
            break;
          }
        }
      },
      { passive: false }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (!this.active || this.aimTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.aimTouchId) {
            const dx = (t.clientX - this.lastTouchX) / Math.max(1, window.innerWidth);
            const dy = (t.clientY - this.lastTouchY) / Math.max(1, window.innerHeight);
            this.pendingTouchPanX += dx * 1.45;
            this.pendingTouchPanY += dy * 1.45;
            this.lastTouchX = t.clientX;
            this.lastTouchY = t.clientY;
            e.preventDefault();
            break;
          }
        }
      },
      { passive: false }
    );

    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.aimTouchId) {
          this.aimTouchId = null;
          break;
        }
      }
    };
    window.addEventListener('touchend', endTouch);
    window.addEventListener('touchcancel', endTouch);

    // Bouton tactile de tir dédié à droite
    const fireBtn = document.getElementById('touch-fire-btn');
    if (fireBtn) {
      fireBtn.addEventListener(
        'touchstart',
        (e) => {
          if (!this.active) return;
          e.preventDefault();
          this.isTouchDevice = true;
          this.mouseActive = false;
          this.firing = true;
          fireBtn.classList.add('firing');
        },
        { passive: false }
      );
      const stopFire = () => {
        this.firing = false;
        fireBtn.classList.remove('firing');
      };
      fireBtn.addEventListener('touchend', stopFire);
      fireBtn.addEventListener('touchcancel', stopFire);
    }
  }

  update(dt, orbitalCamera) {
    if (!this.active) return;

    // 1. Déplacement clavier optionnel (WASD / ZQSD / Flèches)
    let panX = 0;
    let panY = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) panX -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) panX += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) panY -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) panY += 1;

    if (panX !== 0 || panY !== 0) {
      const len = Math.hypot(panX, panY);
      orbitalCamera.panScreenSpace((panX / len) * dt * 0.65 * this.sensitivity, (panY / len) * dt * 0.65 * this.sensitivity);
    }

    // 2. Déplacement doux du gimbal quand la souris approche des bords de l'écran (Desktop)
    if (this.mouseActive) {
      const nx = (this.reticleX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (this.reticleY / Math.max(1, window.innerHeight)) * 2 - 1;
      const deadzone = 0.52;
      let edgeX = 0;
      let edgeY = 0;
      if (Math.abs(nx) > deadzone) {
        edgeX = Math.sign(nx) * ((Math.abs(nx) - deadzone) / (1 - deadzone));
      }
      if (Math.abs(ny) > deadzone) {
        edgeY = Math.sign(ny) * ((Math.abs(ny) - deadzone) / (1 - deadzone));
      }
      if (edgeX !== 0 || edgeY !== 0) {
        orbitalCamera.panScreenSpace(edgeX * dt * 0.52 * this.sensitivity, edgeY * dt * 0.52 * this.sensitivity);
      }
    }

    // 3. Déplacement tactile glissé (Mobile / Tablette)
    if (this.pendingTouchPanX !== 0 || this.pendingTouchPanY !== 0) {
      orbitalCamera.panScreenSpace(this.pendingTouchPanX, this.pendingTouchPanY, 1.15 * this.sensitivity);
      this.pendingTouchPanX = 0;
      this.pendingTouchPanY = 0;
    }
  }
}
