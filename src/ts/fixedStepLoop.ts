// DIAMBAR-130 v3.0 — Boucle de simulation à pas fixe déterministe 120 Hz (dt = 8,333 ms)
// Découple strictement la précision balistique & cinématique de la fréquence d'affichage (30/60/144 Hz).

import type { SimulationMetrics } from './types.ts';

export const FIXED_SIM_HZ = 120;
export const FIXED_SIM_DT = 1 / FIXED_SIM_HZ; // 0.008333333... s (8,33 ms)
export const MAX_FRAME_DT = 0.05;             // Garde anti-spirale (50 ms max)
export const MAX_SUBSTEPS = 8;                // Max 8 pas de 8,33 ms par frame rendu

export class FixedStepScheduler {
  private accumulator = 0;
  private totalTicks = 0;
  private lastSubSteps = 0;
  private emaFrameMs = 16.67;

  public reset(): void {
    this.accumulator = 0;
    this.lastSubSteps = 0;
  }

  /**
   * Avance la simulation par pas déterministes exacts de 8,33 ms (120 Hz).
   * Retourne l'alpha d'interpolation [0..1] pour le rendu 3D et les métriques temps réel.
   */
  public advance(rawFrameDt: number, onFixedStep: (fixedDt: number, tickIndex: number) => void): SimulationMetrics {
    const safeDt = Math.min(MAX_FRAME_DT, Math.max(0.0005, rawFrameDt));
    const frameMs = safeDt * 1000;
    this.emaFrameMs = this.emaFrameMs * 0.9 + frameMs * 0.1;

    this.accumulator += safeDt;
    let steps = 0;

    while (this.accumulator >= FIXED_SIM_DT && steps < MAX_SUBSTEPS) {
      this.totalTicks++;
      onFixedStep(FIXED_SIM_DT, this.totalTicks);
      this.accumulator -= FIXED_SIM_DT;
      steps++;
    }

    // Si l'appareil est momentanément saturé, purge l'excédent pour éviter le lag cumulatif
    if (steps >= MAX_SUBSTEPS && this.accumulator > FIXED_SIM_DT) {
      this.accumulator = FIXED_SIM_DT * 0.5;
    }

    this.lastSubSteps = steps;
    const alpha = Math.max(0, Math.min(1, this.accumulator / FIXED_SIM_DT));

    return {
      fixedHz: FIXED_SIM_HZ,
      fixedDtMs: FIXED_SIM_DT * 1000,
      lastSubSteps: this.lastSubSteps,
      alpha,
      totalTicks: this.totalTicks,
      frameTimeMs: this.emaFrameMs,
      fps: Math.round(1000 / Math.max(1, this.emaFrameMs)),
    };
  }
}
