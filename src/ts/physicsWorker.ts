// DIAMBAR-130 v3.0 — Web Worker Dédié (Noyau WebAssembly Balistique + Ligne de Vue LOS + Score Menace)
// Exécute les calculs hors du thread UI pour ne jamais figer l'interface tactique ni le rendu 60 FPS.

import type { WasmKernelExports } from './types.ts';

interface InitMessage {
  type: 'init';
  wasmUrl: string;
  sab?: SharedArrayBuffer;
}

interface StepMessage {
  type: 'step';
  seq: number;
  unitCount: number;
  obstacleCount: number;
  units: Float32Array;
  obstacles: Float32Array;
  allyX: number;
  allyZ: number;
  aimX: number;
  aimZ: number;
  tof: number;
  assist: number;
}

type WorkerInMessage = InitMessage | StepMessage;

const UNIT_STRIDE = 8; // [id, x, z, vx, vz, hpRatio, isVehicle, prioWeight]
const OBS_STRIDE = 3;  // [x, z, radius]
const OUT_STRIDE = 5;  // [id, leadX, leadZ, hasLos, threatScore]

// Repli mathématique pur si le navigateur interdit l'instanciation WASM
const jsFallbackKernel: WasmKernelExports = {
  compute_lead_x: (ex, evx, tof, assist) => ex + evx * tof * assist,
  compute_lead_z: (ez, evz, tof, assist) => ez + evz * tof * assist,
  check_los_clear: (ax, az, bx, bz, ox, oz, orad) => {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 0.0001) return 1;
    let t = ((ox - ax) * abx + (oz - az) * abz) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const dx = ox - (ax + abx * t);
    const dz = oz - (az + abz * t);
    return dx * dx + dz * dz < orad * orad ? 0 : 1;
  },
  blast_falloff: (dist, eff) => Math.max(0.38, Math.min(1, 1 - (dist / Math.max(0.001, eff + 1.5)) * 0.58)),
  acoustic_cutoff_hz: (rangeM, zoom) => Math.max(3200, Math.min(14000, 12500 - rangeM * 1.4 + zoom * 1600)),
  ballistic_drag_vz: (vz, dragK, dt) => vz * Math.max(0, 1 - dragK * dt),
};

let kernel: WasmKernelExports = jsFallbackKernel;
let wasmActive = false;
let sharedOut: Float32Array | null = null;
let sharedMeta: Int32Array | null = null;

async function initWasm(wasmUrl: string): Promise<void> {
  try {
    const res = await fetch(wasmUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const exp = instance.exports as unknown as Partial<WasmKernelExports>;
    if (
      typeof exp.compute_lead_x === 'function' &&
      typeof exp.compute_lead_z === 'function' &&
      typeof exp.check_los_clear === 'function'
    ) {
      kernel = exp as WasmKernelExports;
      wasmActive = true;
    }
  } catch {
    kernel = jsFallbackKernel;
    wasmActive = false;
  }
}

function evaluateUnits(msg: StepMessage): Float32Array {
  const count = msg.unitCount;
  const out = new Float32Array(count * OUT_STRIDE);

  for (let i = 0; i < count; i++) {
    const uOff = i * UNIT_STRIDE;
    const id = msg.units[uOff];
    const ux = msg.units[uOff + 1];
    const uz = msg.units[uOff + 2];
    const vx = msg.units[uOff + 3];
    const vz = msg.units[uOff + 4];
    const hpRatio = msg.units[uOff + 5];
    const prio = msg.units[uOff + 7];

    const leadX = kernel.compute_lead_x(ux, vx, msg.tof, msg.assist);
    const leadZ = kernel.compute_lead_z(uz, vz, msg.tof, msg.assist);

    // Ligne de vue (LOS) entre l'unité ennemie et l'objectif allié à travers les bâtiments/obstacles
    let losClear = 1;
    for (let o = 0; o < msg.obstacleCount; o++) {
      const oOff = o * OBS_STRIDE;
      const ox = msg.obstacles[oOff];
      const oz = msg.obstacles[oOff + 1];
      const orad = msg.obstacles[oOff + 2];
      if (kernel.check_los_clear(ux, uz, msg.allyX, msg.allyZ, ox, oz, orad) === 0) {
        losClear = 0;
        break;
      }
    }

    const distAlly = Math.hypot(ux - msg.allyX, uz - msg.allyZ);
    const distAim = Math.hypot(ux - msg.aimX, uz - msg.aimZ);
    const threatScore =
      prio +
      (distAlly < 120 ? 35 : Math.max(0, 22 - distAlly * 0.06)) +
      (losClear ? 14 : 0) +
      (distAim < 75 ? 10 : 0) +
      (1 - hpRatio) * 8;

    const outOff = i * OUT_STRIDE;
    out[outOff] = id;
    out[outOff + 1] = leadX;
    out[outOff + 2] = leadZ;
    out[outOff + 3] = losClear;
    out[outOff + 4] = threatScore;
  }

  return out;
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

workerScope.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'init') {
    if (data.sab && typeof SharedArrayBuffer !== 'undefined') {
      sharedMeta = new Int32Array(data.sab, 0, 4);
      sharedOut = new Float32Array(data.sab, 16);
    }
    await initWasm(data.wasmUrl);
    workerScope.postMessage({
      type: 'ready',
      wasmActive,
      transport: sharedOut ? 'SAB' : 'MSG',
    });
    return;
  }

  if (data.type === 'step') {
    const result = evaluateUnits(data);
    if (sharedOut && sharedMeta && result.length <= sharedOut.length) {
      sharedOut.set(result);
      Atomics.store(sharedMeta, 0, data.seq);
      Atomics.store(sharedMeta, 1, data.unitCount);
      workerScope.postMessage({ type: 'sab-ready', seq: data.seq, count: data.unitCount });
    } else {
      workerScope.postMessage(
        { type: 'result', seq: data.seq, count: data.unitCount, buffer: result.buffer },
        [result.buffer]
      );
    }
  }
};
