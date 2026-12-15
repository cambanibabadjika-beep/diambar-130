// DIAMBAR-130 v3.0 — Contrats TypeScript Stricts (Architecture Modulaire 120 Hz + WASM + DRS)

export type WeaponId = '25mm' | '40mm' | '105mm';
export type VisualMode = 'DAY' | 'WHOT' | 'BHOT';
export type QualityTier = 'high' | 'balanced' | 'performance';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface TacticalUnitSnapshot {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly hitRadius: number;
  readonly isVehicle: boolean;
  readonly isPriority: boolean;
}

export interface ObstacleSnapshot {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface WorkerBallisticResult {
  readonly enemyId: number;
  readonly leadX: number;
  readonly leadZ: number;
  readonly hasLos: boolean;
  readonly threatScore: number;
}

export interface SimulationMetrics {
  readonly fixedHz: number;
  readonly fixedDtMs: number;
  readonly lastSubSteps: number;
  readonly alpha: number;
  readonly totalTicks: number;
  readonly frameTimeMs: number;
  readonly fps: number;
}

export interface DrsMetrics {
  readonly scale: number;
  readonly targetFps: number;
  readonly emaFrameMs: number;
  readonly tier: QualityTier;
}

export interface GamepadInputFrame {
  readonly connected: boolean;
  readonly label: string;
  readonly aimDx: number;
  readonly aimDy: number;
  readonly orbitDelta: number;
  readonly firing: boolean;
  readonly zoomCycle: number;
  readonly weaponCycle: number;
  readonly toggleDay: boolean;
  readonly toggleFlir: boolean;
  readonly reload: boolean;
  readonly deployFlares: boolean;
  readonly fireLaser: boolean;
  readonly toggleAutotrack: boolean;
  readonly pause: boolean;
}

export interface WasmKernelExports {
  compute_lead_x(ex: number, evx: number, tof: number, assist: number): number;
  compute_lead_z(ez: number, evz: number, tof: number, assist: number): number;
  check_los_clear(ax: number, az: number, bx: number, bz: number, ox: number, oz: number, orad: number): number;
  blast_falloff(dist: number, effectiveRadius: number): number;
  acoustic_cutoff_hz(slantRangeM: number, zoomFactor: number): number;
  ballistic_drag_vz(vz: number, dragK: number, dt: number): number;
}

export interface ITacticalStateAdapter {
  packUnits(target: Float32Array): number;
  packObstacles(target: Float32Array): number;
  getPrimaryAllyPosition(): { x: number; z: number };
}

export interface IMissionAdapter {
  readonly mode: 'campaign' | 'survival';
  readonly missionId: number;
  readonly missionName: string;
  readonly biome: string;
  readonly wave: number;
  readonly totalWaves: number;
}

export interface IHudTelemetryPatch {
  readonly simHz: number;
  readonly wasmActive: boolean;
  readonly transport: 'SAB' | 'MSG' | 'SYNC';
  readonly drsScale: number;
  readonly gamepadConnected: boolean;
}
