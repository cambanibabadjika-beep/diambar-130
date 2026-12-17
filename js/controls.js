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
    this.queuedTapFire = false;
    this.firePointerId = null;
    this.keys = new Set();
    this.sensitivity = 1.0;

    // Coordonnées du réticule en pixels écran
    this.reticleX = window.innerWidth * 0.5;
    this.reticleY = window.innerHeight * 0.5;
    this.mouseActive = false;

    // État du pavé tactile (mobile/tablette : 1 doigt = visée, 2 doigts = rotation orbite + pincement zoom)
    this.aimTouchId = null;
    this.lastTouchX = 0;
    this.lastTouchY = 0;
    this.pendingTouchPanX = 0;
    this.pendingTouchPanY = 0;
    this.pendingOrbitDelta = 0;
    this.pinchLastDist = null;
    this.pinchLastMidX = null;
    this.pinchZoomCooldown = 0;

    if (this.isTouchDevice && typeof document !== 'undefined') {
      document.body.classList.add('is-touch');
    }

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
    this.queuedTapFire = false;
    this.firePointerId = null;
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
        this.cb.onSelectWeapon?.('30mm');
      } else if (e.key === '3' || e.code === 'Digit3' || e.code === 'Numpad3') {
        this.cb.onSelectWeapon?.('40mm');
      } else if (e.key === '4' || e.code === 'Digit4' || e.code === 'Numpad4') {
        this.cb.onSelectWeapon?.('105mm');
      } else if (e.key === '5' || e.code === 'Digit5' || e.code === 'Numpad5') {
        this.cb.onSelectWeapon?.('gbu39');
      } else if (k === 'g') {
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

  consumeQueuedTapFire() {
    if (!this.queuedTapFire) return false;
    this.queuedTapFire = false;
    return true;
  }

  bindTouchEvents() {
    // Zone tactile de visée : utilise e.targetTouches pour NE JAMAIS interférer avec le pouce qui tient TIRER !
    const touchPad = document.getElementById('touch-aim-zone');
    const targetEl = touchPad || this.canvas;

    targetEl.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active) return;
        this.isTouchDevice = true;
        this.mouseActive = false;
        document.body.classList.add('is-touch');

        // 2 doigts EXCLUSIVEMENT sur la zone de visée : rotation de l'orbite + pincement zoom !
        const aimTouches = e.targetTouches || e.touches;
        if (aimTouches.length === 2) {
          const [t0, t1] = [aimTouches[0], aimTouches[1]];
          this.pinchLastDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
          this.pinchLastMidX = (t0.clientX + t1.clientX) * 0.5;
          this.aimTouchId = null;
          e.preventDefault();
          return;
        }

        for (const t of e.changedTouches) {
          if (this.aimTouchId === null) {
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

    targetEl.addEventListener(
      'touchmove',
      (e) => {
        if (!this.active) return;

        // Geste 2 doigts sur la zone de visée uniquement (jamais déclenché quand l'autre pouce tire !)
        const aimTouches = e.targetTouches || e.touches;
        if (aimTouches.length === 2 && this.pinchLastDist !== null) {
          const [t0, t1] = [aimTouches[0], aimTouches[1]];
          const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
          const midX = (t0.clientX + t1.clientX) * 0.5;
          const dMidX = (midX - this.pinchLastMidX) / Math.max(1, window.innerWidth);
          this.pendingOrbitDelta += dMidX * 2.8;

          const dDist = dist - this.pinchLastDist;
          if (Math.abs(dDist) > 42 && this.pinchZoomCooldown <= 0) {
            this.cb.onCycleZoom?.(dDist > 0 ? 1 : -1);
            this.pinchZoomCooldown = 0.45;
            this.pinchLastDist = dist;
          }
          this.pinchLastMidX = midX;
          e.preventDefault();
          return;
        }

        if (this.aimTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.aimTouchId) {
            const minDim = Math.max(1, Math.min(window.innerWidth, window.innerHeight));
            const dx = (t.clientX - this.lastTouchX) / minDim;
            const dy = (t.clientY - this.lastTouchY) / minDim;
            this.pendingTouchPanX += dx * 1.15;
            this.pendingTouchPanY += dy * 1.15;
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
      const aimTouches = e.targetTouches || e.touches;
      if (aimTouches.length < 2) {
        this.pinchLastDist = null;
        this.pinchLastMidX = null;
      }
      for (const t of e.changedTouches) {
        if (t.identifier === this.aimTouchId) {
          this.aimTouchId = null;
          break;
        }
      }
    };
    targetEl.addEventListener('touchend', endTouch);
    targetEl.addEventListener('touchcancel', endTouch);

    // Bouton tactile TIRER ultra-fiable (Pointer Events + capture de doigt + file d'appui bref anti-raté !)
    const fireBtn = document.getElementById('touch-fire-btn');
    if (fireBtn) {
      const startFire = (pointerId) => {
        if (!this.active) return;
        this.isTouchDevice = true;
        this.mouseActive = false;
        this.firePointerId = pointerId;
        this.firing = true;
        this.queuedTapFire = true; // Garantit qu'un appui très rapide (< 25 ms) déclenche TOUJOURS le tir !
        fireBtn.classList.add('firing');
      };
      const stopFire = (pointerId) => {
        if (pointerId !== null && this.firePointerId !== null && pointerId !== this.firePointerId) return;
        this.firePointerId = null;
        this.firing = false;
        fireBtn.classList.remove('firing');
      };

      fireBtn.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          fireBtn.setPointerCapture?.(e.pointerId);
        } catch {}
        startFire(e.pointerId);
      });

      fireBtn.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        try {
          if (fireBtn.hasPointerCapture?.(e.pointerId)) fireBtn.releasePointerCapture(e.pointerId);
        } catch {}
        stopFire(e.pointerId);
      });

      fireBtn.addEventListener('pointercancel', (e) => {
        stopFire(e.pointerId);
      });

      fireBtn.addEventListener('lostpointercapture', () => {
        stopFire(null);
      });

      // Sécurité anti-ghost click / menu contextuel lors d'un appui long sur mobile
      fireBtn.addEventListener('contextmenu', (e) => e.preventDefault());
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

    // 3. Déplacement tactile glissé + rotation orbite 2 doigts (Mobile / Tablette)
    if (this.pinchZoomCooldown > 0) this.pinchZoomCooldown -= dt;
    if (this.pendingOrbitDelta !== 0) {
      orbitalCamera.rotateOrbit?.(this.pendingOrbitDelta);
      this.pendingOrbitDelta = 0;
    }
    if (this.pendingTouchPanX !== 0 || this.pendingTouchPanY !== 0) {
      orbitalCamera.panScreenSpace(this.pendingTouchPanX, this.pendingTouchPanY, 1.15 * this.sensitivity);
      this.pendingTouchPanX = 0;
      this.pendingTouchPanY = 0;
    }
  }
}
