// DIAMBAR-130 v3.0 — Contrôleur Manette Tactique (Gamepad API standard Xbox / PlayStation / Bluetooth Android)
// Permet de piloter la visée FLIR, le zoom, l'armement 25/40/105 mm, les leurres et le retour haptique.

import type { GamepadInputFrame } from './types.ts';

function applyDeadzone(val: number, deadzone = 0.14): number {
  const abs = Math.abs(val);
  if (abs <= deadzone) return 0;
  const norm = (abs - deadzone) / (1 - deadzone);
  // Courbe cubique douce : micro-visée précise près du centre, balayage rapide en butée
  return Math.sign(val) * (norm * norm * 0.65 + norm * 0.35);
}

export class GamepadController {
  private prevButtons: boolean[] = [];
  private connectedLabel = '';
  private activeIndex: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', (e: GamepadEvent) => {
        this.activeIndex = e.gamepad.index;
        this.connectedLabel = e.gamepad.id || 'MANETTE';
      });
      window.addEventListener('gamepaddisconnected', (e: GamepadEvent) => {
        if (this.activeIndex === e.gamepad.index) {
          this.activeIndex = null;
          this.connectedLabel = '';
          this.prevButtons = [];
        }
      });
    }
  }

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const pads = navigator.getGamepads();
    if (!pads) return null;
    if (this.activeIndex !== null && pads[this.activeIndex]) {
      return pads[this.activeIndex];
    }
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        this.activeIndex = p.index;
        this.connectedLabel = p.id || 'MANETTE';
        return p;
      }
    }
    return null;
  }

  private justPressed(pad: Gamepad, idx: number): boolean {
    const pressed = Boolean(pad.buttons[idx]?.pressed || (pad.buttons[idx]?.value ?? 0) > 0.55);
    const was = Boolean(this.prevButtons[idx]);
    return pressed && !was;
  }

  public poll(): GamepadInputFrame {
    const pad = this.getActiveGamepad();
    if (!pad) {
      return {
        connected: false,
        label: '',
        aimDx: 0,
        aimDy: 0,
        orbitDelta: 0,
        firing: false,
        zoomCycle: 0,
        weaponCycle: 0,
        toggleDay: false,
        toggleFlir: false,
        reload: false,
        deployFlares: false,
        fireLaser: false,
        toggleAutotrack: false,
        pause: false,
      };
    }

    const aimDx = applyDeadzone(pad.axes[0] ?? 0);
    const aimDy = applyDeadzone(pad.axes[1] ?? 0);
    const orbitDelta = applyDeadzone(pad.axes[2] ?? 0);

    const rtVal = pad.buttons[7]?.value ?? 0;
    const firing = rtVal > 0.25 || Boolean(pad.buttons[0]?.pressed);

    const weaponCycle = this.justPressed(pad, 5) ? 1 : this.justPressed(pad, 4) ? -1 : 0;
    const zoomCycle = this.justPressed(pad, 6) ? 1 : 0;
    const toggleFlir = this.justPressed(pad, 3);
    const toggleDay = this.justPressed(pad, 13); // D-Pad Bas
    const reload = this.justPressed(pad, 2);
    const deployFlares = this.justPressed(pad, 1);
    const fireLaser = this.justPressed(pad, 12) || this.justPressed(pad, 11); // D-Pad Haut ou R3
    const toggleAutotrack = this.justPressed(pad, 10); // L3
    const pause = this.justPressed(pad, 9); // Start

    this.prevButtons = pad.buttons.map((b) => Boolean(b?.pressed || (b?.value ?? 0) > 0.55));

    return {
      connected: true,
      label: this.connectedLabel,
      aimDx,
      aimDy,
      orbitDelta,
      firing,
      zoomCycle,
      weaponCycle,
      toggleDay,
      toggleFlir,
      reload,
      deployFlares,
      fireLaser,
      toggleAutotrack,
      pause,
    };
  }

  /**
   * Retour haptique réaliste lors des tirs lourds 40 mm / 105 mm / impacts SAM
   */
  public rumble(durationMs = 120, weak = 0.35, strong = 0.7): void {
    const pad = this.getActiveGamepad() as (Gamepad & {
      vibrationActuator?: { playEffect?: (type: string, params: Record<string, number>) => Promise<void> };
    }) | null;
    try {
      pad?.vibrationActuator?.playEffect?.('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
      });
    } catch {
      // Haptique optionnel selon navigateur
    }
  }
}
