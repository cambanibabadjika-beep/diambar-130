// SPECTRE-130 (DIAMBAR-130 · Forces Armées Sénégalaises) — Fabrique de textures HD multi-biomes (FLIR + Effet Jour)
// Optimisée 60 FPS : 4 textures satellites de biomes (Sahel, Casamance verte, Ferlo désert, Côte Dakar),
// océan Atlantique animé, 3 façades architecturales variées, toits rouges/terrasses et shader terrain accéléré 4x.

import * as THREE from '../assets/vendor/three.module.js';

function createRng(seed = 13077) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ==================== 1. TEXTURES THERMIQUES FLIR ====================

export function createThermalGroundTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(40105);

  ctx.fillStyle = '#242424';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 35 + rand() * 130;
    const shade = 16 + Math.floor(rand() * 34);
    const grad = ctx.createRadialGradient(x, y, 3, x, y, r);
    grad.addColorStop(0, `rgba(${shade},${shade},${shade},0.46)`);
    grad.addColorStop(1, 'rgba(36,36,36,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 110; i++) {
    const x = rand() * (size - 90);
    const y = rand() * (size - 90);
    const w = 26 + rand() * 92;
    const h = 22 + rand() * 78;
    const irrigated = rand() < 0.38;
    const shade = irrigated ? 16 + Math.floor(rand() * 12) : 30 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.56)`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(72,72,72,0.46)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);

    if (rand() < 0.65) {
      ctx.strokeStyle = `rgba(${shade + 10},${shade + 10},${shade + 10},0.30)`;
      ctx.lineWidth = 1;
      for (let s = 4; s < h - 2; s += 5) {
        ctx.beginPath(); ctx.moveTo(x + 1, y + s); ctx.lineTo(x + w - 1, y + s); ctx.stroke();
      }
    }
  }

  for (let w = 0; w < 12; w++) {
    ctx.beginPath();
    let wx = rand() * size;
    let wy = 0;
    ctx.moveTo(wx, wy);
    for (let step = 0; step < 16; step++) {
      wx += (rand() - 0.5) * 75;
      wy += size / 16;
      ctx.lineTo(wx, wy);
    }
    ctx.strokeStyle = 'rgba(12,12,12,0.52)';
    ctx.lineWidth = 5 + rand() * 8;
    ctx.stroke();
  }

  for (let i = 0; i < 12000; i++) {
    const v = 14 + Math.floor(rand() * 52);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7.5, 7.5);
  tex.anisotropy = 4;
  return tex;
}

export function createAsphaltTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(9102);

  ctx.fillStyle = '#5a5a5a';
  ctx.fillRect(0, 0, size, size);

  for (const cx of [size * 0.27, size * 0.73]) {
    const g = ctx.createLinearGradient(cx - 58, 0, cx + 58, 0);
    g.addColorStop(0, 'rgba(70,70,70,0)');
    g.addColorStop(0.5, 'rgba(34,34,34,0.35)');
    g.addColorStop(1, 'rgba(70,70,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 58, 0, 116, size);
  }

  ctx.fillStyle = 'rgba(155,155,155,0.45)';
  ctx.fillRect(18, 0, 7, size);
  ctx.fillRect(size - 25, 0, 7, size);

  for (let i = 0; i < 5500; i++) {
    const v = 52 + Math.floor(rand() * 68);
    ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createRunwayTexture() {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = createRng(7741);

  ctx.fillStyle = '#626262';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(28,28,28,0.42)';
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }

  ctx.fillStyle = 'rgba(220,220,220,0.78)';
  ctx.fillRect(24, 10, 10, h - 20);
  ctx.fillRect(w - 34, 10, 10, h - 20);

  for (const baseY of [26, h - 98]) {
    for (let i = 0; i < 8; i++) {
      if (i === 3 || i === 4) continue;
      ctx.fillRect(54 + i * 52, baseY, 26, 72);
    }
  }

  ctx.save();
  ctx.fillStyle = 'rgba(232,232,232,0.85)';
  ctx.font = 'bold 68px "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('27', w / 2, 146);
  ctx.translate(w / 2, h - 146);
  ctx.rotate(Math.PI);
  ctx.fillText('09', 0, 0);
  ctx.restore();

  ctx.fillStyle = 'rgba(225,225,225,0.78)';
  for (const py of [215, h - 275]) {
    ctx.fillRect(88, py, 46, 60);
    ctx.fillRect(w - 134, py, 46, 60);
  }
  for (let y = 210; y < h - 220; y += 54) {
    ctx.fillRect(w / 2 - 5, y, 10, 28);
  }

  for (const tzY of [255, h - 255]) {
    for (let i = 0; i < 36; i++) {
      const sx = w / 2 + (rand() - 0.5) * 145;
      const sy = tzY + (rand() - 0.5) * 140;
      const len = 35 + rand() * 85;
      const grad = ctx.createLinearGradient(sx, sy - len / 2, sx, sy + len / 2);
      grad.addColorStop(0, 'rgba(18,18,18,0)');
      grad.addColorStop(0.5, 'rgba(18,18,18,0.48)');
      grad.addColorStop(1, 'rgba(18,18,18,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - 4, sy - len / 2, 8, len);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function createConcreteSlabTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(5521);

  ctx.fillStyle = '#686868';
  ctx.fillRect(0, 0, size, size);

  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const v = 88 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }

  ctx.strokeStyle = 'rgba(25,25,25,0.62)';
  ctx.lineWidth = 2.2;
  for (let k = 0; k <= size; k += step) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createBuildingWallTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(3308);

  ctx.fillStyle = '#7c7c7c';
  ctx.fillRect(0, 0, size, size);

  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    const tone = 112 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    ctx.fillRect(0, y, size, 128);
    ctx.fillStyle = 'rgba(42,42,42,0.55)';
    ctx.fillRect(0, y, size, 12);

    for (let col = 0; col < 6; col++) {
      const wx = 18 + col * 82;
      const wy = y + 32;
      ctx.fillStyle = 'rgba(45,45,45,0.72)';
      ctx.fillRect(wx - 4, wy - 4, 54, 70);
      ctx.fillStyle = rand() < 0.36 ? 'rgb(192,192,192)' : 'rgb(44,44,44)';
      ctx.fillRect(wx, wy, 46, 62);
      ctx.fillStyle = 'rgba(72,72,72,0.85)';
      ctx.fillRect(wx + 21, wy, 4, 62);
      ctx.fillRect(wx, wy + 30, 46, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createBuildingRoofTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(6184);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 64) {
    const shade = 114 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, 0, 62, size);
  }

  ctx.fillStyle = 'rgba(42,42,42,0.78)';
  ctx.fillRect(72, 72, 110, 68);
  ctx.strokeStyle = 'rgba(185,185,185,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, 110, 68);
  ctx.fillStyle = 'rgba(165,165,165,0.65)';
  ctx.fillRect(280, 90, 140, 22);
  ctx.fillRect(280, 90, 22, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function createCorrugatedMetalTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#848484';
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 12) {
    ctx.fillStyle = 'rgba(210,210,210,0.34)';
    ctx.fillRect(x, 0, 5, size);
    ctx.fillStyle = 'rgba(30,30,30,0.38)';
    ctx.fillRect(x + 6, 0, 5, size);
  }
  ctx.fillStyle = 'rgba(24,24,24,0.58)';
  for (let y = 0; y < size; y += 128) ctx.fillRect(0, y, size, 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createRiverTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(2199);

  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 180; i++) {
    const v = 18 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgba(${v},${v},${v},0.52)`;
    ctx.fillRect(rand() * size, rand() * size, 2.5, 16 + rand() * 54);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  return tex;
}

