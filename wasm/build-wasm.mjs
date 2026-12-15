// wasm/build-wasm.mjs — Compilateur WebAssembly 1.0 autonome pour DIAMBAR-130 v3.0
// Produit un binaire `dist/ballistics_core.wasm` 100 % conforme à la spec WebAssembly 1.0
// (mêmes signatures exactes que `wasm/ballistics_core/src/lib.rs`), validé via WebAssembly.validate().

import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const TYPE_I32 = 0x7f;
const TYPE_F32 = 0x7d;

// Opcodes WebAssembly 1.0
const OP = {
  IF: 0x04,
  ELSE: 0x05,
  END: 0x0b,
  RETURN: 0x0f,
  LOCAL_GET: 0x20,
  LOCAL_SET: 0x21,
  LOCAL_TEE: 0x22,
  I32_CONST: 0x41,
  F32_CONST: 0x43,
  F32_LT: 0x5d,
  F32_GT: 0x5e,
  F32_LE: 0x5f,
  F32_ADD: 0x92,
  F32_SUB: 0x93,
  F32_MUL: 0x94,
  F32_DIV: 0x95,
  F32_MIN: 0x96,
  F32_MAX: 0x97,
};

function uleb(value) {
  const out = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return out;
}

function sleb(value) {
  const out = [];
  let v = value | 0;
  let more = true;
  while (more) {
    let byte = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (byte & 0x40) === 0) || (v === -1 && (byte & 0x40) !== 0)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
  return out;
}

function f32Bytes(val) {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, val, true);
  return Array.from(new Uint8Array(buf));
}

function encodeString(str) {
  const bytes = Array.from(Buffer.from(str, 'utf8'));
  return [...uleb(bytes.length), ...bytes];
}

function section(id, payload) {
  return [id, ...uleb(payload.length), ...payload];
}

function encodeVec(items) {
  return [...uleb(items.length), ...items.flat()];
}

function encodeFuncType(params, results) {
  return [0x60, ...uleb(params.length), ...params, ...uleb(results.length), ...results];
}

function encodeBody(localDecls, expr) {
  const localsBytes = encodeVec(localDecls.map(([count, type]) => [...uleb(count), type]));
  const body = [...localsBytes, ...expr, OP.END];
  return [...uleb(body.length), ...body];
}

