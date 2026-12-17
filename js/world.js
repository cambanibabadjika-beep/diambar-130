// SPECTRE-130 (DIAMBAR-130 · Forces Armées Sénégalaises) — Théâtre 3D Multi-Biomes HD 60 FPS (Jour + FLIR)
// 5 cartes uniques du Sénégal :
//  - OP-01 'faleme'    (convoy) : Vallée minière & fluviale de la Falémé (latérite, ponts, carrière, train)
//  - OP-02 'kedougou'  (fob)    : Contreforts rocheux de Kédougou / Pays Bassari (falaises rouges, barrage, ferme solaire)
//  - OP-03 'casamance' (lz)     : Casamance tropicale verte (forêt dense, palmiers, mangroves, pirogues, toits rouges)
//  - OP-04 'ferlo'     (fob)    : Désert sahélien du Ferlo (dunes dorées, oasis bleue, troupeaux de zébus, acacias)
//  - OP-05 'dakar'     (fob)    : Côte Atlantique & Métropole Dakar (océan animé, port à conteneurs, cargo, Corniche, tours)
// + Vie ambiante GPU instanciée (taxis dakarois, cars rapides, zébus, villageois, pirogues, oiseaux)
// + Batching GPU agressif (< 450 draw calls statiques) & zéro-collision routes/bâtiments/eau.

import * as THREE from '../assets/vendor/three.module.js';
import {
  createThermalGroundTexture,
  createAsphaltTexture,
  createRunwayTexture,
  createConcreteSlabTexture,
  createBuildingWallTexture,
  createBuildingRoofTexture,
  createCorrugatedMetalTexture,
  createRiverTexture,
  createDamFoamTexture,
  createLampPoolTexture,
  createSmokePuffTexture,
  createDayGroundTexture,
  createDayAsphaltTexture,
  createDayRunwayTexture,
  createDayConcreteTexture,
  createDayWallTexture,
  createDayRoofTexture,
  createDayMetalTexture,
  createDayRiverTexture,
  createDayOceanTexture,
  createDayDamFoamTexture,
  applyTerrainDetailShader,
  createNormalMapFromTexture,
  createCraterTexture,
  createTrackMarkTexture,
} from './worldTextures.js';

// Le monde est découpé en modules (voir js/world/). Cette classe reste la façade :
// elle porte le cycle de vie, la navigation, les obstacles et le scoring de dégâts.
import { makeThermalMaterial, makeHotMaterial, tagDayStyle, enableShadows, buildMergedBoxesGeometry, ridgeHeightNoise, duneHeightNoise } from './world/materials.js';
import { BIOME_PRESETS, normalizeBiomeLayout } from './world/presets.js';
import { terrainMethods } from './world/terrain.js';
import { propsMethods } from './world/props.js';
import { livingMethods } from './world/living.js';
import { navMethods } from './world/nav.js';
import { falemeBiome } from './world/biomes/faleme.js';
import { kedougouBiome } from './world/biomes/kedougou.js';
import { casamanceBiome } from './world/biomes/casamance.js';
import { ferloBiome } from './world/biomes/ferlo.js';
import { dakarBiome } from './world/biomes/dakar.js';

export { makeThermalMaterial, makeHotMaterial };
export { normalizeBiomeLayout };

