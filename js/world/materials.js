// SPECTRE-130 — Matériaux et helpers géométriques partagés du monde 3D.
// Extrait de js/world.js : utilisés par world.js, terrain.js, props.js, living.js et les biomes.

import * as THREE from '../../assets/vendor/three.module.js';

export function makeThermalMaterial(heat, extra = {}) {
  const v = Math.max(0, Math.min(1, heat));
  const col = new THREE.Color(v, v, v);
  const em = new THREE.Color(v * 0.34, v * 0.34, v * 0.34);
  const { roughness = 0.78, metalness = 0.08, envMapIntensity = 0.95, ...rest } = extra;
  const mat = new THREE.MeshStandardMaterial({
    color: col,
    emissive: em,
    roughness,
    metalness,
    envMapIntensity,
    ...rest,
  });
  mat.userData.flirColor = col.clone();
  mat.userData.flirEmissive = em.clone();
  mat.userData.dayRoughness = roughness;
  mat.userData.dayMetalness = metalness;
  mat.userData.dayEnvIntensity = envMapIntensity;
  return mat;
}

export function makeHotMaterial(heat = 0.98, extra = {}) {
  const v = Math.max(0, Math.min(1, heat));
  const col = new THREE.Color(v, v, v);
  const mat = new THREE.MeshBasicMaterial({
    color: col,
    ...extra,
  });
  mat.userData.flirColor = col.clone();
  return mat;
}

export function tagDayStyle(mat, dayColorHex, dayEmissiveHex = 0x000000, flirMap = null, dayMap = null) {
  mat.userData.dayColor = new THREE.Color(dayColorHex);
  mat.userData.dayEmissive = new THREE.Color(dayEmissiveHex);
  if (flirMap && dayMap) {
    mat.userData.flirMap = flirMap;
    mat.userData.dayMap = dayMap;
  }
  return mat;
}

export function createRng(seed = 13077) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function enableShadows(root, cast = true, receive = true) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
  return root;
}

export function buildMergedBoxesGeometry(specs) {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const uPos = unit.attributes.position.array;
  const uNorm = unit.attributes.normal.array;
  const uUv = unit.attributes.uv.array;
  const uIdx = unit.index.array;
  const vCount = uPos.length / 3;
  const iCount = uIdx.length;

  const positions = new Float32Array(specs.length * uPos.length);
  const normals = new Float32Array(specs.length * uNorm.length);
  const uvs = new Float32Array(specs.length * uUv.length);
  const indices = new Uint32Array(specs.length * iCount);

  for (let b = 0; b < specs.length; b++) {
    const [cx, cy, cz, w, h, d] = specs[b];
    const vOff = b * vCount;
    const pOff = b * uPos.length;
    for (let i = 0; i < uPos.length; i += 3) {
      positions[pOff + i] = uPos[i] * w + cx;
      positions[pOff + i + 1] = uPos[i + 1] * h + cy;
      positions[pOff + i + 2] = uPos[i + 2] * d + cz;
      normals[pOff + i] = uNorm[i];
      normals[pOff + i + 1] = uNorm[i + 1];
      normals[pOff + i + 2] = uNorm[i + 2];
    }
    uvs.set(uUv, b * uUv.length);
    const idxOff = b * iCount;
    for (let i = 0; i < iCount; i++) {
      indices[idxOff + i] = uIdx[i] + vOff;
    }
  }
  unit.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export function ridgeHeightNoise(x, z) {
  const n1 = Math.sin(x * 0.0068 + 0.7) * Math.cos(z * 0.0062 - 0.4);
  const n2 = Math.sin((x + z) * 0.0125 + 1.4) * 0.52;
  const n3 = Math.cos((x * 0.8 - z * 1.1) * 0.024) * 0.26;
  const n4 = Math.sin(x * 0.048 - z * 0.041) * 0.11;
  const raw = n1 + n2 + n3 + n4;
  return Math.max(0, 1.0 - Math.abs(raw * 0.62)) * 0.75 + (raw * 0.5 + 0.5) * 0.25;
}

export function duneHeightNoise(x, z) {
  const wave1 = Math.sin(x * 0.0095 + z * 0.0042 + Math.sin(z * 0.006) * 1.8) * 0.5 + 0.5;
  const wave2 = Math.cos(z * 0.0085 - x * 0.0038 + 0.8) * 0.5 + 0.5;
  const ripple = Math.sin((x - z) * 0.019) * 0.12 + 0.12;
  return Math.pow(wave1 * 0.65 + wave2 * 0.35, 1.35) + ripple;
}

/**
 * Crêtes ridgées : 1 = ligne de crête, 0 = fond de vallée.
 * Contrairement à `ridgeHeightNoise` (une seule ondulation large), trois octaves
 * donnent des crêtes franches et des vallées encaissées — indispensable pour que
 * le massif se lise comme une chaîne de montagnes et non comme un mur d'enceinte.
 */
export function ridgedCrest(x, z) {
  const oct = (fx, fz, ph) => {
    const v =
      Math.sin(x * fx + ph) * Math.cos(z * fz - ph * 0.7) +
      0.55 * Math.sin((x * 0.62 - z * 0.79) * fx * 1.7 + ph * 1.3);
    return 1 - Math.abs(v * 0.62);
  };
  const a = oct(0.0064, 0.0059, 0.7);
  const b = oct(0.0148, 0.0136, 2.1);
  const c = oct(0.0331, 0.0305, 4.3);
  const r = a * 0.6 + b * 0.27 + c * 0.13;
  return Math.max(0, Math.min(1, r * r * 1.25));
}

/**
 * Éperons : crêtes étroites et orientées qui descendent du massif vers la plaine.
 * C'est ce qui casse la silhouette « bol » du relief radial.
 */
export function spurRidge(x, z) {
  const a = Math.sin((x * 0.9 + z * 0.42) * 0.011 + 1.1);
  const b = Math.sin((x * 0.35 - z * 0.94) * 0.019 - 0.6);
  const ridge = 1 - Math.abs(a * 0.6 + b * 0.4);
  return Math.pow(Math.max(0, ridge), 2.2);
}
