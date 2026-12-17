// SPECTRE-130 — Topographie, ciel, rivière, oasis, océan et cratères.
// Extrait de js/world.js — méthodes rattachées à TacticalWorld.prototype par world.js.

import * as THREE from '../../assets/vendor/three.module.js';
import { applyTerrainDetailShader } from '../worldTextures.js';
import {
  makeThermalMaterial,
  makeHotMaterial,
  tagDayStyle,
  createRng,
  enableShadows,
  buildMergedBoxesGeometry,
  duneHeightNoise,
  ridgedCrest,
  spurRidge,
} from './materials.js';
import { BIOME_PRESETS } from './presets.js';

// Profondeur du lit de la rivière sous la plaine, et niveau de l'eau.
// L'eau est OPAQUE : tout ce qui est sous RIVER_WATER_LEVEL peut rester approximatif.
const RIVER_BED_DEPTH = 2.6;
const RIVER_WATER_LEVEL = -0.45;

export const terrainMethods = {

  // ==================== TOPOGRAPHIE 3D MULTI-BIOMES 2200M ====================

  /**
   * Profondeur du chenal de la rivière (0 = plaine, négatif = lit).
   * Lit plat sur `bedHalf`, puis pente douce jusqu'à la plaine : c'est ce qui
   * donne des berges inclinées au lieu d'un ruban d'eau posé sur du sol plat.
   */
  getRiverChannelDepth(x, z) {
    if (typeof this.activeRiverX !== 'number') return 0;
    const halfW = this.getRiverHalfWidth(z, this.riverWaterHalfWidth || 15.5);
    if (!(halfW > 0)) return 0;
    const d = Math.abs(x - this.getRiverCenterX(z, this.activeRiverX));
    const bedHalf = halfW * 0.55;
    const slopeW = Math.max(7.0, halfW * 0.52);
    if (d >= bedHalf + slopeW) return 0;
    if (d <= bedHalf) return -RIVER_BED_DEPTH;
    const t = (d - bedHalf) / slopeW;
    const s = t * t * (3 - 2 * t);
    return -RIVER_BED_DEPTH * (1 - s);
  },

  /** Hauteur du lit / de la berge seule (sans le massif) : les rubans s'y conforment. */
  getRiverBankHeight(x, z) {
    return this.getRiverChannelDepth(x, z);
  },

  getTerrainHeight(x, z) {
    const smoothstep = (u) => {
      const c = Math.max(0, Math.min(1, u));
      return c * c * (3 - 2 * c);
    };

    // Côte Atlantique (Dakar) : le terrain s'aplatit doucement vers la plage et plonge sous l'océan
    let coastMask = 1.0;
    if (typeof this.oceanWestX === 'number') {
      if (x < this.oceanWestX + 20) return -0.8;
      coastMask = smoothstep((x - (this.oceanWestX + 20)) / 95);
    }

    const channel = this.getRiverChannelDepth(x, z);
    const r = Math.hypot(x, z);

    // Pied du massif irrégulier : une enveloppe circulaire se lit comme un mur d'enceinte.
    const ang = Math.atan2(z, x);
    const rimWobble =
      Math.sin(ang * 3.1 + 0.6) * 0.55 +
      Math.sin(ang * 5.7 - 1.9) * 0.3 +
      Math.sin(ang * 9.3 + 2.7) * 0.15;
    const rimStart = 430 + rimWobble * 62;

    if (r <= rimStart) {
      // Contreforts : relief très doux qui amène le massif sans marche visible.
      // Démarre à 400 m pour ne jamais toucher les structures posées à plat (max ~370 m).
      const foot = smoothstep((r - 400) / Math.max(1, rimStart - 400));
      const hFoot = foot * 4.2 * (0.55 + 0.45 * ridgedCrest(x * 0.6, z * 0.6));
      return hFoot * coastMask + channel;
    }

    const t = Math.min(1, (r - rimStart) / 470);
    const smooth = t * t * (3 - 2 * t);

    const passX = smoothstep((Math.abs(x) - 20) / 52);
    const passZ = smoothstep((Math.abs(z) - 20) / 52);
    let riverPass = 1.0;
    if (typeof this.activeRiverX === 'number') {
      const riverDist = Math.abs(x - this.getRiverCenterX(z, this.activeRiverX));
      const riverClearHalf = z < -285 ? 58 : (this.riverWaterHalfWidth || 15.5) + 14;
      riverPass = smoothstep((riverDist - riverClearHalf) / 54);
    }
    const railPass =
      typeof this.activeRailX === 'number'
        ? smoothstep((Math.abs(x - this.activeRailX) - 16) / 42)
        : 1.0;

    const passFactor = Math.min(passX, passZ) * riverPass * railPass * coastMask;
    const bp = this.activeBiome || BIOME_PRESETS.kedougou;

    let h;
    if (bp.duneStyle) {
      const dune = duneHeightNoise(x, z);
      h = smooth * (20 + dune * 74) * bp.mountainScale;
    } else {
      // Massif = crêtes ridgées + éperons + pics. L'ancienne version ne dépendait
      // que du rayon : même hauteur sur tout l'anneau, donc une paroi continue.
      const crest = ridgedCrest(x, z);
      const spur = spurRidge(x, z);
      const massif = smooth * (22 + crest * 120) * bp.mountainScale;
      const spurs = smooth * spur * 20 * bp.mountainScale;
      const peaks = Math.pow(smooth, 2.4) * Math.pow(crest, 1.6) * 30 * bp.mountainScale;
      const detail =
        smooth * Math.sin(x * 0.104 + z * 0.071) * Math.cos(z * 0.127 - x * 0.053) * 1.9;
      h = massif + spurs + peaks + detail;
    }
    return h * passFactor + channel;
  },


  buildSculptedValleyTerrain() {
    // 152x152 segments : 46 k triangles sur un seul mesh (0 draw call de plus).
    // À 116, chaque facette faisait 19 m : les crêtes sortaient en pans de mur.
    const SEG = 152;
    const geo = new THREE.PlaneGeometry(2200, 2200, SEG, SEG);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    const heights = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const h = this.getTerrainHeight(pos.getX(i), pos.getZ(i));
      heights[i] = h;
      pos.setY(i, h - 0.07);
    }

    // Occlusion de relief (laplacien) : creux assombris, crêtes éclaircies.
    // Un massif éclairé à plat garde l'aspect « mur peint » quoi qu'on fasse au shader.
    const cols = SEG + 1;
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const h = heights[i];
      const hL = col > 0 ? heights[i - 1] : h;
      const hR = col < cols - 1 ? heights[i + 1] : h;
      const hU = row > 0 ? heights[i - cols] : h;
      const hD = row < cols - 1 ? heights[i + cols] : h;
      const lap = (hL + hR + hU + hD) * 0.25 - h; // > 0 : creux · < 0 : crête

      let lum = 0.97;
      if (h > 0.4) {
        const ao = Math.max(-0.20, Math.min(0.15, lap * 0.03));
        const coolPeak = Math.min(0.30, (h / 220) * 0.34);
        const strataTint = Math.sin(h * 0.11 + pos.getX(i) * 0.002) * 0.02;
        lum = Math.max(0.48, Math.min(1.12, 0.97 + ao - coolPeak + strataTint));
      }
      colors[i * 3] = lum;
      colors[i * 3 + 1] = lum;
      colors[i * 3 + 2] = lum;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const dayTex = this.dayGroundTextures[this.activeBiome.groundKey] || this.dayGroundTextures.sahel;
    this.dayGroundTexture = dayTex;

    const mat = applyTerrainDetailShader(
      new THREE.MeshStandardMaterial({
        map: this.groundTexture,
        vertexColors: true,
        color: 0xa4a4a4,
        emissive: 0x0b0b0b,
        roughness: 0.90,
        metalness: 0.04,
        envMapIntensity: 0.65,
      }),
      this.dayUniform,
      this.cliffUniformA,
      this.cliffUniformB
    );
    mat.userData.flirColor = new THREE.Color(0xa4a4a4);
    mat.userData.flirEmissive = new THREE.Color(0x0b0b0b);
    mat.userData.dayRoughness = 0.90;
    mat.userData.dayMetalness = 0.04;
    mat.userData.dayEnvIntensity = 0.65;
    tagDayStyle(mat, 0xffffff, 0x060504, this.groundTexture, dayTex);
    this.dualMaterials.push(mat);

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.group.add(terrain);
  },


  /**
   * Shader d'eau photoréaliste animée (Océan Atlantique Dakar, fleuves Casamance/Falémé, oasis Ferlo) :
   * vagues duales animées, réflexion Fresnel du ciel, scintillement spéculaire solaire doré & mode FLIR froid.
   */
  makeRealisticWaterMaterial({
    deepHex = 0x0b3454,
    shallowHex = 0x267d8e,
    waveScale = 0.085,
    waveSpeed = 1.15,
    glintPower = 92.0,
    flirShade = 0.14,
  } = {}) {
    const sunDir = (this.sunOffset || new THREE.Vector3(-280, 210, 285)).clone().normalize();
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.timeUniform,
        uDayMode: this.dayUniform,
        uSunDir: { value: sunDir },
        uSkyHoriz: this.skyHorizUniform,
        uSkyZenith: this.skyZenithUniform,
        uDeepColor: { value: new THREE.Color(deepHex) },
        uShallowColor: { value: new THREE.Color(shallowHex) },
        uWaveScale: { value: waveScale },
        uWaveSpeed: { value: waveSpeed },
        uGlintPower: { value: glintPower },
        uFlirShade: { value: flirShade },
      },
      vertexShader: `
        attribute vec3 color;
        varying vec3 vWorldPos;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDayMode;
        uniform vec3 uSunDir;
        uniform vec3 uSkyHoriz;
        uniform vec3 uSkyZenith;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform float uWaveScale;
        uniform float uWaveSpeed;
        uniform float uGlintPower;
        uniform float uFlirShade;
        varying vec3 vWorldPos;
        varying vec3 vColor;

        void main() {
          vec2 p = vWorldPos.xz * uWaveScale;
          float t = uTime * uWaveSpeed;

          // Houle multi-directionnelle + rides capillaires animées
          float w1 = sin(p.x * 1.15 + p.y * 0.42 + t * 1.15);
          float w2 = cos(p.x * 0.65 - p.y * 1.38 + t * 0.92);
          float w3 = sin((p.x + p.y) * 2.4 - t * 1.65) * 0.45;
          float w4 = cos((p.x * 1.9 - p.y * 2.1) + t * 2.1) * 0.30;

          vec3 n = normalize(vec3(
            (w1 * 0.065 + w3 * 0.045 + w4 * 0.03),
            1.0,
            (w2 * 0.065 - w3 * 0.040 + w4 * 0.03)
          ));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);

          // Couleur d'eau profonde / peu profonde pilotée par les vertexColors de profondeur
          float depthMix = clamp((vColor.r - 0.68) * 2.4, 0.0, 1.0);
          vec3 waterBase = mix(uDeepColor, uShallowColor, depthMix);

          // Réflexion Fresnel du ciel azur sur les vagues
          float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 3.6);
          vec3 skyRefl = mix(uSkyZenith, uSkyHoriz, 0.42);
          vec3 dayCol = mix(waterBase, skyRefl, clamp(0.18 + fresnel * 0.68, 0.0, 0.86));

          // Scintillement spéculaire solaire doré (sun glint sur crêtes)
          vec3 halfVec = normalize(sunDir + viewDir);
          float spec = pow(max(0.0, dot(n, halfVec)), uGlintPower);
          float broadSpec = pow(max(0.0, dot(n, halfVec)), 14.0) * 0.16;
          dayCol += vec3(1.0, 0.92, 0.72) * (spec * 1.45 + broadSpec);

          // Légère écume blanche sur les plus hautes crêtes de houle
          float crest = smoothstep(1.32, 1.95, w1 + w2 + w3);
          dayCol = mix(dayCol, vec3(0.92, 0.96, 0.98), crest * 0.22);

          // Mode FLIR : eau froide sombre avec fines rides thermiques
          float flirLum = uFlirShade + (w1 + w2) * 0.015;
          vec3 flirCol = vec3(flirLum);

          gl_FragColor = vec4(mix(flirCol, dayCol, uDayMode), 1.0);
        }
      `,
    });
  },

  addSkyDome() {
    const geo = new THREE.SphereGeometry(1850, 28, 16);
    const sunDir = (this.sunOffset || new THREE.Vector3(0.5, 0.5, 0.5)).clone().normalize();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: this.timeUniform,
        uDayMode: this.dayUniform,
        uSkyHoriz: this.skyHorizUniform,
        uSkyZenith: this.skyZenithUniform,
        uSunDir: { value: sunDir },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDayMode;
        uniform vec3 uSkyHoriz;
        uniform vec3 uSkyZenith;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;

        float sHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float sNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
            mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.45, 0.0, 1.0);
          vec3 dayCol = mix(uSkyHoriz, uSkyZenith, pow(h, 0.52));

          // Disque solaire + halo atmosphérique Mie
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          dayCol += vec3(1.0, 0.94, 0.80) * pow(sunDot, 240.0) * 1.65;
          dayCol += vec3(1.0, 0.88, 0.68) * pow(sunDot, 22.0) * 0.42;
          dayCol += vec3(1.0, 0.84, 0.62) * pow(sunDot, 4.0) * 0.12;

          // Nuages volumétriques stratifiés dérivant doucement dans le ciel
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.45 + vec2(uTime * 0.008, uTime * 0.003);
            float c1 = sNoise(cloudUv * 1.6);
            float c2 = sNoise(cloudUv * 3.4 + vec2(4.2, 1.7)) * 0.5;
            float c3 = sNoise(cloudUv * 7.0 - vec2(2.1, 6.3)) * 0.25;
            float cloud = smoothstep(0.92, 1.42, c1 + c2 + c3) * smoothstep(0.03, 0.24, dir.y);
            vec3 cloudCol = mix(vec3(0.84, 0.86, 0.90), vec3(1.0, 0.97, 0.92), 0.45 + sunDot * 0.55);
            dayCol = mix(dayCol, cloudCol, cloud * 0.62);
          }

          vec3 flirCol = mix(vec3(0.07, 0.08, 0.08), vec3(0.02, 0.03, 0.03), h);
          gl_FragColor = vec4(mix(flirCol, dayCol, uDayMode), 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(geo, mat);
    this.group.add(sky);
  },


  // ==================== EAU : RIVIÈRE, MANGROVES, OASIS & OCÉAN ATLANTIQUE ====================

  getRiverCenterX(z, baseX = 162) {
    return baseX + Math.sin(z * 0.0058) * 34 + Math.cos(z * 0.0115) * 14;
  },


  addMeanderingRiver(baseX = 162, bridgeZs = [0, 175, -155], opts = {}) {
    const tropical = Boolean(opts.tropical);
    const halfW = this.riverWaterHalfWidth || 15.5;
    this.bridgeZs = [...bridgeZs];
    const zStart = -850;
    const zEnd = 850;
    const steps = 50;
    const dz = (zEnd - zStart) / steps;

    const riverMat = this.makeRealisticWaterMaterial({
      deepHex: tropical ? 0x103c38 : 0x16445c,
      shallowHex: tropical ? 0x2c786a : 0x3b8698,
      waveScale: 0.16,
      waveSpeed: 1.55,
      glintPower: 76.0,
      flirShade: 0.16,
    });

    const bankMat = this.makeDualMaterial(0.11, tropical ? 0x295e28 : 0x4f7439);
    const gravelMat = this.makeDualMaterial(0.18, tropical ? 0x5c7c42 : 0xb89c72);

    const pathPoints = [];
    for (let i = 0; i <= steps; i++) {
      const z = zStart + i * dz;
      pathPoints.push({ x: this.getRiverCenterX(z, baseX), z });
    }
    this.radarFeatures.riverPath = pathPoints;

    /**
     * Ruban d'eau : 4 sommets par section (bord / intérieur / intérieur / bord).
     * Les bords sont clairs et le centre plus sombre — sans ce dégradé, une rivière
     * de 30 m se lit comme une bande de plastique bleu uniforme.
     * Le ruban est élargi jusqu'à la ligne de rivage réelle : son bord est enfoui
     * sous la berge, donc aucune arête franche visible sur l'eau.
     */
    const buildWaterGeo = () => {
      const positions = [];
      const normals = [];
      const uvs = [];
      const colors = [];
      const indices = [];
      let accumDist = 0;

      for (let i = 0; i <= steps; i++) {
        const cur = pathPoints[i];
        const prev = pathPoints[Math.max(0, i - 1)];
        const next = pathPoints[Math.min(steps, i + 1)];
        if (i > 0) accumDist += Math.hypot(cur.x - prev.x, cur.z - prev.z);

        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const tLen = Math.hypot(tx, tz) || 1;
        const nx = tz / tLen;
        const nz = -tx / tLen;
        const half = this.getRiverHalfWidth(cur.z, halfW);
        const dW = waterHalf(half);
        const v = accumDist / (zEnd - zStart);

        const offs = [-dW, -dW * 0.42, dW * 0.42, dW];
        const shades = [1.03, 0.72, 0.72, 1.03];
        for (let k = 0; k < 4; k++) {
          positions.push(cur.x + nx * offs[k], RIVER_WATER_LEVEL, cur.z + nz * offs[k]);
          normals.push(0, 1, 0);
          uvs.push((offs[k] / dW + 1) * 0.5, v);
          const sh = shades[k];
          colors.push(sh, sh, sh);
        }

        if (i < steps) {
          const a = i * 4;
          const b = (i + 1) * 4;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
          indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
          indices.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      return geo;
    };

    /**
     * Bande de berge : deux rubans (rive gauche + rive droite) dans un seul mesh.
     * Les sommets prennent la hauteur réelle du chenal (getRiverBankHeight), donc la
     * berge suit la pente au lieu de flotter à plat au-dessus du lit.
     */
    const buildBankBandGeo = (innerFn, outerFn) => {
      const positions = [];
      const normals = [];
      const uvs = [];
      const indices = [];
      let accumDist = 0;

      for (let i = 0; i <= steps; i++) {
        const cur = pathPoints[i];
        const prev = pathPoints[Math.max(0, i - 1)];
        const next = pathPoints[Math.min(steps, i + 1)];
        if (i > 0) accumDist += Math.hypot(cur.x - prev.x, cur.z - prev.z);

        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const tLen = Math.hypot(tx, tz) || 1;
        const nx = tz / tLen;
        const nz = -tx / tLen;
        const half = this.getRiverHalfWidth(cur.z, halfW);
        const dIn = innerFn(half);
        const dOut = outerFn(half);
        const v = accumDist / (zEnd - zStart);

        // Ordre : [rive G extérieure, rive G intérieure, rive D intérieure, rive D extérieure]
        const ring = [
          [cur.x - nx * dOut, cur.z - nz * dOut, 0],
          [cur.x - nx * dIn, cur.z - nz * dIn, 0.42],
          [cur.x + nx * dIn, cur.z + nz * dIn, 0.58],
          [cur.x + nx * dOut, cur.z + nz * dOut, 1],
        ];
        for (const [px, pz, u] of ring) {
          positions.push(px, this.getRiverBankHeight(px, pz) + 0.035, pz);
          normals.push(0, 1, 0);
          uvs.push(u, v);
        }

        if (i < steps) {
          const a = i * 4;
          const b = (i + 1) * 4;
          indices.push(a, b, a + 1, a + 1, b, b + 1); // rive gauche
          indices.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3); // rive droite
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      return geo;
    };

    // Profil du chenal : lit plat sur 55 % de la largeur, puis pente.
    const bedHalf = (half) => half * 0.55;
    const slopeW = (half) => Math.max(7.0, half * 0.52);
    // Ligne d'eau : là où le profil recoupe RIVER_WATER_LEVEL (≈ 71 % de la pente).
    const waterHalf = (half) => bedHalf(half) + slopeW(half) * 0.85;

    const gravelRibbon = new THREE.Mesh(
      buildBankBandGeo(
        (half) => bedHalf(half) + slopeW(half) * 0.62,
        (half) => bedHalf(half) + slopeW(half) * 0.87
      ),
      gravelMat
    );
    gravelRibbon.receiveShadow = true;
    const bankRibbon = new THREE.Mesh(
      buildBankBandGeo(
        (half) => bedHalf(half) + slopeW(half) * 0.86,
        (half) => bedHalf(half) + slopeW(half) * 1.08
      ),
      bankMat
    );
    bankRibbon.receiveShadow = true;
    const waterRibbon = new THREE.Mesh(buildWaterGeo(), riverMat);
    this.group.add(gravelRibbon, bankRibbon, waterRibbon);

    // Vedettes fluviales ou pirogues sénégalaises colorées (Casamance)
    const boatCount = tropical ? 4 : 2;
    const wakeMat = this.makeDualMaterial(0.66, 0xe8f6fa, { transparent: true, opacity: 0.56 });
    const pirogueColors = [0xd44a2a, 0x2674b8, 0xe0aa24, 0x248c52];
    const wakeGeo = new THREE.PlaneGeometry(3.4, 10.5);
    wakeGeo.rotateX(-Math.PI / 2);

    for (let p = 0; p < boatCount; p++) {
      const bg = new THREE.Group();
      const hullMat = this.makeDualMaterial(0.58, tropical ? pirogueColors[p % pirogueColors.length] : 0x5c6e58);
      const cabMat = this.makeDualMaterial(0.76, tropical ? 0xf2e8d2 : 0xd8dfd8);
      const hull = new THREE.Mesh(this.geoBox, hullMat);
      hull.scale.set(tropical ? 2.1 : 3.2, tropical ? 0.95 : 1.3, tropical ? 10.8 : 9.5);
      hull.position.y = RIVER_WATER_LEVEL + 0.55;
      const cab = new THREE.Mesh(this.geoBox, cabMat);
      cab.scale.set(tropical ? 1.5 : 2.3, tropical ? 0.9 : 1.3, tropical ? 2.6 : 3.6);
      cab.position.set(0, RIVER_WATER_LEVEL + (tropical ? 1.3 : 1.75), 0.8);
      const wake = new THREE.Mesh(wakeGeo, wakeMat);
      wake.position.set(0, RIVER_WATER_LEVEL + 0.03, -9.2);
      bg.add(hull, cab, wake);
      hull.castShadow = true;
      this.group.add(bg);
      this.patrolBoats.push({
        mode: 'river',
        group: bg,
        baseX,
        offsetX: tropical ? ((p % 2 === 0 ? -1 : 1) * 5.2) : 0,
        z: -180 + p * 145,
        dir: p % 2 === 0 ? 1 : -1,
        speed: (tropical ? 5.6 : 7.2) + p * 0.9,
      });
    }

    // Îlots de mangroves émeraude sur le fleuve Casamance
    if (tropical) {
      const islandMat = this.makeDualMaterial(0.14, 0x2a6626);
      const bushMat = this.makeDualMaterial(0.13, 0x1e5420);
      const spots = [-360, -110, 95, 290, 390];
      const islInst = new THREE.InstancedMesh(this.geoCyl, islandMat, spots.length);
      const mCrown = new THREE.InstancedMesh(this.geoDodec, bushMat, spots.length * 3);
      const dummy = this._dummy;
      spots.forEach((iz, idx) => {
        const ix = this.getRiverCenterX(iz, baseX) + (idx % 2 === 0 ? -7 : 7);
        dummy.position.set(ix, RIVER_WATER_LEVEL + 0.42, iz);
        dummy.rotation.set(0, idx * 0.8, 0);
        dummy.scale.set(11, 0.7, 22);
        dummy.updateMatrix();
        islInst.setMatrixAt(idx, dummy.matrix);
        for (let k = 0; k < 3; k++) {
          dummy.position.set(ix + (k - 1) * 2.5, RIVER_WATER_LEVEL + 2.3, iz + (k - 1) * 6.5);
          dummy.scale.set(4.0, 2.4, 4.0);
          dummy.updateMatrix();
          mCrown.setMatrixAt(idx * 3 + k, dummy.matrix);
        }
      });
      islInst.instanceMatrix.needsUpdate = true;
      mCrown.instanceMatrix.needsUpdate = true;
      this.group.add(islInst, mCrown);
      this.radarFeatures.labels.push({ x: baseX + 12, z: 95, text: 'MANGROVE' });
    }

    // Ponts routiers à treillis métalliques (lampes instanciées & culées fusionnées)
    const trussMat = this.makeDualMaterial(0.45, 0x626c74);
    const pierMat = this.makeDualMaterial(0.30, 0x8f887b);
    const bridgeSpan = Math.round(halfW * 2 + 22);
    const halfSpan = bridgeSpan / 2;
    const lampCoords = [];

    for (const bz of bridgeZs) {
      const bx = this.getRiverCenterX(bz, baseX);
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(bridgeSpan, 1.8, 18.0), this.matAsphalt);
      deck.position.y = 1.25;
      deck.castShadow = true;
      deck.receiveShadow = true;
      bg.add(deck);

      const abBoxes = [
        [-halfSpan - 1.5, 0.9, 0, 7.5, 2.6, 21.5],
        [halfSpan + 1.5, 0.9, 0, 7.5, 2.6, 21.5],
      ];
      const abMesh = new THREE.Mesh(buildMergedBoxesGeometry(abBoxes), this.matConcrete);
      abMesh.castShadow = true;
      abMesh.receiveShadow = true;
      bg.add(abMesh);

      const trussBoxes = [];
      const pierBoxes = [];
      for (const sz of [-8.6, 8.6]) {
        trussBoxes.push([0, 2.75, sz, bridgeSpan, 1.5, 1.0]);
        trussBoxes.push([0, 9.2, sz, bridgeSpan * 0.70, 0.9, 0.9]);
        for (const px of [-16, -8, 0, 8, 16]) {
          trussBoxes.push([px, 5.8, sz, 0.85, 6.8, 0.85]);
        }
        for (const px of [-14, 0, 14]) {
          pierBoxes.push([px, 0.8, sz * 0.92, 3.2, 3.6, 3.2]);
        }
      }
      for (const px of [-12, 0, 12]) {
        trussBoxes.push([px, 9.2, 0, 0.9, 0.8, 18.0]);
      }
      const trussMesh = new THREE.Mesh(buildMergedBoxesGeometry(trussBoxes), trussMat);
      trussMesh.castShadow = true;
      trussMesh.receiveShadow = true;
      const pierMesh = new THREE.Mesh(buildMergedBoxesGeometry(pierBoxes), pierMat);
      bg.add(trussMesh, pierMesh);

      for (const px of [-18, 0, 18]) {
        lampCoords.push([bx + px, 9.9, bz - 8.3], [bx + px, 9.9, bz + 8.3]);
      }
      this.group.add(bg);
    }

    if (lampCoords.length > 0) {
      const lampInst = new THREE.InstancedMesh(this.geoSphere, makeHotMaterial(0.90), lampCoords.length);
      const dummy = this._dummy;
      lampCoords.forEach(([lx, ly, lz], i) => {
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.95);
        dummy.updateMatrix();
        lampInst.setMatrixAt(i, dummy.matrix);
      });
      lampInst.instanceMatrix.needsUpdate = true;
      this.group.add(lampInst);
    }

    // Embarcadère fluvial (fusionné)
    const dockZ = 82;
    const dockX = this.getRiverCenterX(dockZ, baseX) - (halfW + 1.0);
    const dockG = new THREE.Group();
    dockG.position.set(dockX, 0, dockZ);
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(10, 0.7, 22), this.makeDualMaterial(0.36, 0x8f714e));
    pierDeck.position.set(0, 0.5, 0);
    const shed = new THREE.Mesh(new THREE.BoxGeometry(7, 4.2, 9), this.matMetalDark);
    shed.position.set(-8.5, 2.1, -3);
    shed.castShadow = true;
    dockG.add(pierDeck, shed);
    this.group.add(dockG);
    this.addBoxObstacle(dockX - 8.5, dockZ - 3, 8, 10);

    // Grand barrage hydroélectrique au Nord (-285) + Ferme Solaire
    if (opts.withDam !== false) {
      const damZ = -285;
      const damX = this.getRiverCenterX(damZ, baseX);
      const damG = new THREE.Group();
      damG.position.set(damX, 0, damZ);

      // Le corps descend sous le niveau de l'eau : avec le chenal creusé, une base
      // posée à y=0 laissait un jour visible entre la surface et le barrage.
      const damBoxes = [[0, 5.25, 0, 64, 14.5, 13]];
      for (const bx of [-24, -12, 0, 12, 24]) {
        damBoxes.push([bx, 4.8, 3.5, 3.2, 14.2, 18]);
      }
      const damBody = new THREE.Mesh(buildMergedBoxesGeometry(damBoxes), this.matConcrete);
      damBody.castShadow = true;
      damBody.receiveShadow = true;
      damG.add(damBody);

      const spillMat = new THREE.MeshBasicMaterial({
        map: this.damFoamTexture,
        color: 0x868686,
        transparent: true,
        opacity: 0.80,
      });
      spillMat.userData.flirColor = new THREE.Color(0x868686);
      tagDayStyle(spillMat, 0xe8f6fa, 0x000000, this.damFoamTexture, this.dayDamFoamTexture);
      this.dualMaterials.push(spillMat);

      const spillway = new THREE.Mesh(new THREE.PlaneGeometry(44, 13.5), spillMat);
      spillway.position.set(0, 5.6, 8.8);
      spillway.rotation.x = -0.58;
      const plungeFoam = new THREE.Mesh(new THREE.PlaneGeometry(46, 14), spillMat);
      plungeFoam.rotation.x = -Math.PI / 2;
      plungeFoam.position.set(0, RIVER_WATER_LEVEL + 0.02, 18.5);
      damG.add(spillway, plungeFoam);

      const turbineHouse = new THREE.Mesh(new THREE.BoxGeometry(20, 13, 22), this.matMetalCorrugated);
      turbineHouse.position.set(-34, 6.5, 0);
      turbineHouse.castShadow = true;
      const subStation = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 16), this.makeDualMaterial(0.76, 0x7c868e));
      subStation.position.set(-34, 2.1, 22);
      damG.add(turbineHouse, subStation);

      for (const sz of [-5, 5]) {
        this.smokeSources.push({ x: damX - 34, y: 17.5, z: damZ + sz, scale: 5.5, heat: 0.58, rate: 0.7 });
      }
      this.group.add(damG);
      this.addBoxObstacle(damX - 10, damZ + 5, 86, 38);

      this.addSolarFarm(damX - 66, damZ + 44);
    }
  },


  /**
   * Oasis désertique du Ferlo : lac turquoise bordé de sable humide, palmiers dattiers et tentes nomades !
   */
  addOasis(cx, cz, radius = 36) {
    this.oases.push({ x: cx, z: cz, r: radius + 1.5 });
    this.radarFeatures.oases.push({ x: cx, z: cz, r: radius });
    this.radarFeatures.labels.push({ x: cx, z: cz - radius - 10, text: 'OASIS' });
    this.addCircleObstacle(cx, cz, radius + 2.0);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const grassRing = new THREE.Mesh(new THREE.CircleGeometry(radius + 16, 28), this.makeDualMaterial(0.16, 0x4b7e34));
    grassRing.rotation.x = -Math.PI / 2;
    grassRing.position.y = 0.014;
    grassRing.receiveShadow = true;

    const shoreRing = new THREE.Mesh(new THREE.CircleGeometry(radius + 5, 28), this.makeDualMaterial(0.24, 0xd4bb88));
    shoreRing.rotation.x = -Math.PI / 2;
    shoreRing.position.y = 0.022;

    const waterMat = this.makeRealisticWaterMaterial({
      deepHex: 0x11586a,
      shallowHex: 0x38b6b8,
      waveScale: 0.22,
      waveSpeed: 0.95,
      glintPower: 68.0,
      flirShade: 0.15,
    });
    const lakeGeo = new THREE.CircleGeometry(radius, 28);
    {
      // Léger dégradé centre clair / berges sombres : un disque uni se lit comme
      // une flaque de plastique bleu.
      const lp = lakeGeo.attributes.position;
      const lc = new Float32Array(lp.count * 3);
      for (let i = 0; i < lp.count; i++) {
        const d = Math.min(1, Math.hypot(lp.getX(i), lp.getY(i)) / Math.max(1, radius));
        const v = 1.10 - d * 0.26;
        lc[i * 3] = v;
        lc[i * 3 + 1] = v;
        lc[i * 3 + 2] = v;
      }
      lakeGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    }
    const lake = new THREE.Mesh(lakeGeo, waterMat);
    lake.rotation.x = -Math.PI / 2;
    lake.position.y = 0.032;

    g.add(grassRing, shoreRing, lake);

    // Couronne dense de palmiers dattiers autour de l'oasis (2 InstancedMesh = 2 draw calls !)
    const pCount = Math.round(radius * 0.95);
    const pTrunks = new THREE.InstancedMesh(this.geoCyl, this.makeDualMaterial(0.20, 0x765a3c), pCount);
    const pCrowns = new THREE.InstancedMesh(this.geoCone, this.makeDualMaterial(0.14, 0x327828), pCount);
    const rand = createRng(Math.abs(Math.round(cx * 31 + cz * 17)) + 19);
    const dummy = this._dummy;
    for (let i = 0; i < pCount; i++) {
      const ang = (i / pCount) * Math.PI * 2 + (rand() - 0.5) * 0.16;
      const dist = radius + 4.5 + rand() * 12.5;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist;
      const s = 0.85 + rand() * 0.65;
      dummy.position.set(px, 4.0 * s, pz);
      dummy.rotation.set(0.08, ang, 0);
      dummy.scale.set(0.68 * s, 8.0 * s, 0.68 * s);
      dummy.updateMatrix();
      pTrunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 8.1 * s, pz);
      dummy.rotation.set(0, ang, Math.PI);
      dummy.scale.set(4.1 * s, 2.2 * s, 4.1 * s);
      dummy.updateMatrix();
      pCrowns.setMatrixAt(i, dummy.matrix);
    }
    pTrunks.instanceMatrix.needsUpdate = true;
    pCrowns.instanceMatrix.needsUpdate = true;
    g.add(pTrunks, pCrowns);

    this.group.add(g);
  },


  /**
   * Océan Atlantique animé + Plage dorée + Rouleaux d'écume (Biome Dakar)
   */
  addAtlanticOcean(coastX = -242) {
    this.oceanWestX = coastX;
    this.radarFeatures.oceanWestX = coastX;
    this.radarFeatures.labels.push({ x: coastX - 68, z: -30, text: 'OCÉAN' });

    const oceanMat = this.makeRealisticWaterMaterial({
      deepHex: 0x082a4c,
      shallowHex: 0x22849e,
      waveScale: 0.062,
      waveSpeed: 1.15,
      glintPower: 96.0,
      flirShade: 0.13,
    });

    // Grande étendue Atlantique à l'Ouest
    const seaW = 920;
    const seaGeo = new THREE.PlaneGeometry(seaW, 2200, 28, 28);
    seaGeo.rotateX(-Math.PI / 2);
    // Dégradé de profondeur : eau claire et chaude près du rivage, bleu profond
    // au large. Sans ça l'océan est une plaque de couleur uniforme.
    {
      const sp = seaGeo.attributes.position;
      const sc = new Float32Array(sp.count * 3);
      for (let i = 0; i < sp.count; i++) {
        const lx = sp.getX(i);
        // lx va de -seaW/2 (large) à +seaW/2 (rivage)
        const t = Math.max(0, Math.min(1, (seaW * 0.5 - lx) / seaW));
        const shallow = 1 - Math.min(1, t * 2.4);
        const deep = Math.max(0, Math.min(1, (t - 0.12) / 0.88));
        const r = 0.72 + shallow * 0.34 - deep * 0.10;
        const g = 0.84 + shallow * 0.24 - deep * 0.14;
        const b = 0.92 + shallow * 0.10 - deep * 0.05;
        sc[i * 3] = r;
        sc[i * 3 + 1] = g;
        sc[i * 3 + 2] = b;
      }
      seaGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    }
    const sea = new THREE.Mesh(seaGeo, oceanMat);
    sea.position.set(coastX - seaW / 2, 0.022, 0);
    this.group.add(sea);

    // Ligne d'écume et vagues déferlantes animées
    const surfMat = new THREE.MeshBasicMaterial({
      map: this.damFoamTexture,
      color: 0x727272,
      transparent: true,
      opacity: 0.78,
    });
    surfMat.userData.flirColor = new THREE.Color(0x727272);
    tagDayStyle(surfMat, 0xf2fbff, 0x000000, this.damFoamTexture, this.dayDamFoamTexture);
    this.dualMaterials.push(surfMat);

    const surf = new THREE.Mesh(new THREE.PlaneGeometry(16, 2200), surfMat);
    surf.rotation.x = -Math.PI / 2;
    surf.position.set(coastX + 2, 0.036, 0);
    this.group.add(surf);

    // Plage de sable doré atlantique
    const beach = new THREE.Mesh(new THREE.PlaneGeometry(34, 2200), this.makeDualMaterial(0.26, 0xe2cca0));
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(coastX + 20, 0.014, 0);
    beach.receiveShadow = true;
    this.group.add(beach);

    // Phare des Mamelles / Cap Vert sur le promontoire Nord-Ouest
    const lh = new THREE.Group();
    lh.position.set(coastX + 18, 0, -245);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.6, 24, 12), this.makeDualMaterial(0.50, 0xf2f0ea));
    base.position.y = 12;
    base.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.9, 5.5, 12), this.makeDualMaterial(0.46, 0xc8382c));
    stripe.position.y = 16;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 3.5, 12), this.makeDualMaterial(0.70, 0x2c3c48));
    cap.position.y = 25.5;
    const lantern = new THREE.Mesh(this.geoSphere, this.makeDualMaterial(1.0, 0xfff2a8, {}, 0xffdd55));
    lantern.scale.setScalar(2.2);
    lantern.position.y = 26.2;
    lh.add(base, stripe, cap, lantern);
    this.beaconLights.push({ mesh: lantern, phase: 0.4 });
    this.group.add(lh);
    this.addCircleObstacle(coastX + 18, -245, 5.5);

    // 3 vedettes & pirogues de pêche en mer au large de Dakar
    const wakeGeo = new THREE.PlaneGeometry(3.8, 12);
    wakeGeo.rotateX(-Math.PI / 2);
    const wakeMat = this.makeDualMaterial(0.64, 0xe8f6fa, { transparent: true, opacity: 0.56 });
    const boatCols = [0xd64828, 0x2e6ca8, 0x4c6252];
    for (let i = 0; i < 3; i++) {
      const bg = new THREE.Group();
      const hull = new THREE.Mesh(this.geoBox, this.makeDualMaterial(0.56, boatCols[i]));
      hull.scale.set(2.8, 1.2, 11.0);
      hull.position.y = 0.6;
      const cab = new THREE.Mesh(this.geoBox, this.makeDualMaterial(0.76, 0xf0f2ee));
      cab.scale.set(2.0, 1.2, 3.2);
      cab.position.set(0, 1.6, 1.0);
      const wake = new THREE.Mesh(wakeGeo, wakeMat);
      wake.position.set(0, 0.04, -10.0);
      bg.add(hull, cab, wake);
      this.group.add(bg);
      this.patrolBoats.push({
        mode: 'ocean',
        group: bg,
        baseX: coastX - 62 - i * 44,
        z: -240 + i * 210,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 6.4 + i * 1.3,
      });
    }
  },


  // ==================== CRATÈRES, DESTRUCTION & ANIMATION ====================

  addCrater(x, z, radius = 6) {
    const craterGroup = new THREE.Group();
    craterGroup.position.set(x, 0.095, z);

    // Texture réaliste de cratère (stries radiales d'éjectas + fosse carbonisée irrégulière)
    const outerMat = new THREE.MeshBasicMaterial({
      map: this.craterTexture || null,
      color: this.craterTexture ? 0xffffff : 0x1c1814,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      map: this.smokePuffTexture || null,
      color: 0xffaa44,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const outer = new THREE.Mesh(this.geoSmokePlane, outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.rotation.z = Math.random() * Math.PI * 2;
    outer.scale.set(radius * 2.55, radius * 2.55, 1);

    const emberCore = new THREE.Mesh(this.geoSmokePlane, innerMat);
    emberCore.rotation.x = -Math.PI / 2;
    emberCore.position.y = 0.02;
    emberCore.scale.set(radius * 1.18, radius * 1.18, 1);

    craterGroup.add(outer, emberCore);
    this.group.add(craterGroup);
    this.craters.push({ group: craterGroup, innerMat, outerMat, age: 0, maxAge: 42 });

    if (this.craters.length > 44) {
      const old = this.craters.shift();
      this.group.remove(old.group);
      this.disposeSubtree(old.group);
    }
  },

  /**
   * Empreintes persistantes de chenilles & pneus blindés au sol (sable, terre, routes)
   */
  addTrackMark(x, z, heading = 0, width = 5.4, length = 7.2) {
    if (!this.trackMarkTexture) return;
    if (!this.trackMarks) this.trackMarks = [];
    const maxTracks = this._isMobileShadow ? 65 : 120;

    const mat = new THREE.MeshBasicMaterial({
      map: this.trackMarkTexture,
      color: this.visualMode === 'DAY' ? 0xffffff : 0x7a7a7a,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.geoSmokePlane, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -heading;
    mesh.position.set(x, 0.065, z);
    mesh.scale.set(width, length, 1);
    this.group.add(mesh);
    this.trackMarks.push({ mesh, mat, age: 0, maxAge: 26 });

    if (this.trackMarks.length > maxTracks) {
      const old = this.trackMarks.shift();
      this.group.remove(old.mesh);
      old.mat.dispose?.();
    }
  }
};