export class TacticalWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.visualMode = 'DAY'; // 'DAY' | 'WHOT' | 'BHOT'
    this.dayUniform = { value: 1.0 };
    this.timeUniform = { value: 0.0 };
    this.cliffUniformA = { value: new THREE.Color(0x85462c) };
    this.cliffUniformB = { value: new THREE.Color(0xbd7c50) };
    this.skyHorizUniform = { value: new THREE.Color(0xd8c3a5) };
    this.skyZenithUniform = { value: new THREE.Color(0x4382cb) };
    this.activeBiome = BIOME_PRESETS.kedougou;

    this.destructibles = [];
    this.fuelDepots = [];
    this.obstacles = [];
    this.bridgeZs = [];
    this.oases = [];
    this.roadRoutes = { N: [], S: [], E: [], W: [] };
    this.dualMaterials = [];
    this.roadAsphaltClones = [];
    this.roadLayerIndex = 0;
    this.flags = [];
    this.patrolBoats = [];
    this.pivotArms = [];
    this.craters = [];
    this.trackMarks = [];
    this.strobeLights = [];
    this.beaconLights = [];
    this.approachLights = [];
    this.windTurbines = [];
    this.windSocks = [];
    this.fireBarrels = [];
    this.radarDishes = [];
    this.searchlights = [];
    this.smokeSources = [];
    this.smokeParticles = [];
    this.movingTrain = null;
    this.cloudInst = null;
    this.cloudItems = [];
    this.ambientTraffic = [];
    this.trafficBodyInst = null;
    this.trafficCabInst = null;
    this.ambientHerds = [];
    this.herdBodyInst = null;
    this.herdHeadInst = null;
    this.ambientCivilians = [];
    this.civilianInst = null;
    this.ambientBirds = [];
    this.birdInst = null;
    this.convoyWaypoints = [];
    this.radarFeatures = {
      biome: 'kedougou',
      roads: [],
      riverPath: [],
      oceanWestX: null,
      oases: [],
      railX: null,
      runway: null,
      basePos: null,
      lzPos: null,
      labels: [],
    };
    this.activeRiverX = 162;
    this.riverWaterHalfWidth = 15.5;
    this.activeRailX = -278;
    this.oceanWestX = null;
    this.currentLayout = 'kedougou';
    this.elapsed = 0;
    this._dummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();

    // Éclairage Dual optimisé 60 FPS (Soleil Sénégal / Éclairage thermique FLIR)
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.20);
    this.hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x8a6a44, 0.40);
    // Soleil de fin d'après-midi : ~28° d'élévation, azimut ~135°.
    // L'azimut est volontairement décalé d'environ 100° par rapport à celui de la
    // caméra orbitale par défaut (~32°) : sinon le soleil est dans l'axe de visée,
    // les ombres tombent derrière les objets et la carte paraît totalement plate.
    this.dirLight = new THREE.DirectionalLight(0xfff1d6, 1.44);
    this.sunOffset = new THREE.Vector3(-280, 210, 285);
    this.dirLight.position.copy(this.sunOffset);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    // Cadrage resserré (±260 m) : ~2x plus de texels par mètre qu'avant.
    // La shadow map suit le point d'intérêt (voir updateShadowFocus).
    this.shadowHalfExtent = 260;
    this.dirLight.shadow.camera.left = -this.shadowHalfExtent;
    this.dirLight.shadow.camera.right = this.shadowHalfExtent;
    this.dirLight.shadow.camera.top = this.shadowHalfExtent;
    this.dirLight.shadow.camera.bottom = -this.shadowHalfExtent;
    this.dirLight.shadow.camera.near = 20;
    this.dirLight.shadow.camera.far = 900;
    this.dirLight.shadow.bias = -0.00045;
    this.dirLight.shadow.normalBias = 0.08;
    this.dirLight.target.position.set(0, 0, 0);
    this._shadowFocusX = null;
    this._shadowFocusZ = null;
    this.scene.add(this.ambientLight);
    this.scene.add(this.hemiLight);
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);
    this.scene.fog = new THREE.FogExp2(0xcabca4, 0.00020);

    // Géométries partagées (protégées lors du dispose())
    this.geoBox = new THREE.BoxGeometry(1, 1, 1);
    this.geoCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    this.geoCone = new THREE.ConeGeometry(0.65, 1, 7);
    this.geoDodec = new THREE.DodecahedronGeometry(1, 0);
    this.geoSphere = new THREE.SphereGeometry(0.5, 10, 8);
    this.geoSmokePlane = new THREE.PlaneGeometry(1, 1);
    this.sharedGeometries = new Set([
      this.geoBox,
      this.geoCyl,
      this.geoCone,
      this.geoDodec,
      this.geoSphere,
      this.geoSmokePlane,
    ]);

    // Textures FLIR
    this.groundTexture = createThermalGroundTexture();
    this.asphaltTexture = createAsphaltTexture();
    this.runwayTexture = createRunwayTexture();
    this.concreteTexture = createConcreteSlabTexture();
    this.wallTexture = createBuildingWallTexture();
    this.roofTexture = createBuildingRoofTexture();
    this.metalTexture = createCorrugatedMetalTexture();
    this.riverTexture = createRiverTexture();
    this.damFoamTexture = createDamFoamTexture();
    this.lampPoolTexture = createLampPoolTexture();
    this.smokePuffTexture = createSmokePuffTexture();

    // Textures COULEUR EFFET JOUR (4 biomes + océan + 3 façades + 2 toits)
    this.dayGroundTextures = {
      sahel: createDayGroundTexture('sahel'),
      casamance: createDayGroundTexture('casamance'),
      ferlo: createDayGroundTexture('ferlo'),
      dakar: createDayGroundTexture('dakar'),
    };
    this.dayGroundTexture = this.dayGroundTextures.sahel;
    this.dayAsphaltTexture = createDayAsphaltTexture();
    this.dayRunwayTexture = createDayRunwayTexture();
    this.dayConcreteTexture = createDayConcreteTexture();
    this.dayWallOchre = createDayWallTexture('ochre');
    this.dayWallDakar = createDayWallTexture('dakar');
    this.dayWallTerracotta = createDayWallTexture('terracotta');
    this.dayRoofTerrace = createDayRoofTexture('terrace');
    this.dayRoofTile = createDayRoofTexture('tile');
    this.dayMetalTexture = createDayMetalTexture();
    this.dayRiverTexture = createDayRiverTexture();
    this.dayOceanTexture = createDayOceanTexture();
    this.dayDamFoamTexture = createDayDamFoamTexture();

    // Palier 1 Photoréalisme : vraies Normal Maps tangent-space PBR (Sobel) + cratère HD + empreintes chenilles
    this.wallNormalMap = createNormalMapFromTexture(this.dayWallOchre, 2.8);
    this.roofNormalMap = createNormalMapFromTexture(this.dayRoofTile, 3.0);
    this.metalNormalMap = createNormalMapFromTexture(this.dayMetalTexture, 3.1);
    this.concreteNormalMap = createNormalMapFromTexture(this.dayConcreteTexture, 2.2);
    this.asphaltNormalMap = createNormalMapFromTexture(this.dayAsphaltTexture, 2.4);
    this.craterTexture = createCraterTexture();
    this.trackMarkTexture = createTrackMarkTexture();

    this.sharedTextures = new Set([
      this.groundTexture, this.asphaltTexture, this.runwayTexture, this.concreteTexture,
      this.wallTexture, this.roofTexture, this.metalTexture, this.riverTexture,
      this.damFoamTexture, this.lampPoolTexture, this.smokePuffTexture,
      this.dayGroundTextures.sahel, this.dayGroundTextures.casamance,
      this.dayGroundTextures.ferlo, this.dayGroundTextures.dakar,
      this.dayAsphaltTexture, this.dayRunwayTexture, this.dayConcreteTexture,
      this.dayWallOchre, this.dayWallDakar, this.dayWallTerracotta,
      this.dayRoofTerrace, this.dayRoofTile,
      this.dayMetalTexture, this.dayRiverTexture, this.dayOceanTexture, this.dayDamFoamTexture,
      this.wallNormalMap, this.roofNormalMap, this.metalNormalMap,
      this.concreteNormalMap, this.asphaltNormalMap, this.craterTexture, this.trackMarkTexture,
    ].filter(Boolean));

    // Matériaux partagés PBR (véritables normalMap + roughness + metalness) à double style Jour / FLIR
    this.matWallOchre = tagDayStyle(
      makeThermalMaterial(0.52, { map: this.wallTexture, normalMap: this.wallNormalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.74, metalness: 0.06 }),
      0xf2e4ce, 0x0c0a07, this.wallTexture, this.dayWallOchre
    );
    this.matWallDakar = tagDayStyle(
      makeThermalMaterial(0.54, { map: this.wallTexture, normalMap: this.wallNormalMap, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.36, metalness: 0.30 }),
      0xf4f4f0, 0x0a0d10, this.wallTexture, this.dayWallDakar
    );
    this.matWallTerracotta = tagDayStyle(
      makeThermalMaterial(0.50, { map: this.wallTexture, normalMap: this.wallNormalMap, normalScale: new THREE.Vector2(1.25, 1.25), roughness: 0.76, metalness: 0.05 }),
      0xe6c3a0, 0x0e0805, this.wallTexture, this.dayWallTerracotta
    );
    this.matBuildingWall = this.matWallOchre;

    this.matRoofTerrace = tagDayStyle(
      makeThermalMaterial(0.54, { map: this.roofTexture, normalMap: this.concreteNormalMap, normalScale: new THREE.Vector2(0.95, 0.95), roughness: 0.78, metalness: 0.06 }),
      0xdfcfb9, 0x0a0806, this.roofTexture, this.dayRoofTerrace
    );
    this.matRoofTile = tagDayStyle(
      makeThermalMaterial(0.50, { map: this.roofTexture, normalMap: this.roofNormalMap, normalScale: new THREE.Vector2(1.35, 1.35), roughness: 0.64, metalness: 0.08 }),
      0xd87c54, 0x0c0503, this.roofTexture, this.dayRoofTile
    );
    this.matBuildingRoof = this.matRoofTerrace;

    this.matParapetOchre = tagDayStyle(makeThermalMaterial(0.32, { roughness: 0.80, metalness: 0.04 }), 0xc5aa86, 0x060504);
    this.matParapetDakar = tagDayStyle(makeThermalMaterial(0.34, { roughness: 0.58, metalness: 0.12 }), 0xdadcd8, 0x060708);
    this.matParapetTerracotta = tagDayStyle(makeThermalMaterial(0.32, { roughness: 0.80, metalness: 0.04 }), 0xbf916e, 0x080403);
    this.matRoofGear = tagDayStyle(makeThermalMaterial(0.62, { roughness: 0.34, metalness: 0.68 }), 0xb8c2c8, 0x040608);

    this.matMetalCorrugated = tagDayStyle(
      makeThermalMaterial(0.56, { map: this.metalTexture, normalMap: this.metalNormalMap, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.30, metalness: 0.68 }),
      0xc7d0d6, 0x080a0c, this.metalTexture, this.dayMetalTexture
    );
    this.matMetalDark = tagDayStyle(
      makeThermalMaterial(0.42, { map: this.metalTexture, normalMap: this.metalNormalMap, normalScale: new THREE.Vector2(1.25, 1.25), roughness: 0.34, metalness: 0.62 }),
      0x6b7768, 0x050705, this.metalTexture, this.dayMetalTexture
    );
    this.matConcrete = tagDayStyle(
      makeThermalMaterial(0.44, { map: this.concreteTexture, normalMap: this.concreteNormalMap, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.78, metalness: 0.04 }),
      0xd5cec0, 0x080706, this.concreteTexture, this.dayConcreteTexture
    );
    this.matRunway = tagDayStyle(
      makeThermalMaterial(0.52, { map: this.runwayTexture, normalMap: this.asphaltNormalMap, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.60, metalness: 0.08 }),
      0xdad6ce, 0x070707, this.runwayTexture, this.dayRunwayTexture
    );
    this.matAsphalt = tagDayStyle(
      makeThermalMaterial(0.50, { map: this.asphaltTexture, normalMap: this.asphaltNormalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.52, metalness: 0.08 }),
      0xced2d6, 0x060708, this.asphaltTexture, this.dayAsphaltTexture
    );

    this.sharedMaterials = new Set([
      this.matWallOchre,
      this.matWallDakar,
      this.matWallTerracotta,
      this.matRoofTerrace,
      this.matRoofTile,
      this.matParapetOchre,
      this.matParapetDakar,
      this.matParapetTerracotta,
      this.matRoofGear,
      this.matMetalCorrugated,
      this.matMetalDark,
      this.matConcrete,
      this.matRunway,
      this.matAsphalt,
    ]);
  }


  makeDualMaterial(heat, dayColorHex, extra = {}, dayEmissiveHex = 0x000000, flirMap = null, dayMap = null) {
    const mat = makeThermalMaterial(heat, extra);
    tagDayStyle(mat, dayColorHex, dayEmissiveHex, flirMap, dayMap);
    this.applyModeToMaterial(mat, this.visualMode === 'DAY');
    this.dualMaterials.push(mat);
    return mat;
  }


  applyModeToMaterial(mat, isDay) {
    if (!mat) return;
    if (isDay) {
      if (mat.userData.dayColor && mat.color) mat.color.copy(mat.userData.dayColor);
      if (mat.userData.dayEmissive && mat.emissive) mat.emissive.copy(mat.userData.dayEmissive);
      if (mat.isMeshStandardMaterial) {
        mat.roughness = mat.userData.dayRoughness ?? 0.78;
        mat.metalness = mat.userData.dayMetalness ?? 0.08;
        mat.envMapIntensity = mat.userData.dayEnvIntensity ?? 0.95;
        if (mat.normalMap && mat.normalScale) mat.normalScale.set(1.2, 1.2);
      }
      if (mat.userData.dayMap && mat.map !== mat.userData.dayMap) {
        mat.map = mat.userData.dayMap;
        mat.needsUpdate = true;
      }
    } else {
      if (mat.userData.flirColor && mat.color) mat.color.copy(mat.userData.flirColor);
      if (mat.userData.flirEmissive && mat.emissive) mat.emissive.copy(mat.userData.flirEmissive);
      if (mat.isMeshStandardMaterial) {
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.0;
        if (mat.normalMap && mat.normalScale) mat.normalScale.set(0.32, 0.32);
      }
      if (mat.userData.flirMap && mat.map !== mat.userData.flirMap) {
        mat.map = mat.userData.flirMap;
        mat.needsUpdate = true;
      }
    }
  }


  applyLivingInstanceColors(isDay) {
    const c = this._tmpColor;
    if (this.trafficBodyInst && this.trafficCabInst) {
      for (let i = 0; i < this.ambientTraffic.length; i++) {
        const v = this.ambientTraffic[i];
        c.setHex(isDay ? v.bodyHex : 0xffffff);
        this.trafficBodyInst.setColorAt(i, c);
        c.setHex(isDay ? v.cabHex : 0xffffff);
        this.trafficCabInst.setColorAt(i, c);
      }
      if (this.trafficBodyInst.instanceColor) this.trafficBodyInst.instanceColor.needsUpdate = true;
      if (this.trafficCabInst.instanceColor) this.trafficCabInst.instanceColor.needsUpdate = true;
    }
    if (this.herdBodyInst && this.herdHeadInst) {
      for (let i = 0; i < this.ambientHerds.length; i++) {
        const h = this.ambientHerds[i];
        c.setHex(isDay ? h.coatHex : 0xffffff);
        this.herdBodyInst.setColorAt(i, c);
        this.herdHeadInst.setColorAt(i, c);
      }
      if (this.herdBodyInst.instanceColor) this.herdBodyInst.instanceColor.needsUpdate = true;
      if (this.herdHeadInst.instanceColor) this.herdHeadInst.instanceColor.needsUpdate = true;
    }
    if (this.civilianInst) {
      for (let i = 0; i < this.ambientCivilians.length; i++) {
        c.setHex(isDay ? this.ambientCivilians[i].colorHex : 0xffffff);
        this.civilianInst.setColorAt(i, c);
      }
      if (this.civilianInst.instanceColor) this.civilianInst.instanceColor.needsUpdate = true;
    }
  }


  setVisualMode(mode = 'DAY') {
    this.visualMode = mode === 'DAY' ? 'DAY' : mode === 'BHOT' ? 'BHOT' : 'WHOT';
    const isDay = this.visualMode === 'DAY';
    this.dayUniform.value = isDay ? 1.0 : 0.0;
    const bp = this.activeBiome || BIOME_PRESETS.kedougou;

    if (isDay) {
      // Éclairage PBR haute dynamique : faible ambiant plat (remplacé par IBL PMREM ciel+soleil),
      // soleil rasant vif pour des ombres portées profondes et un contraste photoréaliste !
      this.ambientLight.intensity = 0.09;
      this.hemiLight.color.setHex(bp.hemiSky);
      this.hemiLight.groundColor.setHex(bp.hemiGround);
      this.hemiLight.intensity = 0.42;
      this.dirLight.color.setHex(bp.sunColor);
      this.dirLight.intensity = bp.sunIntensity * 1.22;
      this.scene.fog.color.setHex(bp.fogHex);
      this.scene.fog.density = bp.fogDensity;
    } else {
      this.ambientLight.intensity = 0.50;
      this.hemiLight.intensity = 0.0;
      this.dirLight.color.setHex(0xffffff);
      this.dirLight.intensity = 1.04;
      this.scene.fog.color.setHex(0x111111);
      this.scene.fog.density = 0.00025;
    }

    for (const mat of this.sharedMaterials) {
      this.applyModeToMaterial(mat, isDay);
    }
    for (const mat of this.dualMaterials) {
      this.applyModeToMaterial(mat, isDay);
    }
    for (const entry of this.roadAsphaltClones) {
      entry.mat.map = isDay ? entry.dayTex : entry.flirTex;
      entry.mat.color.setHex(isDay ? 0xd2d5d8 : entry.flirShade);
      entry.mat.emissive.setHex(isDay ? 0x0a0b0d : entry.flirEmissive);
      entry.mat.needsUpdate = true;
    }
    for (const sl of this.searchlights) {
      sl.mesh.visible = !isDay;
    }
    this.applyLivingInstanceColors(isDay);
  }


  setShadowQuality(quality = 'high', isMobile = false) {
    this._isMobileShadow = Boolean(isMobile);
    if (quality === 'performance') {
      this.dirLight.castShadow = false;
    } else {
      this.dirLight.castShadow = true;
      // Ombres nettes HD : 1024 px en Équilibré mobile (au lieu de 512 px pixellisé) et 2048 px en Haute PC
      const sz = isMobile
        ? quality === 'balanced'
          ? 1024
          : 1536
        : quality === 'balanced'
        ? 1024
        : 2048;
      if (this.dirLight.shadow.mapSize.width !== sz) {
        this.dirLight.shadow.mapSize.set(sz, sz);
        if (this.dirLight.shadow.map) {
          this.dirLight.shadow.map.dispose();
          this.dirLight.shadow.map = null;
        }
      }
      this.shadowHalfExtent = isMobile ? (quality === 'balanced' ? 185 : 220) : quality === 'balanced' ? 200 : 260;
      const cam = this.dirLight.shadow.camera;
      cam.left = -this.shadowHalfExtent;
      cam.right = this.shadowHalfExtent;
      cam.top = this.shadowHalfExtent;
      cam.bottom = -this.shadowHalfExtent;
      cam.updateProjectionMatrix();
      this._shadowFocusX = null;
      this._shadowFocusZ = null;
    }
  }


  // Recentre la shadow map sur la zone d'intérêt (joueur / caméra).
  // Le pas de quantification vaut un texel de shadow map : plus grand, les ombres
  // sautent visiblement ; plus fin, elles scintillent quand on se déplace.
  updateShadowFocus(focusX = 0, focusZ = 0) {
    const light = this.dirLight;
    if (!light || !light.castShadow) return;
    const mapSize = light.shadow.mapSize.width || 2048;
    const baseSnap = Math.max(0.05, (this.shadowHalfExtent * 2) / mapSize);
    const snap = this._isMobileShadow ? Math.max(2.0, baseSnap * 3) : baseSnap;
    const qx = Math.round(focusX / snap) * snap;
    const qz = Math.round(focusZ / snap) * snap;
    if (qx === this._shadowFocusX && qz === this._shadowFocusZ) return;
    this._shadowFocusX = qx;
    this._shadowFocusZ = qz;
    const o = this.sunOffset;
    light.target.position.set(qx, 0, qz);
    light.position.set(qx + o.x, o.y, qz + o.z);
    light.target.updateMatrixWorld();
    light.updateMatrixWorld();
  }


  disposeSubtree(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.geometry && !this.sharedGeometries.has(obj.geometry)) {
        obj.geometry.dispose?.();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (this.sharedMaterials.has(m)) continue;
          if (m.map && !this.sharedTextures.has(m.map)) m.map.dispose?.();
          m.dispose?.();
        }
      }
    });
  }


  clear() {
    for (const entry of this.roadAsphaltClones) {
      entry.flirTex.dispose?.();
      entry.dayTex.dispose?.();
    }
    this.roadAsphaltClones = [];

    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      this.disposeSubtree(child);
    }
    this.destructibles = [];
    this.fuelDepots = [];
    this.obstacles = [];
    this.bridgeZs = [];
    this.oases = [];
    this.roadRoutes = { N: [], S: [], E: [], W: [] };
    this.dualMaterials = [];
    this.roadLayerIndex = 0;
    this.flags = [];
    this.patrolBoats = [];
    this.pivotArms = [];
    this.craters = [];
    this.trackMarks = [];
    this.strobeLights = [];
    this.beaconLights = [];
    this.approachLights = [];
    this.windTurbines = [];
    this.windSocks = [];
    this.fireBarrels = [];
    this.radarDishes = [];
    this.searchlights = [];
    this.smokeSources = [];
    this.smokeParticles = [];
    this.movingTrain = null;
    this.cloudInst = null;
    this.cloudItems = [];
    this.ambientTraffic = [];
    this.trafficBodyInst = null;
    this.trafficCabInst = null;
    this.ambientHerds = [];
    this.herdBodyInst = null;
    this.herdHeadInst = null;
    this.ambientCivilians = [];
    this.civilianInst = null;
    this.ambientBirds = [];
    this.birdInst = null;
    this.oceanWestX = null;
    this.radarFeatures = {
      biome: this.currentLayout,
      roads: [],
      riverPath: [],
      oceanWestX: null,
      oases: [],
      railX: null,
      runway: null,
      basePos: null,
      lzPos: null,
      labels: [],
    };
  }


  // ==================== REGISTRE D'OBSTACLES & NAVIGATION ROUTIÈRE RÉALISTE ====================

  addBoxObstacle(cx, cz, w, d, destructibleRef = null) {
    this.obstacles.push({
      kind: 'box',
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      destructibleRef,
    });
  }


  addCircleObstacle(cx, cz, r, destructibleRef = null) {
    this.obstacles.push({
      kind: 'circle',
      cx,
      cz,
      r,
      destructibleRef,
    });
  }


  /**
   * Retourne vrai si (x, z) empiète sur l'Océan Atlantique, une Oasis ou le lit d'une rivière EN DEHORS des ponts
   */
  isBlockedByWater(x, z, radius = 2.0) {
    if (typeof this.oceanWestX === 'number' && x < this.oceanWestX + 6.0 + radius) {
      return true;
    }
    for (const oa of this.oases) {
      if (Math.hypot(x - oa.x, z - oa.z) < oa.r + radius) {
        return true;
      }
    }
    if (typeof this.activeRiverX === 'number') {
      for (const bz of this.bridgeZs) {
        if (Math.abs(z - bz) <= 9.8) return false; // Passage autorisé sur le pont !
      }
      const rx = this.getRiverCenterX(z, this.activeRiverX);
      const halfWater = this.getRiverHalfWidth(z, this.riverWaterHalfWidth + 2.0);
      if (Math.abs(x - rx) < halfWater + radius) return true;
    }
    return false;
  }


  getRiverHalfWidth(z, baseHalf = 15.5) {
    if (typeof this.activeRiverX !== 'number') return 0;
    if (z >= -285) return baseHalf;
    const t = Math.min(1, (-285 - z) / 210);
    const s = t * t * (3 - 2 * t);
    return baseHalf + s * 32.0;
  }


  isPointBlocked(x, z, radius = 2.2) {
    if (this.isBlockedByWater(x, z, radius)) return true;
    for (const obs of this.obstacles) {
      if (obs.destructibleRef && obs.destructibleRef.destroyed) continue;
      if (obs.kind === 'box') {
        if (
          x + radius > obs.minX &&
          x - radius < obs.maxX &&
          z + radius > obs.minZ &&
          z - radius < obs.maxZ
        ) {
          return true;
        }
      } else {
        if (Math.hypot(x - obs.cx, z - obs.cz) < obs.r + radius) {
          return true;
        }
      }
    }
    return false;
  }


  resolveObstacles(x, z, radius = 2.2) {
    let rx = x;
    let rz = z;

    for (let iter = 0; iter < 3; iter++) {
      // 1a. Océan Atlantique à l'Ouest (biome Dakar)
      if (typeof this.oceanWestX === 'number') {
        const minLandX = this.oceanWestX + 7.0 + radius;
        if (rx < minLandX) rx = minLandX;
      }

      // 1b. Lit de la rivière sauf sur un pont
      if (typeof this.activeRiverX === 'number') {
        let onBridge = false;
        for (const bz of this.bridgeZs) {
          if (Math.abs(rz - bz) <= 9.8) {
            onBridge = true;
            break;
          }
        }
        if (!onBridge) {
          const riverCx = this.getRiverCenterX(rz, this.activeRiverX);
          const halfRiver = this.getRiverHalfWidth(rz, this.riverWaterHalfWidth + 2.3) + radius;
          const diff = rx - riverCx;
          if (Math.abs(diff) < halfRiver) {
            rx = riverCx + (diff >= 0 ? halfRiver : -halfRiver);
          }
        }
      }

      // 2. Obstacles AABB / Cercle (bâtiments, murs, oasis, hangars, citernes)
      for (const obs of this.obstacles) {
        if (obs.destructibleRef && obs.destructibleRef.destroyed) continue;
        if (obs.kind === 'box') {
          const minX = obs.minX - radius;
          const maxX = obs.maxX + radius;
          const minZ = obs.minZ - radius;
          const maxZ = obs.maxZ + radius;
          if (rx > minX && rx < maxX && rz > minZ && rz < maxZ) {
            const penLeft = rx - minX;
            const penRight = maxX - rx;
            const penTop = rz - minZ;
            const penBottom = maxZ - rz;
            const m = Math.min(penLeft, penRight, penTop, penBottom);
            if (m === penLeft) rx = minX - 0.05;
            else if (m === penRight) rx = maxX + 0.05;
            else if (m === penTop) rz = minZ - 0.05;
            else rz = maxZ + 0.05;
          }
        } else {
          const dx = rx - obs.cx;
          const dz = rz - obs.cz;
          const d = Math.hypot(dx, dz);
          const minD = obs.r + radius;
          if (d < minD) {
            const nx = d > 0.001 ? dx / d : 1;
            const nz = d > 0.001 ? dz / d : 0;
            rx = obs.cx + nx * (minD + 0.05);
            rz = obs.cz + nz * (minD + 0.05);
          }
        }
      }
    }

    const minBoundX = typeof this.oceanWestX === 'number' ? this.oceanWestX + 7.5 + radius : -415;
    rx = Math.max(minBoundX, Math.min(415, rx));
    rz = Math.max(-415, Math.min(415, rz));
    return { x: rx, z: rz };
  }


  steerDirection(x, z, dirX, dirZ, radius = 2.4) {
    const baseAngle = Math.atan2(dirZ, dirX);
    const lookNear = Math.max(5.5, radius * 2.2);
    const lookFar = Math.max(12.5, radius * 4.2);

    const probeBlocked = (ang) => {
      const cx = Math.cos(ang);
      const cz = Math.sin(ang);
      return (
        this.isPointBlocked(x + cx * lookNear, z + cz * lookNear, radius) ||
        this.isPointBlocked(x + cx * lookFar, z + cz * lookFar, radius)
      );
    };

    if (!probeBlocked(baseAngle)) {
      return { ux: dirX, uz: dirZ, steered: false };
    }

    const testAngles = [0.45, -0.45, 0.85, -0.85, 1.25, -1.25, 1.65, -1.65, 2.1, -2.1];
    for (const delta of testAngles) {
      const cand = baseAngle + delta;
      if (!probeBlocked(cand)) {
        return { ux: Math.cos(cand), uz: Math.sin(cand), steered: true };
      }
    }
    return { ux: dirX, uz: dirZ, steered: false };
  }


  getApproachPlan(side = 'N', isVehicle = true) {
    const bucket = this.roadRoutes[side] || this.roadRoutes.N || [];
    if (bucket.length === 0) {
      const fallback = this.resolveObstacles(0, -340, isVehicle ? 4.5 : 2.0);
      return { x: fallback.x, z: fallback.z, route: [{ x: 0, z: 0 }] };
    }

    const chosen = bucket[Math.floor(Math.random() * bucket.length)];
    const start = chosen[0];
    const next = chosen[1] || start;
    const dx = next.x - start.x;
    const dz = next.z - start.z;
    const len = Math.hypot(dx, dz) || 1;
    const perpX = -dz / len;
    const perpZ = dx / len;
    const laneJitter = isVehicle ? (Math.random() - 0.5) * 4.8 : (Math.random() - 0.5) * 12.0;
    const alongJitter = Math.random() * 16.0;

    const rawX = start.x + (dx / len) * alongJitter + perpX * laneJitter;
    const rawZ = start.z + (dz / len) * alongJitter + perpZ * laneJitter;
    const clean = this.resolveObstacles(rawX, rawZ, isVehicle ? 4.2 : 1.8);

    const laneOff = isVehicle ? (Math.random() - 0.5) * 3.6 : (Math.random() - 0.5) * 7.5;
    const route = chosen.slice(1).map((pt, idx, arr) => {
      const prev = idx === 0 ? start : arr[idx - 1];
      const sdx = pt.x - prev.x;
      const sdz = pt.z - prev.z;
      const slen = Math.hypot(sdx, sdz) || 1;
      const px = -sdz / slen;
      const pz = sdx / slen;
      const nearBridge = this.bridgeZs.some((bz) => Math.abs(pt.z - bz) < 14);
      const off = nearBridge ? laneOff * 0.30 : laneOff;
      const safe = this.resolveObstacles(pt.x + px * off, pt.z + pz * off, isVehicle ? 3.8 : 1.6);
      return { x: safe.x, z: safe.z };
    });

    return { x: clean.x, z: clean.z, route };
  }


  build(layout = 'kedougou') {
    const biomeId = normalizeBiomeLayout(layout);
    const preset = BIOME_PRESETS[biomeId];
    this.currentLayout = biomeId;
    this.activeBiome = preset;
    this.clear();

    this.radarFeatures.biome = biomeId;
    this.cliffUniformA.value.setHex(preset.cliffA);
    this.cliffUniformB.value.setHex(preset.cliffB);
    this.skyHorizUniform.value.setHex(preset.skyHoriz);
    this.skyZenithUniform.value.setHex(preset.skyZenith);
    this.riverWaterHalfWidth = preset.riverHalfWidth || 15.5;

    if (biomeId === 'faleme') {
      this.activeRiverX = 158;
      this.activeRailX = -298;
      this.oceanWestX = null;
    } else if (biomeId === 'kedougou') {
      this.activeRiverX = 162;
      this.activeRailX = -278;
      this.oceanWestX = null;
    } else if (biomeId === 'casamance') {
      this.activeRiverX = 248;
      this.activeRailX = -285;
      this.oceanWestX = null;
    } else if (biomeId === 'ferlo') {
      this.activeRiverX = null;
      this.activeRailX = -285;
      this.oceanWestX = null;
    } else if (biomeId === 'dakar') {
      this.activeRiverX = null;
      this.activeRailX = null;
      this.oceanWestX = -242;
    }

    this.addSkyDome();
    this.buildSculptedValleyTerrain();

    let livingConfig = { trafficLoops: [], herdSpots: [], civSpots: [] };
    if (biomeId === 'faleme') {
      livingConfig = this.buildFalemeMap();
    } else if (biomeId === 'kedougou') {
      livingConfig = this.buildKedougouMap();
    } else if (biomeId === 'casamance') {
      livingConfig = this.buildCasamanceMap();
    } else if (biomeId === 'ferlo') {
      livingConfig = this.buildFerloMap();
    } else if (biomeId === 'dakar') {
      livingConfig = this.buildDakarMap();
    }

    this.buildInstancedDetails(biomeId);
    this.addDeathFromAboveBattlefieldProps(biomeId);
    this.buildLivingWorld(biomeId, livingConfig);
    this.buildNavGrid();
    this.buildSmokePool();
    this.buildAltitudeClouds();
    this.setVisualMode(this.visualMode);
  }


  damageBuildings(x, z, radius, damage) {
    let collapsed = 0;
    const detonatedDepots = [];
    for (const b of this.destructibles) {
      if (b.destroyed) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= radius + b.radius) {
        const falloff = Math.max(0.25, 1 - d / (radius + b.radius + 4));
        b.hp -= damage * falloff;
        if (b.hp <= 0) {
          b.destroyed = true;
          collapsed++;
          this.collapseBuilding(b);
          if (b.isFuelDepot) detonatedDepots.push({ x: b.x, z: b.z });
        }
      }
    }
    return { collapsed, detonatedDepots };
  }


  collapseBuilding(b) {
    this.group.remove(b.group);
    this.disposeSubtree(b.group);
    const rubble = new THREE.Group();
    rubble.position.set(b.x, 0, b.z);
    const matDark = this.makeDualMaterial(0.20, 0x5c5248);
    const matHot = this.makeDualMaterial(b.isFuelDepot ? 0.94 : 0.78, 0xd45a1e, {}, 0x802808);

    const darkBoxes = [];
    const hotBoxes = [];
    for (let i = 0; i < 8; i++) {
      const sz = 1.4 + Math.random() * 2.2;
      const box = [
        (Math.random() - 0.5) * b.w * 0.72,
        0.7 + Math.random() * 1.0,
        (Math.random() - 0.5) * b.d * 0.72,
        sz * 1.25, sz * 0.65, sz * 1.1,
      ];
      (i < 3 ? hotBoxes : darkBoxes).push(box);
    }
    rubble.add(
      new THREE.Mesh(buildMergedBoxesGeometry(darkBoxes), matDark),
      new THREE.Mesh(buildMergedBoxesGeometry(hotBoxes), matHot)
    );
    this.group.add(rubble);
    this.unblockNavAround?.(b.x, b.z, Math.max(b.w, b.d) * 0.7 + 10);
  }


  update(dt) {
    this.elapsed += dt;
    this.timeUniform.value = this.elapsed;

    for (const dish of this.radarDishes) dish.rotation.y += dt * 1.45;
    for (const wt of this.windTurbines) wt.rotor.rotation.z -= dt * wt.speed;
    for (const ws of this.windSocks) ws.sock.rotation.y = Math.sin(this.elapsed * 3.8 + ws.phase) * 0.22;
    for (const fl of this.flags) fl.pivot.rotation.y = 0.4 + Math.sin(this.elapsed * 3.4 + fl.phase) * 0.28;
    for (const pa of this.pivotArms) pa.arm.rotation.y += dt * pa.speed;

    // Bateaux : patrouille fluviale (rivière / pirogues) OU croisière côtière (Océan Atlantique)
    for (const pb of this.patrolBoats) {
      pb.z += pb.dir * pb.speed * dt;
      if (pb.z > 430) pb.dir = -1;
      if (pb.z < -235) pb.dir = 1;
      if (pb.mode === 'ocean') {
        const bx = pb.baseX + Math.sin(this.elapsed * 0.35 + pb.baseX) * 6;
        pb.group.position.set(bx, 0.08 + Math.sin(this.elapsed * 2.4) * 0.14, pb.z);
        pb.group.rotation.y = pb.dir > 0 ? 0 : Math.PI;
      } else {
        const bx = this.getRiverCenterX(pb.z, pb.baseX) + (pb.offsetX || 0);
        const aheadZ = pb.z + pb.dir * 6.0;
        const aheadX = this.getRiverCenterX(aheadZ, pb.baseX) + (pb.offsetX || 0);
        pb.group.position.set(bx, 0.05, pb.z);
        pb.group.rotation.y = Math.atan2(aheadX - bx, aheadZ - pb.z);
      }
    }

    if (this.riverTexture) this.riverTexture.offset.y -= dt * 0.18;
    if (this.dayRiverTexture) this.dayRiverTexture.offset.y -= dt * 0.18;
    if (this.dayOceanTexture) {
      this.dayOceanTexture.offset.x += dt * 0.045;
      this.dayOceanTexture.offset.y -= dt * 0.06;
    }
    if (this.damFoamTexture) this.damFoamTexture.offset.y += dt * 0.95;
    if (this.dayDamFoamTexture) this.dayDamFoamTexture.offset.y += dt * 0.95;

    if (this.movingTrain) {
      this.movingTrain.z += this.movingTrain.speed * dt;
      if (this.movingTrain.z < -760) this.movingTrain.z = 760;
      if (this.movingTrain.z > 760) this.movingTrain.z = -760;
      this.movingTrain.group.position.z = this.movingTrain.z;
      this.movingTrain.smokeSource.z = this.movingTrain.z - 76;
    }

    for (const sl of this.searchlights) {
      const a = sl.baseAngle + Math.sin(this.elapsed * 0.55 + sl.phase) * 0.65;
      sl.mesh.position.set(sl.originX + Math.cos(a) * sl.radius, 0.08, sl.originZ + Math.sin(a) * sl.radius);
    }

    for (const sp of this.smokeParticles) {
      sp.phase = (sp.phase + dt * sp.src.rate * 0.34) % 1.0;
      const p = sp.phase;
      sp.mesh.position.set(
        sp.src.x + 28 * p,
        sp.src.y + p * 34,
        sp.src.z + (8 + sp.driftAngle * 18) * p
      );
      const sz = sp.src.scale * (0.65 + p * 2.45);
      sp.mesh.scale.set(sz, sz, 1);
      sp.mesh.rotation.z = p * 1.4 + sp.driftAngle * 3.0;
      sp.mat.opacity = Math.sin(p * Math.PI) * 0.44;
    }

    for (const st of this.strobeLights) {
      // Impulsion double-flash IR authentique MW2 "Death From Above" (BLINK-BLINK... pause)
      const cyc = (this.elapsed + st.phase) % 1.45;
      const pulseA = cyc < 0.11;
      const pulseB = cyc > 0.21 && cyc < 0.32;
      const on = pulseA || pulseB;
      st.mesh.visible = on;
      if (st.halo) st.halo.visible = on;
      if (on) {
        const peak = pulseA ? (1 - cyc / 0.11) : (1 - (cyc - 0.21) / 0.11);
        st.mesh.scale.setScalar(1.25 + peak * 0.65);
        if (st.halo) {
          st.halo.scale.setScalar(0.95 + (1 - peak) * 0.55);
          if (st.haloMat) {
            st.haloMat.color.setHex(this.visualMode === 'DAY' ? 0x6bffa8 : 0xffffff);
            st.haloMat.opacity = 0.72 + peak * 0.28;
          }
        }
      }
    }

    if (this.approachLights.length > 0) {
      const seqStep = Math.floor(this.elapsed * 7.5) % 8;
      for (const al of this.approachLights) al.mesh.visible = al.index === seqStep;
    }

    for (const bc of this.beaconLights) {
      bc.mesh.visible = Math.sin(this.elapsed * 3.1 + bc.phase) > 0.2;
    }

    // Cumulus instanciés
    if (this.cloudInst && this.cloudItems.length > 0) {
      const dummy = this._dummy;
      for (let i = 0; i < this.cloudItems.length; i++) {
        const c = this.cloudItems[i];
        c.x += c.speed * dt;
        if (c.x > 640) c.x = -640;
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        this.cloudInst.setMatrixAt(i, dummy.matrix);
      }
      this.cloudInst.instanceMatrix.needsUpdate = true;
    }

    // Vie ambiante (taxis, cars rapides, zébus, villageois, oiseaux)
    this.updateLivingWorld(dt);

    for (const fb of this.fireBarrels) {
      const flick = 0.85 + Math.sin(this.elapsed * 19 + fb.phase) * 0.20;
      const [bx, by, bz] = fb.baseScale || [1.1, 1.4, 1.1];
      fb.flame.scale.set(bx * flick, by * (0.9 + flick * 0.22), bz * flick);
    }

    for (let i = this.craters.length - 1; i >= 0; i--) {
      const c = this.craters[i];
      c.age += dt;
      const heatFade = Math.max(0, 1 - c.age / 16);
      if (this.visualMode === 'DAY') {
        c.innerMat.color.setRGB(0.28 + heatFade * 0.65, 0.22 + heatFade * 0.30, 0.16);
      } else {
        const lum = 0.18 + heatFade * 0.72;
        c.innerMat.color.setRGB(lum, lum, lum);
      }
      c.innerMat.opacity = Math.max(0, 0.88 * (1 - c.age / c.maxAge));
      c.outerMat.opacity = Math.max(0, 0.78 * (1 - Math.max(0, c.age - 18) / 16));

      if (c.age >= c.maxAge) {
        this.group.remove(c.group);
        this.disposeSubtree(c.group);
        this.craters.splice(i, 1);
      }
    }

    // Estompage progressif des traces de chenilles / pneus blindés au sol
    if (this.trackMarks && this.trackMarks.length > 0) {
      for (let i = this.trackMarks.length - 1; i >= 0; i--) {
        const tm = this.trackMarks[i];
        tm.age += dt;
        if (tm.age >= tm.maxAge) {
          this.group.remove(tm.mesh);
          tm.mat.dispose?.();
          this.trackMarks.splice(i, 1);
        } else if (tm.age > tm.maxAge * 0.65) {
          const fade = 1 - (tm.age - tm.maxAge * 0.65) / (tm.maxAge * 0.35);
          tm.mat.opacity = 0.45 * fade;
        }
      }
    }
  }
}

// Rattachement des méthodes réparties dans les modules.
// (prototype assignment : les méthodes conservent leur `this`, aucune réécriture de corps.)
Object.assign(
  TacticalWorld.prototype,
  terrainMethods,
  propsMethods,
  livingMethods,
  navMethods,
  falemeBiome,
  kedougouBiome,
  casamanceBiome,
  ferloBiome,
  dakarBiome
);