export function createDamFoamTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(6654);

  ctx.fillStyle = '#242424';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 200; i++) {
    const v = 90 + Math.floor(rand() * 125);
    ctx.fillStyle = `rgba(${v},${v},${v},0.46)`;
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 7, 14 + rand() * 60);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createLampPoolTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(225,225,225,0.46)');
  g.addColorStop(0.5, 'rgba(145,145,145,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function createSmokePuffTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(215,215,215,0.72)');
  g.addColorStop(0.45, 'rgba(155,155,155,0.36)');
  g.addColorStop(1, 'rgba(80,80,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

// ==================== 2. TEXTURES COULEUR EFFET JOUR PAR BIOME DU SÉNÉGAL ====================

/**
 * Génère une texture satellite Jour dédiée à chaque biome sénégalais :
 * - 'sahel' (Falémé / Kédougou) : latérite ocre-rouge, savane dorée, champs irrigués
 * - 'casamance' : forêt verte tropicale luxuriante, rizières émeraude, sols humides
 * - 'ferlo' : dunes sahéliennes dorées, sable clair ondulé, steppes arides
 * - 'dakar' : littoral ocre/grès, parcelles urbaines, sable côtier & jardins
 */
export function createDayGroundTexture(biome = 'sahel') {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const seedMap = { sahel: 40105, casamance: 55109, ferlo: 77103, dakar: 90101 };
  const rand = createRng(seedMap[biome] || 40105);

  const configs = {
    sahel: {
      base: '#a6855c',
      patches: [[176, 134, 88], [156, 102, 66], [112, 132, 70], [138, 118, 86]],
      fieldCount: 110,
      greenProb: 0.45,
      greenRGB: [68, 112, 48],
      dryRGB: [168, 136, 82],
      earthRGB: [152, 96, 62],
    },
    casamance: {
      base: '#6d9450',
      patches: [[96, 134, 66], [116, 150, 78], [136, 158, 90], [118, 124, 78]],
      fieldCount: 120,
      greenProb: 0.82,
      greenRGB: [78, 124, 58],
      dryRGB: [138, 156, 84],
      earthRGB: [132, 110, 74],
    },
    ferlo: {
      base: '#d4b37c',
      patches: [[224, 192, 136], [206, 166, 108], [192, 146, 94], [168, 148, 98]],
      fieldCount: 42,
      greenProb: 0.14,
      greenRGB: [96, 122, 62],
      dryRGB: [216, 182, 126],
      earthRGB: [188, 140, 88],
    },
    dakar: {
      base: '#b89f78',
      patches: [[188, 162, 122], [164, 144, 116], [116, 136, 82], [176, 132, 94]],
      fieldCount: 95,
      greenProb: 0.34,
      greenRGB: [72, 116, 56],
      dryRGB: [176, 158, 126],
      earthRGB: [158, 134, 108],
    },
  };
  const cfg = configs[biome] || configs.sahel;

  ctx.fillStyle = cfg.base;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 40 + rand() * 140;
    const [cr, cg, cb] = cfg.patches[Math.floor(rand() * cfg.patches.length)];
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
    grad.addColorStop(0, `rgba(${cr},${cg},${cb},0.54)`);
    grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ondulations de dunes sahéliennes prononcées pour le Ferlo
  if (biome === 'ferlo') {
    for (let y = 0; y < size; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 48) {
        ctx.lineTo(x, y + Math.sin(x * 0.015 + y * 0.02) * 14);
      }
      ctx.strokeStyle = 'rgba(164,124,74,0.28)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(242,218,170,0.22)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  for (let i = 0; i < cfg.fieldCount; i++) {
    const x = rand() * (size - 90) + 45;
    const y = rand() * (size - 90) + 45;
    const w = 28 + rand() * 96;
    const h = 24 + rand() * 82;
    // Parcelles tournées : alignées sur la grille UV, elles dessinaient une trame
    // parfaitement orthogonale qui se repérait de loin.
    const rot = (rand() - 0.5) * 0.95;
    const roll = rand();
    const baseRgb = roll < cfg.greenProb ? cfg.greenRGB : roll < 0.8 ? cfg.dryRGB : cfg.earthRGB;
    const jitter = Math.floor((rand() - 0.5) * 26);
    const r = Math.max(20, Math.min(245, baseRgb[0] + jitter));
    const g = Math.max(20, Math.min(245, baseRgb[1] + jitter));
    const b = Math.max(20, Math.min(245, baseRgb[2] + jitter));

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    ctx.fillStyle = `rgba(${r},${g},${b},0.52)`;
    ctx.fillRect(-w / 2, -h / 2, w, h);

    // Plus de strokeRect : un contour de 1,5 px sur chaque parcelle produit une
    // grille régulière très lisible à distance. Les lignes de culture suffisent.
    if (rand() < 0.62) {
      ctx.strokeStyle = `rgba(${Math.max(0, r - 20)},${Math.max(0, g - 18)},${Math.max(0, b - 14)},0.20)`;
      ctx.lineWidth = 1;
      for (let s = -h / 2 + 4; s < h / 2 - 2; s += 5) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 1, s);
        ctx.lineTo(w / 2 - 1, s);
        ctx.stroke();
      }
    } else if (biome === 'casamance' || rand() < 0.5) {
      ctx.fillStyle = 'rgba(32,68,26,0.52)';
      for (let gx = -w / 2 + 6; gx < w / 2 - 4; gx += 9) {
        for (let gy = -h / 2 + 6; gy < h / 2 - 4; gy += 9) {
          ctx.beginPath();
          ctx.arc(gx, gy, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    if (biome === 'casamance') {
      ctx.fillStyle = rand() < 0.72 ? 'rgba(36,78,28,0.34)' : 'rgba(112,138,62,0.30)';
    } else if (biome === 'ferlo') {
      ctx.fillStyle = rand() < 0.8 ? 'rgba(218,184,128,0.35)' : 'rgba(156,118,74,0.30)';
    } else {
      ctx.fillStyle = rand() < 0.65 ? 'rgba(148,118,82,0.32)' : 'rgba(66,96,46,0.30)';
    }
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7.5, 7.5);
  tex.anisotropy = 4;
  return tex;
}

export function createDayAsphaltTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(9102);

  ctx.fillStyle = '#3b3e42';
  ctx.fillRect(0, 0, size, size);

  for (const cx of [size * 0.27, size * 0.73]) {
    const g = ctx.createLinearGradient(cx - 56, 0, cx + 56, 0);
    g.addColorStop(0, 'rgba(40,42,46,0)');
    g.addColorStop(0.5, 'rgba(22,23,26,0.46)');
    g.addColorStop(1, 'rgba(40,42,46,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 56, 0, 112, size);
  }

  ctx.fillStyle = 'rgba(238,235,224,0.86)';
  ctx.fillRect(18, 0, 8, size);
  ctx.fillRect(size - 26, 0, 8, size);
  ctx.fillStyle = 'rgba(158,126,88,0.30)';
  ctx.fillRect(0, 0, 14, size);
  ctx.fillRect(size - 14, 0, 14, size);

  for (let i = 0; i < 5500; i++) {
    const v = 42 + Math.floor(rand() * 44);
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},0.40)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createDayRunwayTexture() {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = createRng(7741);

  ctx.fillStyle = '#5a5d60';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(34,36,38,0.46)';
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }

  ctx.fillStyle = '#f2efe6';
  ctx.fillRect(24, 10, 10, h - 20);
  ctx.fillRect(w - 34, 10, 10, h - 20);
  for (const baseY of [26, h - 98]) {
    for (let i = 0; i < 8; i++) {
      if (i === 3 || i === 4) continue;
      ctx.fillRect(54 + i * 52, baseY, 26, 72);
    }
  }

  ctx.save();
  ctx.fillStyle = '#f5f2e8';
  ctx.font = 'bold 68px "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('27', w / 2, 146);
  ctx.translate(w / 2, h - 146);
  ctx.rotate(Math.PI);
  ctx.fillText('09', 0, 0);
  ctx.restore();

  ctx.fillStyle = '#f2efe6';
  for (const py of [215, h - 275]) {
    ctx.fillRect(88, py, 46, 60);
    ctx.fillRect(w - 134, py, 46, 60);
  }
  ctx.fillStyle = '#f0cc54';
  for (let y = 210; y < h - 220; y += 54) ctx.fillRect(w / 2 - 5, y, 10, 28);

  for (const tzY of [255, h - 255]) {
    for (let i = 0; i < 36; i++) {
      const sx = w / 2 + (rand() - 0.5) * 145;
      const sy = tzY + (rand() - 0.5) * 140;
      const len = 35 + rand() * 85;
      const grad = ctx.createLinearGradient(sx, sy - len / 2, sx, sy + len / 2);
      grad.addColorStop(0, 'rgba(18,18,20,0)');
      grad.addColorStop(0.5, 'rgba(18,18,20,0.52)');
      grad.addColorStop(1, 'rgba(18,18,20,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - 4, sy - len / 2, 8, len);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function createDayConcreteTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(5521);

  ctx.fillStyle = '#9c9689';
  ctx.fillRect(0, 0, size, size);

  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const d = Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${144 + d},${138 + d},${126 + d})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }
  ctx.strokeStyle = 'rgba(65,60,52,0.52)';
  ctx.lineWidth = 2;
  for (let k = 0; k <= size; k += step) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 3 styles de façades architecturales sénégalaises :
 * - 'ochre' : crépi ocre sahélien avec volets bois
 * - 'dakar' : façade moderne blanche/crème dakaroise avec baies vitrées bleutées & balcons
 * - 'terracotta' : façade terre cuite / brique chaude
 */
export function createDayWallTexture(variant = 'ochre') {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(variant === 'dakar' ? 4412 : variant === 'terracotta' ? 5518 : 3308);

  const style =
    variant === 'dakar'
      ? { base: [228, 224, 214], band: 'rgba(138,144,150,0.55)', winA: '#2a4d68', winB: '#386280', trim: '#c2c8cc' }
      : variant === 'terracotta'
      ? { base: [194, 134, 98], band: 'rgba(122,74,50,0.55)', winA: '#262b30', winB: '#3b3228', trim: '#9c6848' }
      : { base: [212, 188, 152], band: 'rgba(128,104,76,0.55)', winA: '#252c34', winB: '#354858', trim: '#a88c6c' };

  ctx.fillStyle = `rgb(${style.base[0]},${style.base[1]},${style.base[2]})`;
  ctx.fillRect(0, 0, size, size);

  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    const tone = Math.floor((rand() - 0.5) * 16);
    ctx.fillStyle = `rgb(${style.base[0] + tone},${style.base[1] + tone},${style.base[2] + tone})`;
    ctx.fillRect(0, y, size, 128);
    ctx.fillStyle = style.band;
    ctx.fillRect(0, y, size, 13);

    for (let col = 0; col < 6; col++) {
      const wx = 18 + col * 82;
      const wy = y + 30;
      ctx.fillStyle = 'rgba(55,48,40,0.65)';
      ctx.fillRect(wx - 4, wy - 4, 54, 72);
      ctx.fillStyle = rand() < 0.45 ? style.winA : style.winB;
      ctx.fillRect(wx, wy, 46, 64);
      ctx.fillStyle = style.trim;
      ctx.fillRect(wx + 21, wy, 4, 64);
      // Balcon ou appui de fenêtre
      ctx.fillRect(wx - 6, wy + 64, 58, 7);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createDayRoofTexture(variant = 'terrace') {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(variant === 'tile' ? 8819 : 6184);

  if (variant === 'tile') {
    // Toit en tôle / tuile rouge-terracotta (typique Casamance & banlieues de Dakar)
    ctx.fillStyle = '#9e4b34';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 16) {
      const d = Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${156 + d},${74 + d},${50 + d})`;
      ctx.fillRect(x, 0, 12, size);
      ctx.fillStyle = 'rgba(58,22,14,0.38)';
      ctx.fillRect(x + 12, 0, 4, size);
    }
    ctx.fillStyle = 'rgba(220,198,176,0.45)';
    ctx.fillRect(0, size / 2 - 6, size, 12);
  } else {
    ctx.fillStyle = '#b89f82';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 64) {
      const d = Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${172 + d},${148 + d},${122 + d})`;
      ctx.fillRect(x, 0, 62, size);
    }
    ctx.fillStyle = '#1f3a60';
    ctx.fillRect(72, 72, 110, 68);
    ctx.strokeStyle = '#9ec4e8';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 72, 110, 68);
    ctx.fillStyle = '#8d9298';
    ctx.fillRect(280, 90, 140, 22);
    ctx.fillRect(280, 90, 22, 160);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function createDayMetalTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8b9399';
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 12) {
    ctx.fillStyle = 'rgba(218,225,230,0.34)';
    ctx.fillRect(x, 0, 5, size);
    ctx.fillStyle = 'rgba(58,64,70,0.35)';
    ctx.fillRect(x + 6, 0, 5, size);
  }
  ctx.fillStyle = 'rgba(42,46,50,0.52)';
  for (let y = 0; y < size; y += 128) ctx.fillRect(0, y, size, 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createDayRiverTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(2199);

  ctx.fillStyle = '#24667c';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = rand() < 0.35 ? 'rgba(132,198,214,0.44)' : 'rgba(26,82,102,0.52)';
    ctx.fillRect(rand() * size, rand() * size, 2.5 + rand() * 2, 16 + rand() * 54);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  return tex;
}

/**
 * Texture Océan Atlantique animé pour le biome Côte de Dakar (bleu profond + crêtes de vagues blanches)
 */
export function createDayOceanTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(9941);

  ctx.fillStyle = '#185478';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 18 + rand() * 44;
    const h = 3 + rand() * 5;
    ctx.fillStyle = rand() < 0.28 ? 'rgba(218,242,250,0.45)' : 'rgba(38,118,154,0.45)';
    ctx.fillRect(x, y, h, w);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 10);
  return tex;
}

export function createDayDamFoamTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = createRng(6654);

  ctx.fillStyle = '#4f9bb2';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = 'rgba(235,248,252,0.68)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 7, 16 + rand() * 62);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Shader terrain haute performance (4x plus rapide que v2.5 tout en restant ultra-net en zoom 4X !) :
 * - Anti-répétition léger à double UV
 * - Strates de falaises adaptées au biome (uBiomeCliffA / uBiomeCliffB) :
 *   Casamance verdoyante, Ferlo dunes dorées, Falémé/Kédougou latérite rouge, Dakar grès côtier
 */
export function applyTerrainDetailShader(
  material,
  dayUniform = { value: 1.0 },
  cliffUniformA = { value: new THREE.Color(0x8f6142) },
  cliffUniformB = { value: new THREE.Color(0xbd9166) }
) {
  material.userData.dayUniform = dayUniform;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDayMode = dayUniform;
    shader.uniforms.uCliffA = cliffUniformA;
    shader.uniforms.uCliffB = cliffUniformB;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDayMode;
        uniform vec3 uCliffA;
        uniform vec3 uCliffB;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;

        float tHash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float tNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
            mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          // --- Sol : TROIS échelles de la même texture, mélangées par du bruit ---
          // Deux échelles ne suffisaient pas : la trame réapparaissait dès ~50 m.
          vec2 uvMacro = mat2(0.80, -0.60, 0.60, 0.80) * vMapUv * 0.46 + vec2(0.37, 0.19);
          vec2 uvWide = mat2(0.31, 0.95, -0.95, 0.31) * vMapUv * 0.17 + vec2(0.71, 0.43);
          float macroN = tNoise(vTerrainWorldPos.xz * 0.0085);
          float midN = tNoise(vTerrainWorldPos.xz * 0.021 + vec2(7.3, 2.9));
          float microN = tNoise(vTerrainWorldPos.xz * 0.18);

          vec3 groundCol = texture2D(map, vMapUv).rgb;
          groundCol = mix(groundCol, texture2D(map, uvMacro).rgb, 0.34 + macroN * 0.26);
          groundCol = mix(groundCol, texture2D(map, uvWide).rgb, 0.30 + midN * 0.22);

          // Grain procédural : casse le motif de la texture à courte distance,
          // là où aucun mélange d'échelles ne peut intervenir.
          float grain = tNoise(vTerrainWorldPos.xz * 1.9) * 0.55
                      + tNoise(vTerrainWorldPos.xz * 5.7 + vec2(3.1, 8.4)) * 0.45;
          vec4 sampledDiffuseColor = vec4(groundCol * (0.90 + grain * 0.16), 1.0);

          // Micro-relief directionnel léger & rides sableuses (ultra-rapide sans FBM coûteux)
          float ripple = sin(vTerrainWorldPos.x * 0.22 + macroN * 7.0) * 0.04;
          sampledDiffuseColor.rgb *= (0.94 + ripple);

          // --- Variation de teinte à grande échelle : plaques d'herbe sèche / sol nu / végétation ---
          // Casse l'aspect "texture répétée" du sol plat au centre de la carte.
          float patchA = tNoise(vTerrainWorldPos.xz * 0.0042 + vec2(11.3, 4.7));
          float patchB = tNoise(vTerrainWorldPos.xz * 0.0131 + vec2(31.7, 88.1));
          float patchMix = clamp(patchA * 0.68 + patchB * 0.32, 0.0, 1.0);
          float patchMask = smoothstep(0.34, 0.72, patchMix);
          vec3 dryTint = mix(vec3(0.86, 0.83, 0.72), vec3(1.08, 1.04, 0.92), patchMask);
          vec3 greenTint = vec3(0.88, 1.02, 0.86);
          float greenMix = smoothstep(0.55, 0.92, tNoise(vTerrainWorldPos.xz * 0.0072 + vec2(57.0, 12.0)));
          vec3 groundTint = mix(dryTint, greenTint, greenMix * 0.55);
          sampledDiffuseColor.rgb *= mix(vec3(1.0), groundTint, uDayMode);

          float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
          float elev = max(0.0, vTerrainWorldPos.y);
          // C'est la PENTE qui fait le rocher (une falaise est rocheuse à 20 m comme à
          // 150 m). L'altitude ne fait que renforcer : l'ancien seuil 14-58 m peignait
          // tout l'anneau en rocher, d'où l'aspect « mur » continu.
          float rockMask = clamp(
            smoothstep(0.13, 0.42, slope) + smoothstep(28.0, 95.0, elev) * 0.22,
            0.0, 1.0
          );
          if (rockMask > 0.01) {
            float warp = macroN * 22.0 + midN * 7.0;
            float strata = sin((elev + warp) * 0.42) * 0.5 + 0.5;
            float strataFine = sin((elev + warp * 1.7) * 1.35) * 0.5 + 0.5;
            float rockLum = (0.13 + strata * 0.11 + strataFine * 0.05 + microN * 0.09)
                          * (1.0 - smoothstep(90.0, 190.0, elev) * 0.30);
            vec3 flirRock = vec3(rockLum);
            vec3 dayRock = mix(uCliffA, uCliffB, strata * 0.55 + strataFine * 0.25 + microN * 0.20);
            dayRock = mix(dayRock, uCliffB * 1.10, smoothstep(110.0, 200.0, elev) * 0.28);

            // Faces à l'ombre vs crêtes ensoleillées : sans ce contraste, le massif
            // reste un aplat de couleur quelle que soit la lumière.
            float crestLight = mix(0.78, 1.06, smoothstep(0.55, 1.0, vTerrainWorldNormal.y));
            dayRock *= crestLight;
            flirRock *= mix(0.85, 1.05, crestLight);

            // Éboulis : bas de pente plus clair et plus poudreux.
            float scree = smoothstep(26.0, 4.0, elev) * smoothstep(0.20, 0.55, slope);
            dayRock = mix(dayRock, dayRock * 1.22 + 0.04, scree * 0.5);

            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, mix(flirRock, dayRock, uDayMode), rockMask * 0.86);
          }

          diffuseColor *= sampledDiffuseColor;
        #endif`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        {
          // Relief de surface : dérivée d'un bruit 2D projetée en espace vue.
          // Sans ça, le sol du centre-ville est une plaque rigoureusement plane et
          // la lumière rasante du soleil ne produit aucune variation de luminance.
          // Sur les faces rocheuses, la fréquence descend et l'amplitude monte :
          // c'est ce qui donne du grain à la pierre au lieu d'un aplat lisse.
          float rocky = smoothstep(0.78, 0.42, vTerrainWorldNormal.y);
          float bumpFreq = mix(0.030, 0.082, rocky);
          float bh = tNoise(vTerrainWorldPos.xz * bumpFreq);
          float bx = tNoise((vTerrainWorldPos.xz + vec2(1.6, 0.0)) * bumpFreq);
          float bz = tNoise((vTerrainWorldPos.xz + vec2(0.0, 1.6)) * bumpFreq);
          vec2 slope = vec2(bx - bh, bz - bh) * (1.0 / 1.6);
          vec3 bumpView = (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz;
          float bumpStrength = mix(0.22, 0.55, uDayMode) * mix(1.0, 2.4, rocky);
          normal = normalize(normal + bumpView * bumpStrength);
        }`
      );
  };
  material.customProgramCacheKey = () => 'spectre-valley-terrain-v28-relief';
  return material;
}

// ==================== 4. PALIER 1 PHOTORÉALISME : NORMAL MAPS PBR & SPRITES VOLUMÉTRIQUES ====================

/**
 * Convertit une CanvasTexture (hauteur/albedo) en véritable Normal Map tangent-space RGB (filtre Sobel 3x3).
 * Downsamplée en 256x256 max pour un calcul < 4 ms au démarrage (100 % hors-ligne).
 */
export function createNormalMapFromTexture(srcTex, strength = 2.6) {
  if (typeof document === 'undefined' || !srcTex?.image) return null;
  const size = 256;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = size;
  srcCanvas.height = size;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx || !sCtx.getImageData) return null;

  try {
    if (sCtx.drawImage) sCtx.drawImage(srcTex.image, 0, 0, size, size);
    const srcData = sCtx.getImageData(0, 0, size, size).data;
    const lum = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const o = i * 4;
      lum[i] = (srcData[o] * 0.299 + srcData[o + 1] * 0.587 + srcData[o + 2] * 0.114) / 255;
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = size;
    outCanvas.height = size;
    const oCtx = outCanvas.getContext('2d');
    const outImg = oCtx.createImageData ? oCtx.createImageData(size, size) : { data: new Uint8ClampedArray(size * size * 4) };
    const dst = outImg.data;

    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;

        const tl = lum[ym * size + xm];
        const t  = lum[ym * size + x];
        const tr = lum[ym * size + xp];
        const l  = lum[y * size + xm];
        const r  = lum[y * size + xp];
        const bl = lum[yp * size + xm];
        const b  = lum[yp * size + x];
        const br = lum[yp * size + xp];

        const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
        let nx = -dx * strength;
        let ny = -dy * strength;
        let nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        nx *= inv; ny *= inv; nz *= inv;

        const idx = (y * size + x) * 4;
        dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    if (oCtx.putImageData) oCtx.putImageData(outImg, 0, 0);

    const nTex = new THREE.CanvasTexture(outCanvas);
    nTex.wrapS = srcTex.wrapS ?? THREE.RepeatWrapping;
    nTex.wrapT = srcTex.wrapT ?? THREE.RepeatWrapping;
    if (srcTex.repeat) nTex.repeat.copy(srcTex.repeat);
    nTex.anisotropy = 2;
    return nTex;
  } catch {
    return null;
  }
}

/**
 * Normal Map PBR de blindage militaire soudé & riveté (chars T-72/T-90M, VCI, MRAP DIAMBAR)
 */
export function createArmorNormalMap() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const rand = createRng(90901);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Plaques de blindage laminé + cordons de soudure
  ctx.strokeStyle = '#484848';
  ctx.lineWidth = 3;
  for (let p = 0; p < size; p += 64) {
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
  }

  // Rivets & boulons le long des panneaux
  ctx.fillStyle = '#d4d4d4';
  for (let py = 0; py < size; py += 64) {
    for (let px = 0; px < size; px += 64) {
      for (let k = 8; k < 60; k += 16) {
        ctx.fillRect(px + k, py + 5, 3, 3);
        ctx.fillRect(px + k, py + 56, 3, 3);
        ctx.fillRect(px + 5, py + k, 3, 3);
        ctx.fillRect(px + 56, py + k, 3, 3);
      }
    }
  }

  // Micro-grain d'acier brossé
  for (let i = 0; i < 1600; i++) {
    const v = 112 + Math.floor(rand() * 32);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 3, 1);
  }

  const heightTex = new THREE.CanvasTexture(canvas);
  heightTex.wrapS = THREE.RepeatWrapping;
  heightTex.wrapT = THREE.RepeatWrapping;
  heightTex.repeat.set(2, 2);
  return createNormalMapFromTexture(heightTex, 2.2);
}

/**
 * Sprite volumétrique turbulent de boule de feu d'explosion (remplace les sphères 3D !)
 */
export function createFireballSpriteTexture() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const rand = createRng(77105);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Halo externe chaud diffus
  const base = ctx.createRadialGradient(cx, cy, 6, cx, cy, size * 0.48);
  base.addColorStop(0.0, 'rgba(255, 255, 240, 1.0)');
  base.addColorStop(0.28, 'rgba(255, 215, 110, 0.96)');
  base.addColorStop(0.58, 'rgba(255, 120, 30, 0.72)');
  base.addColorStop(0.84, 'rgba(130, 35, 10, 0.28)');
  base.addColorStop(1.0, 'rgba(30, 10, 5, 0.0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Lobes turbulents asymétriques (aspect boule de feu réelle de détonation)
  for (let i = 0; i < 28; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = rand() * size * 0.28;
    const px = cx + Math.cos(ang) * dist;
    const py = cy + Math.sin(ang) * dist;
    const r = 18 + rand() * 38;
    const hot = 1 - dist / (size * 0.34);
    const g = ctx.createRadialGradient(px, py, 2, px, py, r);
    if (hot > 0.55) {
      g.addColorStop(0, 'rgba(255, 252, 224, 0.85)');
      g.addColorStop(0.55, 'rgba(255, 168, 52, 0.48)');
      g.addColorStop(1, 'rgba(255, 80, 12, 0)');
    } else {
      g.addColorStop(0, 'rgba(255, 138, 36, 0.65)');
      g.addColorStop(0.6, 'rgba(110, 38, 18, 0.36)');
      g.addColorStop(1, 'rgba(24, 16, 14, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sprite volumétrique de panache de fumée d'explosion (auto-ombré dessus/dessous, bords organiques)
 */
export function createExplosionSmokeTexture() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const rand = createRng(88402);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Volutes superposées avec léger éclairage zénithal (dessus plus clair, dessous ombré)
  for (let i = 0; i < 34; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.72) * size * 0.28;
    const px = cx + Math.cos(ang) * dist;
    const py = cy + Math.sin(ang) * dist;
    const r = 24 + rand() * 44;
    const lit = Math.max(0.58, Math.min(1.0, 0.86 - (py - cy) / (size * 0.7)));
    const shade = Math.round(lit * 240);
    const g = ctx.createRadialGradient(px - r * 0.16, py - r * 0.18, 3, px, py, r);
    g.addColorStop(0, `rgba(${shade}, ${shade}, ${shade}, 0.52)`);
    g.addColorStop(0.58, `rgba(${Math.round(shade * 0.82)}, ${Math.round(shade * 0.82)}, ${Math.round(shade * 0.82)}, 0.30)`);
    g.addColorStop(1, 'rgba(110, 110, 110, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sprite optique de flash d'impact aveuglant (AdditiveBlending)
 */
export function createBlastFlashTexture() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size * 0.5;

  const g = ctx.createRadialGradient(c, c, 1, c, c, c);
  g.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  g.addColorStop(0.22, 'rgba(255, 232, 160, 0.88)');
  g.addColorStop(0.55, 'rgba(255, 160, 56, 0.32)');
  g.addColorStop(1.0, 'rgba(255, 120, 20, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Texture réaliste de cratère d'explosion (stries radiales de terre/suie + fosse calcinée irrégulière)
 */
export function createCraterTexture() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const rand = createRng(55105);
  const c = size * 0.5;

  // 1. Stries radiales d'éjectas / souffle carbonisé
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const len = size * (0.28 + rand() * 0.20);
    ctx.strokeStyle = `rgba(22, 18, 15, ${0.22 + rand() * 0.38})`;
    ctx.lineWidth = 2 + rand() * 6;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 14, c + Math.sin(a) * 14);
    ctx.lineTo(c + Math.cos(a) * len, c + Math.sin(a) * len);
    ctx.stroke();
  }

  // 2. Couronne de suie & terre retournée
  const outer = ctx.createRadialGradient(c, c, 12, c, c, size * 0.48);
  outer.addColorStop(0.0, 'rgba(14, 12, 10, 0.96)');
  outer.addColorStop(0.36, 'rgba(32, 26, 22, 0.88)');
  outer.addColorStop(0.62, 'rgba(66, 54, 42, 0.52)');
  outer.addColorStop(0.86, 'rgba(38, 32, 26, 0.18)');
  outer.addColorStop(1.0, 'rgba(20, 16, 14, 0.0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, size, size);

  // 3. Rebord de gravats / motte autour de la fosse
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const d = size * (0.16 + rand() * 0.15);
    const r = 2 + rand() * 4.5;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(92, 78, 62, 0.55)' : 'rgba(18, 15, 13, 0.65)';
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Empreinte de doubles chenilles / pneus blindés laissée au sol
 */
export function createTrackMarkTexture() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  // Deux sillons parallèles avec crans de chenilles
  for (const tx of [22, 86]) {
    ctx.fillStyle = 'rgba(26, 22, 18, 0.34)';
    ctx.fillRect(tx, 6, 20, size - 12);
    ctx.fillStyle = 'rgba(14, 12, 10, 0.52)';
    for (let y = 10; y < size - 10; y += 10) {
      ctx.fillRect(tx + 2, y, 16, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
