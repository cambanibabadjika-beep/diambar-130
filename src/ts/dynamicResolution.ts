// DIAMBAR-130 v3.0 — Résolution Dynamique Adaptative (Dynamic Resolution Scaling — DRS)
// Maintient 60 FPS stables sur PC 1080p et 30-60 FPS fluides sur mobiles/tablettes tactiques.

import type { DrsMetrics, QualityTier } from './types.ts';

export class DynamicResolutionController {
  private scale = 1.0;
  private minScale = 0.65;
  private maxScale = 1.0;
  private targetFps = 60;
  private tier: QualityTier = 'high';
  private emaFrameMs = 16.67;
  private slowStreak = 0;
  private fastStreak = 0;
  private cooldownSec = 0;
  private readonly isMobile: boolean;

  constructor(isMobile = false) {
    this.isMobile = isMobile;
    this.setTier(isMobile ? 'balanced' : 'high');
  }

  public setTier(tier: QualityTier): void {
    this.tier = tier;
    if (tier === 'performance') {
      this.minScale = 0.58;
      this.maxScale = this.isMobile ? 0.82 : 0.88;
      this.targetFps = this.isMobile ? 30 : 60;
    } else if (tier === 'balanced') {
      this.minScale = 0.64;
      this.maxScale = this.isMobile ? 0.94 : 1.0;
      this.targetFps = this.isMobile ? 38 : 60;
    } else {
      this.minScale = 0.76;
      this.maxScale = 1.0;
      this.targetFps = this.isMobile ? 45 : 60;
    }
    this.scale = Math.max(this.minScale, Math.min(this.maxScale, this.scale));
  }

  public getScale(): number {
    return this.scale;
  }

  /**
   * Évalue le temps de frame réel avec hystérésis et renvoie la nouvelle échelle si un ajustement est requis.
   */
  public sample(frameDtSec: number): { changed: boolean; scale: number; metrics: DrsMetrics } {
    const frameMs = Math.min(100, Math.max(4, frameDtSec * 1000));
    this.emaFrameMs = this.emaFrameMs * 0.92 + frameMs * 0.08;
    this.cooldownSec = Math.max(0, this.cooldownSec - frameDtSec);

    const budgetMs = 1000 / this.targetFps;
    let changed = false;

    if (this.cooldownSec <= 0) {
      if (this.emaFrameMs > budgetMs * 1.24) {
        this.slowStreak++;
        this.fastStreak = 0;
        if (this.slowStreak >= 14 && this.scale > this.minScale + 0.01) {
          this.scale = Math.max(this.minScale, Number((this.scale - 0.08).toFixed(2)));
          this.slowStreak = 0;
          this.cooldownSec = 1.6;
          changed = true;
        }
      } else if (this.emaFrameMs < budgetMs * 0.88) {
        this.fastStreak++;
        this.slowStreak = 0;
        if (this.fastStreak >= 42 && this.scale < this.maxScale - 0.01) {
          this.scale = Math.min(this.maxScale, Number((this.scale + 0.05).toFixed(2)));
          this.fastStreak = 0;
          this.cooldownSec = 2.4;
          changed = true;
        }
      } else {
        this.slowStreak = Math.max(0, this.slowStreak - 1);
        this.fastStreak = Math.max(0, this.fastStreak - 1);
      }
    }

    return {
      changed,
      scale: this.scale,
      metrics: {
        scale: this.scale,
        targetFps: this.targetFps,
        emaFrameMs: this.emaFrameMs,
        tier: this.tier,
      },
    };
  }
}
