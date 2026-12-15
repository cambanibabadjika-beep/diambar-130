// DIAMBAR-130 v3.0 — Couche d'Orchestration TypeScript Strict (Adaptateurs & Data Bridge)
// Encapsule les modules existants (EntityManager, TacticalWorld, TacticalHUD, Missions) sans rupture.

import type { IHudTelemetryPatch, ITacticalStateAdapter, QualityTier } from './types.ts';
import { FixedStepScheduler } from './fixedStepLoop.ts';
import { DynamicResolutionController } from './dynamicResolution.ts';
import { GamepadController } from './gamepadController.ts';
import { PhysicsWorkerBridge } from './physicsBridge.ts';

interface LegacyEnemy {
  id: number;
  alive: boolean;
  type: string;
  x: number;
  z: number;
  vx?: number;
  vz?: number;
  hp: number;
  maxHp: number;
  isVehicle?: boolean;
}

interface LegacyObstacle {
  x: number;
  z: number;
  r?: number;
  radius?: number;
}

interface LegacyEntityManager {
  enemies: LegacyEnemy[];
  getPrimaryAllyPosition(): { x: number; z: number };
}

interface LegacyWorld {
  navObstacles?: LegacyObstacle[];
  buildings?: Array<{ x: number; z: number; radius?: number; halfW?: number; halfD?: number; destroyed?: boolean }>;
}

const PRIO_WEIGHT: Record<string, number> = {
  boss_tank: 100,
  sam: 92,
  artillery: 86,
  tank: 78,
  troop_truck: 72,
  bunker: 65,
  apc: 60,
  technical: 45,
  rpg: 40,
  infantry: 25,
};

export class TacticalStateAdapter implements ITacticalStateAdapter {
  private readonly entities: LegacyEntityManager;
  private readonly world: LegacyWorld;

  constructor(entities: LegacyEntityManager, world: LegacyWorld) {
    this.entities = entities;
    this.world = world;
  }

  public packUnits(target: Float32Array): number {
    const list = this.entities.enemies || [];
    let count = 0;
    const maxCount = Math.floor(target.length / 8);
    for (let i = 0; i < list.length && count < maxCount; i++) {
      const e = list[i];
      if (!e || !e.alive) continue;
      const off = count * 8;
      target[off] = e.id;
      target[off + 1] = e.x;
      target[off + 2] = e.z;
      target[off + 3] = e.vx ?? 0;
      target[off + 4] = e.vz ?? 0;
      target[off + 5] = e.hp / Math.max(1, e.maxHp);
      target[off + 6] = e.isVehicle ? 1 : 0;
      target[off + 7] = PRIO_WEIGHT[e.type] ?? 30;
      count++;
    }
    return count;
  }

  public packObstacles(target: Float32Array): number {
    let count = 0;
    const maxCount = Math.floor(target.length / 3);
    const buildings = this.world.buildings || [];
    for (let i = 0; i < buildings.length && count < maxCount; i++) {
      const b = buildings[i];
      if (!b || b.destroyed) continue;
      const rad = b.radius ?? Math.max(b.halfW ?? 4, b.halfD ?? 4);
      const off = count * 3;
      target[off] = b.x;
      target[off + 1] = b.z;
      target[off + 2] = rad;
      count++;
    }
    return count;
  }

  public getPrimaryAllyPosition(): { x: number; z: number } {
    return this.entities.getPrimaryAllyPosition();
  }
}

/**
 * Orchestrateur principal TypeScript v3.0 :
 * regroupe la boucle déterministe 120 Hz, la résolution dynamique (DRS), la manette Gamepad API
 * et le pont WebAssembly/WebWorker dans une façade propre consommée par GunshipGame.
 */
export class EngineOrchestrator {
  public readonly scheduler: FixedStepScheduler;
  public readonly drs: DynamicResolutionController;
  public readonly gamepad: GamepadController;
  public readonly physicsBridge: PhysicsWorkerBridge;
  public readonly stateAdapter: TacticalStateAdapter;

  constructor(entities: LegacyEntityManager, world: LegacyWorld, isMobile = false) {
    this.scheduler = new FixedStepScheduler();
    this.drs = new DynamicResolutionController(isMobile);
    this.gamepad = new GamepadController();
    this.physicsBridge = new PhysicsWorkerBridge();
    this.stateAdapter = new TacticalStateAdapter(entities, world);
  }

  public setQualityTier(tier: QualityTier): void {
    this.drs.setTier(tier);
  }

  public getHudTelemetry(gamepadConnected: boolean): IHudTelemetryPatch {
    const st = this.physicsBridge.getStatus();
    return {
      simHz: 120,
      wasmActive: st.wasmActive,
      transport: st.transport,
      drsScale: this.drs.getScale(),
      gamepadConnected,
    };
  }

  /**
   * Planifie le streaming progressif d'éléments secondaires du théâtre sans bloquer le démarrage (< 5 s)
   */
  public scheduleProgressiveStream(tasks: Array<() => void>): void {
    let idx = 0;
    const runChunk = () => {
      const start = performance.now();
      while (idx < tasks.length && performance.now() - start < 4.5) {
        tasks[idx++]();
      }
      if (idx < tasks.length) {
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(runChunk, { timeout: 120 });
        } else {
          setTimeout(runChunk, 16);
        }
      }
    };
    if (tasks.length > 0) setTimeout(runChunk, 0);
  }
}