export function buildBallisticsWasmBytes() {
  // Types de fonctions :
  // 0: (f32, f32, f32, f32) -> f32        (compute_lead_x, compute_lead_z)
  // 1: (f32, f32, f32, f32, f32, f32, f32) -> i32  (check_los_clear)
  // 2: (f32, f32) -> f32                  (blast_falloff, acoustic_cutoff_hz)
  // 3: (f32, f32, f32) -> f32             (ballistic_drag_vz)
  const types = [
    encodeFuncType([TYPE_F32, TYPE_F32, TYPE_F32, TYPE_F32], [TYPE_F32]),
    encodeFuncType([TYPE_F32, TYPE_F32, TYPE_F32, TYPE_F32, TYPE_F32, TYPE_F32, TYPE_F32], [TYPE_I32]),
    encodeFuncType([TYPE_F32, TYPE_F32], [TYPE_F32]),
    encodeFuncType([TYPE_F32, TYPE_F32, TYPE_F32], [TYPE_F32]),
  ];

  const funcTypeIndices = [0, 0, 1, 2, 2, 3];
  const exportNames = [
    'compute_lead_x',
    'compute_lead_z',
    'check_los_clear',
    'blast_falloff',
    'acoustic_cutoff_hz',
    'ballistic_drag_vz',
  ];

  // 0 & 1 : compute_lead_x / compute_lead_z : p0 + p1 * p2 * p3
  const bodyLead = encodeBody([], [
    OP.LOCAL_GET, 0,
    OP.LOCAL_GET, 1,
    OP.LOCAL_GET, 2,
    OP.F32_MUL,
    OP.LOCAL_GET, 3,
    OP.F32_MUL,
    OP.F32_ADD,
  ]);

  // 2 : check_los_clear(ax=0, az=1, bx=2, bz=3, ox=4, oz=5, orad=6) -> i32
  // locals: 7=abx, 8=abz, 9=lenSq, 10=t, 11=dx, 12=dz
  const bodyLos = encodeBody([[6, TYPE_F32]], [
    // abx = bx - ax
    OP.LOCAL_GET, 2, OP.LOCAL_GET, 0, OP.F32_SUB, OP.LOCAL_SET, 7,
    // abz = bz - az
    OP.LOCAL_GET, 3, OP.LOCAL_GET, 1, OP.F32_SUB, OP.LOCAL_SET, 8,
    // lenSq = abx*abx + abz*abz
    OP.LOCAL_GET, 7, OP.LOCAL_GET, 7, OP.F32_MUL,
    OP.LOCAL_GET, 8, OP.LOCAL_GET, 8, OP.F32_MUL,
    OP.F32_ADD, OP.LOCAL_TEE, 9,
    OP.F32_CONST, ...f32Bytes(0.0001),
    OP.F32_LT,
    OP.IF, 0x40,
      OP.I32_CONST, ...sleb(1),
      OP.RETURN,
    OP.END,
    // t = clamp(((ox - ax)*abx + (oz - az)*abz) / lenSq, 0.0, 1.0)
    OP.LOCAL_GET, 4, OP.LOCAL_GET, 0, OP.F32_SUB, OP.LOCAL_GET, 7, OP.F32_MUL,
    OP.LOCAL_GET, 5, OP.LOCAL_GET, 1, OP.F32_SUB, OP.LOCAL_GET, 8, OP.F32_MUL,
    OP.F32_ADD,
    OP.LOCAL_GET, 9, OP.F32_DIV,
    OP.F32_CONST, ...f32Bytes(0.0), OP.F32_MAX,
    OP.F32_CONST, ...f32Bytes(1.0), OP.F32_MIN,
    OP.LOCAL_SET, 10,
    // dx = ox - (ax + abx * t)
    OP.LOCAL_GET, 4,
    OP.LOCAL_GET, 0, OP.LOCAL_GET, 7, OP.LOCAL_GET, 10, OP.F32_MUL, OP.F32_ADD,
    OP.F32_SUB, OP.LOCAL_SET, 11,
    // dz = oz - (az + abz * t)
    OP.LOCAL_GET, 5,
    OP.LOCAL_GET, 1, OP.LOCAL_GET, 8, OP.LOCAL_GET, 10, OP.F32_MUL, OP.F32_ADD,
    OP.F32_SUB, OP.LOCAL_SET, 12,
    // return (dx*dx + dz*dz < orad*orad) ? 0 : 1
    OP.LOCAL_GET, 11, OP.LOCAL_GET, 11, OP.F32_MUL,
    OP.LOCAL_GET, 12, OP.LOCAL_GET, 12, OP.F32_MUL,
    OP.F32_ADD,
    OP.LOCAL_GET, 6, OP.LOCAL_GET, 6, OP.F32_MUL,
    OP.F32_LT,
    OP.IF, TYPE_I32,
      OP.I32_CONST, ...sleb(0),
    OP.ELSE,
      OP.I32_CONST, ...sleb(1),
    OP.END,
  ]);

  // 3 : blast_falloff(dist=0, effRadius=1) -> clamp(1.0 - (dist / (effRadius + 1.5)) * 0.58, 0.38, 1.0)
  const bodyBlast = encodeBody([], [
    OP.F32_CONST, ...f32Bytes(1.0),
    OP.LOCAL_GET, 0,
    OP.LOCAL_GET, 1, OP.F32_CONST, ...f32Bytes(1.5), OP.F32_ADD,
    OP.F32_CONST, ...f32Bytes(0.001), OP.F32_MAX,
    OP.F32_DIV,
    OP.F32_CONST, ...f32Bytes(0.58), OP.F32_MUL,
    OP.F32_SUB,
    OP.F32_CONST, ...f32Bytes(0.38), OP.F32_MAX,
    OP.F32_CONST, ...f32Bytes(1.0), OP.F32_MIN,
  ]);

  // 4 : acoustic_cutoff_hz(slantRangeM=0, zoomFactor=1) -> clamp(12500 - slantRangeM*1.4 + zoomFactor*1600, 3200, 14000)
  const bodyAcoustic = encodeBody([], [
    OP.F32_CONST, ...f32Bytes(12500.0),
    OP.LOCAL_GET, 0, OP.F32_CONST, ...f32Bytes(1.4), OP.F32_MUL,
    OP.F32_SUB,
    OP.LOCAL_GET, 1, OP.F32_CONST, ...f32Bytes(1600.0), OP.F32_MUL,
    OP.F32_ADD,
    OP.F32_CONST, ...f32Bytes(3200.0), OP.F32_MAX,
    OP.F32_CONST, ...f32Bytes(14000.0), OP.F32_MIN,
  ]);

  // 5 : ballistic_drag_vz(vz=0, dragK=1, dt=2) -> vz * max(0.0, 1.0 - dragK * dt)
  const bodyDrag = encodeBody([], [
    OP.LOCAL_GET, 0,
    OP.F32_CONST, ...f32Bytes(1.0),
    OP.LOCAL_GET, 1, OP.LOCAL_GET, 2, OP.F32_MUL,
    OP.F32_SUB,
    OP.F32_CONST, ...f32Bytes(0.0), OP.F32_MAX,
    OP.F32_MUL,
  ]);

  const exportsPayload = encodeVec(
    exportNames.map((name, idx) => [...encodeString(name), 0x00, ...uleb(idx)])
  );

  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, // magic "\0asm"
    0x01, 0x00, 0x00, 0x00, // version 1
    ...section(1, encodeVec(types)),
    ...section(3, encodeVec(funcTypeIndices.map((t) => uleb(t)))),
    ...section(7, exportsPayload),
    ...section(10, encodeVec([bodyLead, bodyLead, bodyLos, bodyBlast, bodyAcoustic, bodyDrag])),
  ]);

  if (!WebAssembly.validate(bytes)) {
    throw new Error('Échec de validation du binaire WebAssembly ballistics_core.wasm');
  }
  return bytes;
}

export async function emitBallisticsWasm(outPath = path.join(rootDir, 'dist', 'ballistics_core.wasm')) {
  const bytes = buildBallisticsWasmBytes();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, bytes);
  return { outPath, byteLength: bytes.byteLength };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = await emitBallisticsWasm();
  console.log(`  dist/ballistics_core.wasm  ${res.byteLength} octets (validé WebAssembly 1.0)`);
}
