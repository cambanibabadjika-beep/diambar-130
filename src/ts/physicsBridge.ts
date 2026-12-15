// DIAMBAR-130 v3.0 — Pont de Données (Data Bridge) Web Worker <-> Moteur 3D
// Utilise SharedArrayBuffer (lock-free Atomics) si crossOriginIsolated, avec repli automatique
// sur postMessage Transferable ArrayBuffer (compatible GitHub Pages, WAMP & APK Capacitor).

import type { WorkerBallisticResult } from './types.ts';

const MAX_UNITS = 128;
const MAX_OBSTACLES = 160;
const UNIT_STRIDE = 8;
const OBS_STRIDE = 3;
const OUT_STRIDE = 5;

export class PhysicsWorkerBridge {
  private worker: Worker | null = null;
  private ready = false;
  private wasmActive = false;
  private transport: 'SAB' | 'MSG' | 'SYNC' = 'SYNC';
  private seq = 0;
  private inFlight = false;
  private dispatchAccum = 0;

  private sab: SharedArrayBuffer | null = null;
  private sabMeta: Int32Array | null = null;
  private sabOut: Float32Array | null = null;

  private readonly unitScratch = new Float32Array(MAX_UNITS * UNIT_STRIDE);
  private readonly obstacleScratch = new Float32Array(MAX_OBSTACLES * OBS_STRIDE);
  private readonly resultsById = new Map<number, WorkerBallisticResult>();

  constructor(workerUrl = './dist/physics.worker.min.js', wasmUrl = './dist/ballistics_core.wasm') {
    if (typeof Worker === 'undefined' || typeof window === 'undefined') return;
    try {
      this.worker = new Worker(workerUrl, { type: 'module' });
      const canSab =
        typeof SharedArrayBuffer !== 'undefined' &&
        typeof Atomics !== 'undefined' &&
        Boolean((window as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated);

      if (canSab) {
        // 16 octets d'en-tête Atomics + MAX_UNITS * OUT_STRIDE * 4 octets
        this.sab = new SharedArrayBuffer(16 + MAX_UNITS * OUT_STRIDE * 4);
        this.sabMeta = new Int32Array(this.sab, 0, 4);
        this.sabOut = new Float32Array(this.sab, 16);
        this.transport = 'SAB';
      } else {
        this.transport = 'MSG';
      }

      this.worker.onmessage = (ev: MessageEvent) => this.handleWorkerMessage(ev.data);
      this.worker.onerror = () => {
        this.ready = false;
        this.wasmActive = false;
        this.transport = 'SYNC';
      };

      const resolvedWasmUrl = new URL(wasmUrl, window.location.href).href;
      this.worker.postMessage({
        type: 'init',
        wasmUrl: resolvedWasmUrl,
        sab: this.sab ?? undefined,
      });
    } catch {
      this.worker = null;
      this.transport = 'SYNC';
    }
  }

  private handleWorkerMessage(data: {
    type?: string;
    wasmActive?: boolean;
    transport?: 'SAB' | 'MSG';
    count?: number;
    buffer?: ArrayBuffer;
  }): void {
    if (!data) return;
    if (data.type === 'ready') {
      this.ready = true;
      this.wasmActive = Boolean(data.wasmActive);
      this.transport = data.transport || this.transport;
      return;
    }

    if (data.type === 'sab-ready' && this.sabOut && this.sabMeta) {
      const count = Atomics.load(this.sabMeta, 1);
      this.ingestPackedResults(this.sabOut, count);
      this.inFlight = false;
      return;
    }

    if (data.type === 'result' && data.buffer) {
      const view = new Float32Array(data.buffer);
      this.ingestPackedResults(view, data.count || 0);
      this.inFlight = false;
    }
  }

  private ingestPackedResults(view: Float32Array, count: number): void {
    this.resultsById.clear();
    const n = Math.min(count, Math.floor(view.length / OUT_STRIDE));
    for (let i = 0; i < n; i++) {
      const off = i * OUT_STRIDE;
      const enemyId = Math.round(view[off]);
      this.resultsById.set(enemyId, {
        enemyId,
        leadX: view[off + 1],
        leadZ: view[off + 2],
        hasLos: view[off + 3] > 0.5,
        threatScore: view[off + 4],
      });
    }
  }

  public getStatus(): { ready: boolean; wasmActive: boolean; transport: 'SAB' | 'MSG' | 'SYNC' } {
    return { ready: this.ready, wasmActive: this.wasmActive, transport: this.transport };
  }

  public getPrediction(enemyId: number): WorkerBallisticResult | undefined {
    return this.resultsById.get(enemyId);
  }

  public getTopThreatId(): number | null {
    let bestId: number | null = null;
    let bestScore = -1;
    for (const r of this.resultsById.values()) {
      if (r.threatScore > bestScore) {
        bestScore = r.threatScore;
        bestId = r.enemyId;
      }
    }
    return bestId;
  }

  /**
   * Synchronise l'état tactique vers le Web Worker WASM à 30 Hz (zéro blocage sur le thread de rendu).
   */
  public syncIfDue(
    dt: number,
    packUnits: (dst: Float32Array) => number,
    packObstacles: (dst: Float32Array) => number,
    ctx: { allyX: number; allyZ: number; aimX: number; aimZ: number; tof: number; assist: number }
  ): void {
    if (!this.worker || !this.ready || this.inFlight) return;
    this.dispatchAccum += dt;
    if (this.dispatchAccum < 0.033) return;
    this.dispatchAccum = 0;

    const unitCount = Math.min(MAX_UNITS, packUnits(this.unitScratch));
    if (unitCount === 0) {
      this.resultsById.clear();
      return;
    }
    const obstacleCount = Math.min(MAX_OBSTACLES, packObstacles(this.obstacleScratch));

    const unitsCopy = this.unitScratch.slice(0, unitCount * UNIT_STRIDE);
    const obsCopy = this.obstacleScratch.slice(0, obstacleCount * OBS_STRIDE);
    this.inFlight = true;
    this.seq++;

    this.worker.postMessage(
      {
        type: 'step',
        seq: this.seq,
        unitCount,
        obstacleCount,
        units: unitsCopy,
        obstacles: obsCopy,
        allyX: ctx.allyX,
        allyZ: ctx.allyZ,
        aimX: ctx.aimX,
        aimZ: ctx.aimZ,
        tof: ctx.tof,
        assist: ctx.assist,
      },
      [unitsCopy.buffer, obsCopy.buffer]
    );
  }

  public dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
  }
}
