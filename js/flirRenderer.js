// SPECTRE-130 (DIAMBAR-130) — Moteur WebGL Three.js avec Post-Processing Dual :
// - Mode FLIR Thermique (White Hot / Black Hot, AGC, lueur de bouche, bloom IR, palettes)
// - Mode EFFET JOUR Optique Couleur EO (caméra plein jour haute définition, contraste naturel, bloom solaire/explosions)

import * as THREE from '../assets/vendor/three.module.js';

const FLIR_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FLIR_FRAGMENT_SHADER = `
  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uDayMode;      // 1.0 = Caméra Optique Couleur Jour (EO), 0.0 = FLIR Thermique
  uniform float uInvert;       // 0.0 = White Hot (WHOT), 1.0 = Black Hot (BHOT)
  uniform float uFlash;        // Saturation lumineuse d'impact 105mm
  uniform float uAgcDip;       // Auto-Gain Control : assombrissement adaptatif après boule de feu
  uniform float uMuzzleFlash;  // Lueur sur le bord gauche (canon bâbord AC-130)
  uniform float uSwitchPulse;  // Flash optique lors du changement de capteur
  uniform float uZoomPulse;    // Mise au point optique lors du changement de zoom
  uniform float uZoomFactor;   // 1, 2 ou 4
  uniform float uDamageGlitch; // Interférence vidéo si impact SAM sur le gunship
  uniform float uPalette;      // 0 = FLIR classique, 1 = Phosphore vert, 2 = Ambre tactique
  uniform float uMobileLite;   // 1.0 = Mode éco-thermique mobile (bande passante texture réduite ~45 %)

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float luma(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  // Tone mapping cinématographique ACES Filmic (évite l'écrêtage blanc des explosions & reflets solaires)
  vec3 acesFilm(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  // Le rendu scène est écrit dans une render target linéaire, puis ce quad écrit
  // directement dans le canvas sRGB.
  vec3 linearToSRGB(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  void main() {
    vec2 uv = vUv;

    // Légère courbure optique de la tourelle optronique AN/AAQ-26 / MX-20
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    uv = 0.5 + centered * (1.0 + r2 * 0.038);

    if (uDamageGlitch > 0.01) {
      float tear = hash12(vec2(floor(uv.y * 42.0), floor(uTime * 35.0))) - 0.5;
      uv.x += tear * uDamageGlitch * 0.055;
    }

    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      gl_FragColor = vec4(0.015, 0.022, 0.02, 1.0);
      return;
    }

    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    float blurStep = 1.0 + uZoomPulse * 3.8;

    vec3 colC = texture2D(tDiffuse, uv).rgb;
    vec3 colN = texture2D(tDiffuse, uv + vec2(0.0, texel.y * 1.15 * blurStep)).rgb;
    vec3 colS = texture2D(tDiffuse, uv - vec2(0.0, texel.y * 1.15 * blurStep)).rgb;
    vec3 colE = texture2D(tDiffuse, uv + vec2(texel.x * 1.15 * blurStep, 0.0)).rgb;
    vec3 colW = texture2D(tDiffuse, uv - vec2(texel.x * 1.15 * blurStep, 0.0)).rgb;

    // ================= MODE EFFET JOUR (OPTIQUE COULEUR EO PHOTORÉALISTE ACES) =================
    if (uDayMode > 0.5) {
      // Sur mobile éco-thermique, on évite les 2 lectures texture2D supplémentaires d'aberration chromatique
      vec3 caCol = colC;
      if (uMobileLite < 0.5) {
        vec2 caOff = centered * (0.0022 * r2);
        caCol = vec3(
          texture2D(tDiffuse, clamp(uv + caOff, 0.0, 1.0)).r,
          colC.g,
          texture2D(tDiffuse, clamp(uv - caOff, 0.0, 1.0)).b
        );
      }
      vec3 sharpRgb = clamp(caCol * 1.42 - (colN + colS + colE + colW) * 0.105, 0.0, 2.2);
      vec3 blurRgb = (colC + colN + colS + colE + colW) * 0.2;
      vec3 dayCol = mix(sharpRgb, blurRgb, clamp(uZoomPulse * 0.8, 0.0, 0.8));

      // Flash chaud d'explosion et de bouche bâbord (traité en HDR avant tone-mapping ACES)
      float muzzleGlow = uMuzzleFlash * smoothstep(0.55, 0.0, uv.x) * smoothstep(0.1, 0.95, 1.0 - uv.y * 0.55);
      dayCol += vec3(1.15, 0.78, 0.34) * (muzzleGlow * 0.55 + uFlash * 0.52);

      // Perspective atmosphérique légère (brume chaude d'altitude sur l'horizon supérieur)
      float horizonHaze = smoothstep(0.58, 1.0, uv.y) * 0.09;
      dayCol = mix(dayCol, vec3(0.76, 0.83, 0.88), horizonHaze);

      // Étalonnage photoréaliste ACES Filmic + chaleur solaire Sahel
      dayCol = acesFilm(dayCol * 1.18);
      dayCol *= vec3(1.03, 1.01, 0.97);

      // Léger grain capteur HD & vignettage d'objectif téléobjectif
      float grain = (hash12(floor(gl_FragCoord.xy) + fract(uTime * 18.0) * 90.0) - 0.5) * (0.011 + (uZoomFactor - 1.0) * 0.004);
      dayCol += grain;

      float vig = smoothstep(1.08, 0.30, length(centered * vec2(1.12, 1.02)));
      dayCol *= 0.88 + 0.12 * vig;

      if (uSwitchPulse > 0.01 || uDamageGlitch > 0.01) {
        float pulse = max(uSwitchPulse, uDamageGlitch);
        float bar = smoothstep(0.0, 0.16, abs(sin(uv.y * 38.0 + uTime * 46.0)));
        dayCol = mix(dayCol, vec3(0.58, 0.62, 0.60), pulse * 0.48 * bar);
      }

      gl_FragColor = vec4(linearToSRGB(dayCol), 1.0);
      return;
    }

    // ================= MODE FLIR THERMIQUE MW2 "DEATH FROM ABOVE" (WHOT / BHOT) =================
    float lumC = luma(colC);
    float lumN = luma(colN);
    float lumS = luma(colS);
    float lumE = luma(colE);
    float lumW = luma(colW);

    // Accentuation de contour analogique TV/FLIR (détache les bâtiments, murets, véhicules et fantassins)
    float sharpened = clamp(lumC * 1.64 - (lumN + lumS + lumE + lumW) * 0.16, 0.0, 1.32);
    float blurred = (lumC + lumN + lumS + lumE + lumW) * 0.2;
    float baseLum = mix(sharpened, blurred, clamp(uZoomPulse * 0.85, 0.0, 0.85));

    // Halo de bloom thermique sur les signatures très chaudes (4 taps sur mobile éco-thermique, 8 sur PC)
    float bloom = 0.0;
    if (uMobileLite > 0.5) {
      bloom += smoothstep(0.60, 1.0, luma(texture2D(tDiffuse, uv + vec2( 3.2,  3.2) * texel).rgb));
      bloom += smoothstep(0.60, 1.0, luma(texture2D(tDiffuse, uv + vec2(-3.2,  3.2) * texel).rgb));
      bloom += smoothstep(0.60, 1.0, luma(texture2D(tDiffuse, uv + vec2( 3.2, -3.2) * texel).rgb));
      bloom += smoothstep(0.60, 1.0, luma(texture2D(tDiffuse, uv + vec2(-3.2, -3.2) * texel).rgb));
      bloom *= 0.24;
    } else {
      vec2 offsets[8];
      offsets[0] = vec2( 2.2,  0.0);
      offsets[1] = vec2(-2.2,  0.0);
      offsets[2] = vec2( 0.0,  2.2);
      offsets[3] = vec2( 0.0, -2.2);
      offsets[4] = vec2( 5.0,  5.0);
      offsets[5] = vec2(-5.0,  5.0);
      offsets[6] = vec2( 5.0, -5.0);
      offsets[7] = vec2(-5.0, -5.0);

      for (int i = 0; i < 8; i++) {
        float s = luma(texture2D(tDiffuse, uv + offsets[i] * texel).rgb);
        bloom += smoothstep(0.60, 1.0, s);
      }
      bloom *= 0.125;
    }

    // Auto-Gain Control (AGC) authentique : un tir 105mm/explosion assombrit fortement le décor froid
    // pendant que la boule de feu et la fumée chaude restent blanches incandescentes !
    float agcAdjust = 1.0 - uAgcDip * 0.50 * (1.0 - smoothstep(0.58, 0.94, baseLum));
    float heat = clamp(baseLum * agcAdjust + bloom + uFlash * 0.26, 0.0, 1.0);

    float muzzleGlow = uMuzzleFlash * smoothstep(0.55, 0.0, uv.x) * smoothstep(0.1, 0.95, 1.0 - uv.y * 0.55);
    heat = clamp(heat + muzzleGlow * 0.40, 0.0, 1.0);

    // Courbe de contraste filmique FLIR (noirs profonds + blancs thermiques percutants)
    heat = smoothstep(0.04, 0.955, heat);
    heat = pow(heat, 0.88);

    float val = mix(heat, 1.0 - heat, uInvert);
    val = mix(val, mix(1.0, 0.03, uInvert), clamp(uFlash * 0.42, 0.0, 0.48));

    // Grain capteur IR proportionnel au zoom optique + bruit de ligne entrelacé vidéo analogique
    float grainAmt = 0.026 + (uZoomFactor - 1.0) * 0.011;
    float n = hash12(floor(gl_FragCoord.xy * 0.85) + fract(uTime * 21.3) * 120.0) - 0.5;
    float rowNoise = (hash12(vec2(floor(gl_FragCoord.y * 0.5), floor(uTime * 28.0))) - 0.5) * 0.015;
    val += n * grainAmt + rowNoise;

    // Lignes de balayage CRT/FLIR + légère bande de synchro vidéo descendante
    float scan = sin(gl_FragCoord.y * 1.75) * 0.016;
    float syncBand = smoothstep(0.06, 0.0, abs(fract(uv.y + uTime * 0.09) - 0.5)) * 0.022;
    val -= scan;
    val += syncBand * (1.0 - 2.0 * uInvert);

    float vig = smoothstep(0.95, 0.24, length(centered * vec2(1.16, 1.04)));
    float vigBase = mix(0.018, 0.78, uInvert);
    val = mix(vigBase, val, 0.70 + 0.30 * vig);

    if (uSwitchPulse > 0.01 || uDamageGlitch > 0.01) {
      float pulse = max(uSwitchPulse, uDamageGlitch);
      float bar = smoothstep(0.0, 0.16, abs(sin(uv.y * 38.0 + uTime * 46.0)));
      val = mix(val, 0.52, pulse * 0.55 * bar);
    }

    val = clamp(val, 0.0, 1.0);

    vec3 coldTint = mix(vec3(0.028, 0.040, 0.038), vec3(0.055, 0.068, 0.064), uInvert);
    vec3 hotTint  = mix(vec3(0.94, 0.985, 0.965), vec3(0.915, 0.945, 0.938), uInvert);
    if (uPalette > 0.5 && uPalette < 1.5) {
      coldTint = mix(vec3(0.018, 0.055, 0.030), vec3(0.03, 0.075, 0.042), uInvert);
      hotTint  = mix(vec3(0.68, 1.0, 0.78), vec3(0.76, 0.94, 0.80), uInvert);
    } else if (uPalette >= 1.5) {
      coldTint = mix(vec3(0.055, 0.032, 0.014), vec3(0.08, 0.05, 0.02), uInvert);
      hotTint  = mix(vec3(1.0, 0.86, 0.56), vec3(0.96, 0.84, 0.62), uInvert);
    }
    vec3 finalCol = mix(coldTint, hotTint, val);
    finalCol += vec3(0.0, 0.015, 0.009) * (1.0 - uInvert) * (1.0 - step(0.5, uPalette)) * smoothstep(0.68, 1.0, val);

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export class FlirRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 'DAY'; // 'DAY' | 'WHOT' | 'BHOT'
    this.lastFlirPolarity = 'WHOT';
    this.flash = 0;
    this.agcDip = 0;
    this.muzzleFlash = 0;
    this.switchPulse = 0;
    this.zoomPulse = 0;
    this.damageGlitch = 0;
    this.isMobile = Boolean(
      typeof window !== 'undefined' &&
      (window.Capacitor?.isNativePlatform?.() ||
        window.matchMedia?.('(pointer: coarse)')?.matches ||
        ('ontouchstart' in window && Math.min(window.innerWidth, window.innerHeight) <= 960))
    );
    this.maxPixelRatio = this.isMobile ? 0.95 : 1.35;
    this.dynamicScale = 1.0;
    this.elapsed = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      // Sur mobile, 'default' évite de forcer le gouverneur GPU en mode turbo permanent (anti-chauffe !)
      powerPreference: this.isMobile ? 'default' : 'high-performance',
      alpha: false,
    });
    this.renderer.setClearColor(0x9dc2dc, 1);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    // Sur mobile, PCFShadowMap évite le flou 9-tap PCFSoftShadowMap très gourmand sur GPU Adreno/Mali
    this.renderer.shadowMap.type = this.isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    // Environnement HDR procédural IBL (PMREM) : reflets ciel/soleil/désert réalistes sur tous les matériaux PBR
    this.dayEnvMap = this.createProceduralDayEnvMap();

    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);

    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.floor(w * this.pixelRatio),
      Math.floor(h * this.pixelRatio),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: false,
      }
    );

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = new THREE.ShaderMaterial({
      vertexShader: FLIR_VERTEX_SHADER,
      fragmentShader: FLIR_FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uResolution: { value: new THREE.Vector2(w * this.pixelRatio, h * this.pixelRatio) },
        uTime: { value: 0 },
        uDayMode: { value: 1.0 },
        uInvert: { value: 0.0 },
        uFlash: { value: 0.0 },
        uAgcDip: { value: 0.0 },
        uMuzzleFlash: { value: 0.0 },
        uSwitchPulse: { value: 0.0 },
        uZoomPulse: { value: 0.0 },
        uZoomFactor: { value: 1.0 },
        uDamageGlitch: { value: 0.0 },
        uPalette: { value: 0.0 },
        uMobileLite: { value: this.isMobile ? 1.0 : 0.0 },
      },
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial);
    this.postScene.add(quad);
  }

  /**
   * Génère une carte d'environnement HDR PBR (PMREM) 100 % hors-ligne (< 10 ms) :
   * zénith azur, horizon chaud sahélien, disque solaire brillant et rebond sable/terre.
   */
  createProceduralDayEnvMap() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader?.();
      const envScene = new THREE.Scene();

      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            vec3 sunDir = normalize(vec3(-0.62, 0.46, 0.63));
            float up = clamp(d.y, -1.0, 1.0);
            vec3 sky = mix(vec3(0.92, 0.86, 0.76), vec3(0.24, 0.54, 0.92), pow(max(0.0, up), 0.55));
            vec3 ground = mix(vec3(0.56, 0.44, 0.30), vec3(0.28, 0.22, 0.16), pow(max(0.0, -up), 0.6));
            vec3 col = up >= 0.0 ? sky : ground;
            float sDot = max(0.0, dot(d, sunDir));
            col += vec3(3.2, 2.7, 1.9) * pow(sDot, 48.0);
            col += vec3(0.95, 0.80, 0.56) * pow(sDot, 6.0) * 0.35;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const envSphere = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), skyMat);
      envScene.add(envSphere);

      const rt = pmrem.fromScene(envScene, 0.03);
      skyMat.dispose();
      envSphere.geometry.dispose();
      pmrem.dispose();
      this._envRenderTarget = rt;
      return rt.texture;
    } catch {
      return null;
    }
  }

  setMode(mode) {
    const next = mode === 'DAY' ? 'DAY' : mode === 'BHOT' ? 'BHOT' : 'WHOT';
    if (next !== this.mode) {
      this.mode = next;
      this.switchPulse = 0.85;
    }
    if (next === 'WHOT' || next === 'BHOT') {
      this.lastFlirPolarity = next;
    }
    const isDay = next === 'DAY';
    this.postMaterial.uniforms.uDayMode.value = isDay ? 1.0 : 0.0;
    this.postMaterial.uniforms.uInvert.value = next === 'BHOT' ? 1.0 : 0.0;
    this.renderer.setClearColor(isDay ? 0x9dc2dc : 0x141414, 1);
    return this.mode;
  }

  toggleMode() {
    // Touche [T] : bascule WHOT <-> BHOT (ou quitte DAY vers FLIR WHOT)
    if (this.mode === 'DAY') {
      return this.setMode(this.lastFlirPolarity || 'WHOT');
    }
    return this.setMode(this.mode === 'WHOT' ? 'BHOT' : 'WHOT');
  }

  toggleDayMode() {
    // Touche [V] : bascule instantanée EFFET JOUR (Couleur EO) <-> FLIR Thermique
    if (this.mode === 'DAY') {
      return this.setMode(this.lastFlirPolarity || 'WHOT');
    }
    return this.setMode('DAY');
  }

  triggerFlash(intensity = 0.6) {
    this.flash = Math.min(1.0, Math.max(this.flash, intensity));
    this.agcDip = Math.min(1.0, Math.max(this.agcDip, intensity * 1.15));
  }

  triggerMuzzleFlash(intensity = 0.5) {
    this.muzzleFlash = Math.min(1.0, Math.max(this.muzzleFlash, intensity));
  }

  triggerZoomPulse() {
    this.zoomPulse = 0.9;
  }

  triggerDamageGlitch(intensity = 0.95) {
    this.damageGlitch = Math.min(1.0, Math.max(this.damageGlitch, intensity));
  }

  setPalette(palette = 'classic') {
    const val = palette === 'phosphor' ? 1.0 : palette === 'amber' ? 2.0 : 0.0;
    this.postMaterial.uniforms.uPalette.value = val;
  }

  setQuality(quality = 'high') {
    if (this.isMobile) {
      // Profils anti-chauffe mobile : limite le fillrate GPU tout en gardant un rendu net sur écran 6"
      this.maxPixelRatio = quality === 'performance' ? 0.78 : quality === 'balanced' ? 0.95 : 1.12;
      this.postMaterial.uniforms.uMobileLite.value = quality === 'high' ? 0.0 : 1.0;
    } else {
      this.maxPixelRatio = quality === 'performance' ? 0.85 : quality === 'balanced' ? 1.05 : 1.35;
      this.postMaterial.uniforms.uMobileLite.value = quality === 'performance' ? 1.0 : 0.0;
    }
    this.renderer.shadowMap.enabled = quality !== 'performance';
    this.resize(window.innerWidth, window.innerHeight);
  }

  /**
   * Résolution Dynamique (DRS) : ajuste la render target WebGL à chaud sans coupure visuelle
   */
  setDynamicScale(scale = 1.0) {
    const clamped = Math.max(0.58, Math.min(1.0, Number(scale) || 1.0));
    if (Math.abs(clamped - this.dynamicScale) < 0.02) return;
    this.dynamicScale = clamped;
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const effectiveRatio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio) * this.dynamicScale;
    this.pixelRatio = Math.max(0.55, effectiveRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);

    const rtW = Math.max(1, Math.floor(w * this.pixelRatio));
    const rtH = Math.max(1, Math.floor(h * this.pixelRatio));
    this.renderTarget.setSize(rtW, rtH);
    this.postMaterial.uniforms.uResolution.value.set(rtW, rtH);
  }

  render(scene, camera, dt, zoomFactor = 1) {
    this.elapsed += dt;
    this.flash = Math.max(0, this.flash - dt * 2.8);
    this.agcDip = Math.max(0, this.agcDip - dt * 1.05);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 8.5);
    this.switchPulse = Math.max(0, this.switchPulse - dt * 4.8);
    this.zoomPulse = Math.max(0, this.zoomPulse - dt * 6.5);
    this.damageGlitch = Math.max(0, this.damageGlitch - dt * 1.1);

    const u = this.postMaterial.uniforms;
    u.uTime.value = this.elapsed;
    u.uFlash.value = this.flash;
    u.uAgcDip.value = this.agcDip;
    u.uMuzzleFlash.value = this.muzzleFlash;
    u.uSwitchPulse.value = this.switchPulse;
    u.uZoomPulse.value = this.zoomPulse;
    u.uZoomFactor.value = zoomFactor;
    u.uDamageGlitch.value = this.damageGlitch;

    // Active l'IBL HDR PBR en mode JOUR, coupe totalement les reflets ciel en mode FLIR thermique
    const desiredEnv = this.mode === 'DAY' ? this.dayEnvMap : null;
    if (scene.environment !== desiredEnv) {
      scene.environment = desiredEnv;
    }

    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  dispose() {
    this._envRenderTarget?.dispose?.();
    this.renderTarget.dispose();
    this.postMaterial.dispose();
    this.renderer.dispose();
  }
}
