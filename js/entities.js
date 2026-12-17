// SPECTRE-130 — Entités 3D thermiques réalistes (Infanterie tactique, RPG avec backblast, Pick-up, VCI, Char lourd,
// Bunker, Convoi Allié avec tirs de riposte, traînées de poussière et fumée d'épaves).

import * as THREE from '../assets/vendor/three.module.js';
import { ENEMY_TYPES } from './config.js';
import { makeThermalMaterial, makeHotMaterial } from './world.js';
import { buildMergedBoxesGeometry } from './world/materials.js';
import { createArmorNormalMap } from './worldTextures.js';

let nextEntityId = 1;

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function tagEntityDay(mat, dayHex, dayEmissiveHex = 0x000000) {
  mat.userData.dayColor = new THREE.Color(dayHex);
  mat.userData.dayEmissive = new THREE.Color(dayEmissiveHex);
  return mat;
}

export class EntityManager {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.visualMode = 'DAY';
    this.enemies = [];
    this.allies = [];
    this.enemyProjectiles = [];
    this.pendingSalvos = [];
    this.incomingSams = [];
    this.allyTracers = [];
    this.wrecks = [];
    this.muzzleFlashes = [];
    this.extractionChopper = null;
    this.elapsed = 0;

    this.geoBox = new THREE.BoxGeometry(1, 1, 1);
    this.geoCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    this.geoCone = new THREE.ConeGeometry(0.5, 1, 7);
    this.geoSphere = new THREE.SphereGeometry(0.5, 7, 7);
    this.geoOct = new THREE.OctahedronGeometry(1, 0);
    this.geoShadowPlane = new THREE.PlaneGeometry(1, 1);
    this.geoShadowPlane.rotateX(-Math.PI / 2);
    this.sharedGeometries = new Set([this.geoBox, this.geoCyl, this.geoCone, this.geoSphere, this.geoOct, this.geoShadowPlane]);
    this.contactShadowTex = this.createContactShadowTexture();
    this.armorNormalMap = createArmorNormalMap();
  }

  createContactShadowTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(4, 6, 8, 0.72)');
    g.addColorStop(0.55, 'rgba(4, 6, 8, 0.38)');
    g.addColorStop(1, 'rgba(4, 6, 8, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  disposeSubtree(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.geometry && !this.sharedGeometries.has(obj.geometry)) {
        obj.geometry.dispose?.();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose?.();
      }
    });
  }

  clear() {
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      this.disposeSubtree(child);
    }
    this.enemies = [];
    this.allies = [];
    this.enemyProjectiles = [];
    this.pendingSalvos = [];
    this.incomingSams = [];
    this.allyTracers = [];
    this.wrecks = [];
    this.muzzleFlashes = [];
    this.extractionChopper = null;
  }

  applyMaterialMode(root, isDay) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.userData?.dayOnlyShadow) {
        obj.visible = isDay;
        return;
      }
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (isDay) {
          if (m.userData.dayColor && m.color) m.color.copy(m.userData.dayColor);
          if (m.userData.dayEmissive && m.emissive) m.emissive.copy(m.userData.dayEmissive);
          if (m.isMeshStandardMaterial) {
            m.roughness = m.userData.dayRoughness ?? 0.50;
            m.metalness = m.userData.dayMetalness ?? 0.35;
            m.envMapIntensity = m.userData.dayEnvIntensity ?? 1.0;
            if (m.normalMap && m.normalScale) m.normalScale.set(0.95, 0.95);
          }
        } else {
          if (m.userData.flirColor && m.color) m.color.copy(m.userData.flirColor);
          if (m.userData.flirEmissive && m.emissive) m.emissive.copy(m.userData.flirEmissive);
          if (m.isMeshStandardMaterial) {
            m.roughness = 0.96;
            m.metalness = 0.0;
            m.envMapIntensity = 0.0;
            if (m.normalMap && m.normalScale) m.normalScale.set(0.24, 0.24);
          }
        }
      }
    });
  }

  setVisualMode(mode = 'DAY') {
    this.visualMode = mode === 'DAY' ? 'DAY' : mode === 'BHOT' ? 'BHOT' : 'WHOT';
    this.applyMaterialMode(this.group, this.visualMode === 'DAY');
  }

  // ==================== MODÈLES 3D THERMIQUES & EFFET JOUR ====================

  buildEnemyMesh(typeId) {
    const root = new THREE.Group();
    const spec = ENEMY_TYPES[typeId];
    const isFoot = typeId === 'infantry' || typeId === 'rpg';
    const isBoss = typeId === 'boss_tank';
    // Matériaux PBR réalistes (Normal Map blindage riveté/soudé en mode JOUR + haute émission thermique FLIR)
    const armorNMap = !isFoot && typeId !== 'bunker' ? this.armorNormalMap : null;
    const bodyMat = tagEntityDay(
      makeThermalMaterial(spec.heat, {
        roughness: isFoot ? 0.84 : 0.40,
        metalness: isFoot ? 0.06 : 0.48,
        envMapIntensity: isFoot ? 0.5 : 1.18,
        ...(armorNMap ? { normalMap: armorNMap, normalScale: new THREE.Vector2(0.95, 0.95) } : {}),
      }),
      isFoot ? 0x6b563e : isBoss ? 0x3b352c : typeId === 'sam' ? 0x685a46 : 0x8e7758
    );
    bodyMat.userData.flirEmissive.setRGB(spec.heat * 0.72, spec.heat * 0.72, spec.heat * 0.72);

    const warmMat = tagEntityDay(
      makeThermalMaterial(0.66, {
        roughness: typeId === 'bunker' ? 0.86 : 0.46,
        metalness: typeId === 'bunker' ? 0.05 : 0.40,
        envMapIntensity: 1.05,
        ...(armorNMap ? { normalMap: armorNMap, normalScale: new THREE.Vector2(0.85, 0.85) } : {}),
      }),
      isBoss ? 0x4b4236 : typeId === 'bunker' ? 0x887f70 : 0x7c684d
    );
    const hotEngineMat = tagEntityDay(
      makeThermalMaterial(1.0, {
        roughness: 0.30,
        metalness: 0.72,
        envMapIntensity: 1.25,
      }),
      isFoot ? 0x52402c : 0x34383a
    );
    hotEngineMat.userData.flirEmissive.setRGB(0.95, 0.95, 0.95);

    const darkMat = tagEntityDay(makeThermalMaterial(0.26, { roughness: 0.78, metalness: 0.25 }), 0x26282a);
    const glassMat = tagEntityDay(makeThermalMaterial(0.22, { roughness: 0.14, metalness: 0.72, envMapIntensity: 1.5 }), 0x162430);
    const accentMat = tagEntityDay(makeThermalMaterial(0.54, { roughness: 0.55, metalness: 0.35 }), isBoss ? 0x5c4f3d : 0x62533e);
    const lightMat = tagEntityDay(makeHotMaterial(0.92), 0xfff2c6, 0xffe4a0);

    let turret = null;
    let legs = null;

    if (typeId === 'infantry' || typeId === 'rpg') {
      // Soldat militaire détaillé : casque balistique, gilet tactique, sac à dos, bras & arme réaliste (fusil / RPG-7)
      const torsoBoxes = [
        [0, 2.02, 0, 1.05, 1.38, 0.66],          // Torse treillis
        [0, 2.08, 0.04, 1.14, 0.88, 0.76],       // Gilet pare-balles tactique
        [-0.68, 2.02, 0.14, 0.32, 1.02, 0.36],   // Bras gauche
        [0.66, 2.05, 0.22, 0.32, 0.96, 0.38],    // Bras droit vers l'arme
      ];
      const torso = new THREE.Mesh(buildMergedBoxesGeometry(torsoBoxes), bodyMat);

      const gearBoxes = [
        [0, 2.12, -0.52, 0.76, 0.92, 0.42],      // Sac à dos militaire
        [0, 3.42, 0, 0.92, 0.42, 0.96],          // Casque balistique PASGT
        [0, 3.28, 0.32, 0.76, 0.16, 0.32],       // Visière casque
      ];
      const gear = new THREE.Mesh(buildMergedBoxesGeometry(gearBoxes), darkMat);

      const head = new THREE.Mesh(this.geoSphere, hotEngineMat);
      head.scale.set(0.76, 0.78, 0.76);
      head.position.y = 3.12;

      const legL = new THREE.Mesh(this.geoBox, bodyMat);
      legL.scale.set(0.38, 1.25, 0.44);
      legL.position.set(-0.28, 0.65, 0);

      const legR = new THREE.Mesh(this.geoBox, bodyMat);
      legR.scale.set(0.38, 1.25, 0.44);
      legR.position.set(0.28, 0.65, 0);

      legs = [legL, legR];
      root.add(torso, gear, head, legL, legR);

      if (typeId === 'rpg') {
        // Lance-roquettes RPG-7 complet : tube + ogive conique avant + tuyère arrière
        const tube = new THREE.Mesh(this.geoCyl, darkMat);
        tube.rotation.x = Math.PI / 2;
        tube.scale.set(0.28, 3.2, 0.28);
        tube.position.set(0.56, 2.62, 0.35);
        const warhead = new THREE.Mesh(this.geoCone, hotEngineMat);
        warhead.rotation.x = Math.PI / 2;
        warhead.scale.set(0.54, 1.05, 0.54);
        warhead.position.set(0.56, 2.62, 2.25);
        const exhaust = new THREE.Mesh(this.geoCone, accentMat);
        exhaust.rotation.x = -Math.PI / 2;
        exhaust.scale.set(0.42, 0.55, 0.42);
        exhaust.position.set(0.56, 2.62, -1.35);
        root.add(tube, warhead, exhaust);
      } else {
        // Fusil d'assaut AK / M4 détaillé (corps, canon, crosse, chargeur courbe)
        const rifleMesh = new THREE.Mesh(
          buildMergedBoxesGeometry([
            [0.44, 2.08, 0.72, 0.18, 0.24, 1.95],
            [0.44, 1.82, 0.85, 0.14, 0.42, 0.22],
            [0.44, 2.02, -0.35, 0.16, 0.28, 0.52],
          ]),
          darkMat
        );
        root.add(rifleMesh);
      }
    } else if (typeId === 'technical') {
      // Pick-up armé 4x4 réaliste : 4 roues, pare-buffle, pare-brise foncé, benne creuse, arceau + mitrailleuse DShK avec bouclier
      const bodyBoxes = [
        [0, 1.25, 0.0, 3.45, 1.15, 7.5],         // Châssis & ailes
        [0, 2.38, 0.82, 3.12, 1.22, 2.45],       // Cabine
        [-1.62, 2.08, -1.95, 0.24, 0.82, 3.2],   // Paroi benne gauche
        [1.62, 2.08, -1.95, 0.24, 0.82, 3.2],    // Paroi benne droite
        [0, 2.08, -3.55, 3.45, 0.82, 0.24],      // Hayon arrière
      ];
      const chassis = new THREE.Mesh(buildMergedBoxesGeometry(bodyBoxes), bodyMat);

      const trimBoxes = [
        [0, 1.05, 3.85, 3.55, 0.52, 0.45],       // Pare-chocs / pare-buffle avant
        [0, 1.05, -3.82, 3.5, 0.42, 0.38],       // Pare-chocs arrière
        [-1.35, 2.72, -0.58, 0.22, 1.35, 0.22],  // Arceau rollbar gauche
        [1.35, 2.72, -0.58, 0.22, 1.35, 0.22],   // Arceau rollbar droit
        [0, 3.35, -0.58, 2.92, 0.22, 0.22],      // Barre supérieure arceau
      ];
      const trims = new THREE.Mesh(buildMergedBoxesGeometry(trimBoxes), darkMat);

      const windshield = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 2.52, 2.06, 2.84, 0.88, 0.22],
          [0, 2.52, -0.42, 2.78, 0.72, 0.18],
        ]),
        glassMat
      );
      const hood = new THREE.Mesh(this.geoBox, hotEngineMat);
      hood.scale.set(2.95, 0.45, 2.05);
      hood.position.set(0, 1.92, 2.58);

      const headlights = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [-1.18, 1.38, 3.8, 0.62, 0.34, 0.16],
          [1.18, 1.38, 3.8, 0.62, 0.34, 0.16],
        ]),
        lightMat
      );

      for (const sx of [-1.72, 1.72]) {
        for (const sz of [-2.25, 2.35]) {
          const w = new THREE.Mesh(this.geoCyl, darkMat);
          w.rotation.z = Math.PI / 2;
          w.scale.set(1.42, 0.64, 1.42);
          w.position.set(sx, 0.72, sz);
          root.add(w);
        }
      }

      turret = new THREE.Group();
      turret.position.set(0, 2.45, -1.85);
      const gunRig = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 0.38, 0, 0.28, 1.15, 0.28],        // Affût trépied
          [0, 1.02, 0.38, 1.18, 0.88, 0.16],     // Bouclier blindé de tireur
          [0, 0.98, 1.15, 0.32, 0.32, 2.65],     // Mitrailleuse lourde DShK
          [0.36, 0.92, 0.15, 0.42, 0.36, 0.56],  // Boîte munitions
        ]),
        hotEngineMat
      );
      const gunner = new THREE.Mesh(this.geoSphere, hotEngineMat);
      gunner.scale.set(0.74, 0.85, 0.74);
      gunner.position.set(0, 1.12, -0.58);
      turret.add(gunRig, gunner);

      root.add(chassis, trims, windshield, hood, headlights, turret);
    } else if (typeId === 'apc') {
      // Blindé VCI / BTR 8x8 détaillé : 8 roues, glacis avant incliné, jupes latérales, trappes, antenne, canon 30mm
      const hullBoxes = [
        [0, 1.68, 0, 4.45, 1.88, 9.2],           // Coque blindée principale
        [0, 1.48, 4.95, 4.1, 1.12, 1.35],        // Proue / glacis avant
        [-2.34, 1.55, 0, 0.34, 0.96, 8.8],       // Jupe blindée gauche
        [2.34, 1.55, 0, 0.34, 0.96, 8.8],        // Jupe blindée droite
        [-0.95, 2.74, -0.8, 1.25, 0.24, 1.35],   // Trappe de toit 1
        [0.95, 2.74, -0.8, 1.25, 0.24, 1.35],    // Trappe de toit 2
      ];
      const hull = new THREE.Mesh(buildMergedBoxesGeometry(hullBoxes), warmMat);

      const engineDeck = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 2.76, -2.95, 3.55, 0.34, 2.45],
          [-1.35, 2.86, -2.95, 0.42, 0.28, 2.1],
          [1.35, 2.86, -2.95, 0.42, 0.28, 2.1],
        ]),
        hotEngineMat
      );
      const visors = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [-0.95, 2.15, 4.65, 0.95, 0.42, 0.22],
          [0.95, 2.15, 4.65, 0.95, 0.42, 0.22],
        ]),
        glassMat
      );
      const antenna = new THREE.Mesh(this.geoCyl, darkMat);
      antenna.scale.set(0.08, 3.6, 0.08);
      antenna.position.set(-1.7, 4.3, -3.5);

      for (const sx of [-2.28, 2.28]) {
        for (const sz of [-3.3, -1.1, 1.1, 3.3]) {
          const w = new THREE.Mesh(this.geoCyl, darkMat);
          w.rotation.z = Math.PI / 2;
          w.scale.set(1.42, 0.68, 1.42);
          w.position.set(sx, 0.72, sz);
          root.add(w);
        }
      }

      turret = new THREE.Group();
      turret.position.set(0, 2.95, 1.1);
      const tBody = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 0.52, 0, 2.75, 1.18, 3.25],
          [0, 1.22, -0.35, 1.05, 0.32, 1.05],    // Tourelleau optique
          [-1.48, 0.68, 0.85, 0.32, 0.36, 0.75], // Pots fumigènes G
          [1.48, 0.68, 0.85, 0.32, 0.36, 0.75],  // Pots fumigènes D
        ]),
        bodyMat
      );
      const barrel = new THREE.Mesh(this.geoCyl, hotEngineMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.scale.set(0.28, 4.9, 0.28);
      barrel.position.set(0, 0.58, 3.45);
      const muzzle = new THREE.Mesh(this.geoBox, darkMat);
      muzzle.scale.set(0.46, 0.46, 0.68);
      muzzle.position.set(0, 0.58, 5.85);
      turret.add(tBody, barrel, muzzle);

      root.add(hull, engineDeck, visors, antenna, turret);
    } else if (typeId === 'tank') {
      // Char MBT T-72 ultra-détaillé : chenilles, 12 galets, jupes + briques ERA, 2 fûts arrière, canon 125mm + extracteur + MG toit
      const hullBoxes = [
        [0, 1.62, 0, 5.65, 1.92, 10.6],          // Caisse blindée
        [0, 1.38, 5.55, 5.2, 1.05, 1.4],         // Glacis incliné avant
        [-3.18, 1.65, 0.1, 0.42, 1.02, 10.4],    // Jupe latérale ERA gauche
        [3.18, 1.65, 0.1, 0.42, 1.02, 10.4],     // Jupe latérale ERA droite
        // Briques de blindage réactif ERA sur la proue
        [-1.8, 2.02, 4.95, 1.35, 0.34, 0.88],
        [0, 2.02, 4.95, 1.55, 0.34, 0.88],
        [1.8, 2.02, 4.95, 1.35, 0.34, 0.88],
      ];
      const hull = new THREE.Mesh(buildMergedBoxesGeometry(hullBoxes), warmMat);

      const trackBoxes = [
        [-2.85, 0.92, 0, 1.22, 1.68, 11.4],
        [2.85, 0.92, 0, 1.22, 1.68, 11.4],
      ];
      const tracks = new THREE.Mesh(buildMergedBoxesGeometry(trackBoxes), darkMat);

      // 6 galets de roulement visibles de chaque côté
      for (const sx of [-3.35, 3.35]) {
        for (let w = 0; w < 6; w++) {
          const wheel = new THREE.Mesh(this.geoCyl, accentMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.scale.set(1.18, 0.35, 1.18);
          wheel.position.set(sx, 0.72, -4.25 + w * 1.7);
          root.add(wheel);
        }
      }

      // 2 fûts cylindriques de carburant à l'arrière (signature visuelle T-72 !)
      for (const sx of [-1.55, 1.55]) {
        const drum = new THREE.Mesh(this.geoCyl, accentMat);
        drum.rotation.z = Math.PI / 2;
        drum.scale.set(1.1, 2.15, 1.1);
        drum.position.set(sx, 2.15, -5.65);
        root.add(drum);
      }

      const engine = new THREE.Mesh(this.geoBox, hotEngineMat);
      engine.scale.set(4.5, 0.45, 3.1);
      engine.position.set(0, 2.68, -3.25);

      const headlights = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [-2.05, 2.18, 5.25, 0.55, 0.36, 0.25],
          [2.05, 2.18, 5.25, 0.55, 0.36, 0.25],
        ]),
        lightMat
      );

      turret = new THREE.Group();
      turret.position.set(0, 3.05, 0.55);
      const tHead = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 0.48, 0, 4.25, 1.42, 4.95],        // Tourelle principale
          [0, 0.42, 2.55, 2.85, 1.05, 0.95],     // Masque blindé avant
          [0, 0.65, -2.65, 3.25, 0.78, 0.85],    // Coffre / panier arrière
          [-2.25, 0.52, 1.35, 0.45, 0.52, 1.15], // Lance-pots fumigènes G
          [2.25, 0.52, 1.35, 0.45, 0.52, 1.15],  // Lance-pots fumigènes D
          [1.05, 1.32, -0.45, 1.15, 0.42, 1.15], // Coupole chef de char
        ]),
        bodyMat
      );
      const cannon = new THREE.Mesh(this.geoCyl, hotEngineMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.scale.set(0.38, 8.2, 0.38);
      cannon.position.set(0, 0.48, 5.65);
      // Extracteur de fumées renflé au milieu du tube 125 mm
      const evacuator = new THREE.Mesh(this.geoCyl, darkMat);
      evacuator.rotation.x = Math.PI / 2;
      evacuator.scale.set(0.62, 1.65, 0.62);
      evacuator.position.set(0, 0.48, 5.2);
      // Mitrailleuse de toit 12,7 mm + antenne radio
      const roofMg = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [1.05, 1.72, 0.35, 0.24, 0.24, 2.15],
          [-1.55, 2.55, -2.1, 0.08, 3.2, 0.08],
        ]),
        darkMat
      );
      turret.add(tHead, cannon, evacuator, roofMg);

      root.add(hull, tracks, engine, headlights, turret);
    } else if (typeId === 'sam') {
      // Batterie antiaérienne mobile SAM 6x6 : 6 roues, cabine vitrée, stabilisateurs, radar rotatif + 4 tubes missiles coniques
      const hull = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.48, 0, 4.25, 1.62, 9.0],
          [0, 2.75, 2.75, 3.85, 1.68, 2.85],
          [-2.45, 0.85, -1.8, 0.65, 0.72, 0.72], // Stabilisateur G
          [2.45, 0.85, -1.8, 0.65, 0.72, 0.72],  // Stabilisateur D
        ]),
        warmMat
      );
      const windshield = new THREE.Mesh(this.geoBox, glassMat);
      windshield.scale.set(3.45, 0.92, 0.22);
      windshield.position.set(0, 2.92, 4.2);

      for (const sx of [-2.18, 2.18]) {
        for (const sz of [-3.1, -0.5, 2.8]) {
          const w = new THREE.Mesh(this.geoCyl, darkMat);
          w.rotation.z = Math.PI / 2;
          w.scale.set(1.48, 0.72, 1.48);
          w.position.set(sx, 0.74, sz);
          root.add(w);
        }
      }

      turret = new THREE.Group();
      turret.position.set(0, 2.75, -1.55);
      const radar = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.25, 0, 1.1, 1.65, 1.1],
          [0, 2.45, 0, 3.85, 1.45, 0.45],
        ]),
        hotEngineMat
      );
      for (const sx of [-1.45, -0.55, 0.55, 1.45]) {
        const tube = new THREE.Mesh(this.geoCyl, accentMat);
        tube.rotation.x = Math.PI / 4;
        tube.scale.set(0.54, 5.2, 0.54);
        tube.position.set(sx, 1.25, -0.35);
        const nose = new THREE.Mesh(this.geoCone, hotEngineMat);
        nose.rotation.x = Math.PI / 4;
        nose.scale.set(0.54, 1.05, 0.54);
        nose.position.set(sx, 3.15, 1.55);
        turret.add(tube, nose);
      }
      turret.add(radar);
      root.add(hull, windshield, turret);
    } else if (typeId === 'artillery') {
      // Camion lance-roquettes multiple BM-21 Grad MLRS 6x6 avec panier multi-tubes réaliste
      const hull = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.48, 0, 4.3, 1.55, 9.6],
          [0, 2.78, 2.95, 3.9, 1.75, 3.0],
          [0, 2.15, 4.65, 3.35, 1.05, 1.25],
        ]),
        warmMat
      );
      const windshield = new THREE.Mesh(this.geoBox, glassMat);
      windshield.scale.set(3.48, 0.92, 0.22);
      windshield.position.set(0, 2.98, 4.46);
      const engine = new THREE.Mesh(this.geoBox, hotEngineMat);
      engine.scale.set(3.15, 0.35, 1.35);
      engine.position.set(0, 2.72, 4.65);

      for (const sx of [-2.2, 2.2]) {
        for (const sz of [-3.3, -1.0, 2.9]) {
          const w = new THREE.Mesh(this.geoCyl, darkMat);
          w.rotation.z = Math.PI / 2;
          w.scale.set(1.5, 0.72, 1.5);
          w.position.set(sx, 0.75, sz);
          root.add(w);
        }
      }

      turret = new THREE.Group();
      turret.position.set(0, 3.05, -2.0);
      const rack = new THREE.Group();
      rack.rotation.x = -0.42;
      const frame = new THREE.Mesh(this.geoBox, bodyMat);
      frame.scale.set(3.55, 1.95, 4.9);
      rack.add(frame);
      // 9 bouches de tubes roquettes chaudes visibles en façade du panier
      const tubeBoxes = [];
      for (let gx = -1; gx <= 1; gx++) {
        for (let gy = -1; gy <= 1; gy++) {
          tubeBoxes.push([gx * 0.96, gy * 0.55, 2.55, 0.56, 0.42, 0.45]);
        }
      }
      rack.add(new THREE.Mesh(buildMergedBoxesGeometry(tubeBoxes), hotEngineMat));
      turret.add(rack);
      root.add(hull, windshield, engine, turret);
    } else if (typeId === 'troop_truck') {
      // Camion militaire 6x6 bâché à arceaux de transport de troupes
      const chassis = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.38, 0, 4.1, 1.38, 9.8],
          [0, 2.68, 3.05, 3.78, 1.72, 2.75],
          [0, 1.18, 5.05, 4.18, 0.55, 0.42],
        ]),
        warmMat
      );
      const windshield = new THREE.Mesh(this.geoBox, glassMat);
      windshield.scale.set(3.38, 0.88, 0.22);
      windshield.position.set(0, 2.88, 4.44);
      const hood = new THREE.Mesh(this.geoBox, hotEngineMat);
      hood.scale.set(3.15, 0.42, 1.55);
      hood.position.set(0, 2.18, 4.55);

      const canopyMat = tagEntityDay(makeThermalMaterial(0.76, { roughness: 0.9, metalness: 0.04 }), 0x6a634c);
      const canopy = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 3.15, -1.55, 3.92, 2.25, 6.25],
          [0, 4.32, -3.8, 3.72, 0.22, 0.45],
          [0, 4.32, -1.55, 3.72, 0.22, 0.45],
          [0, 4.32, 0.7, 3.72, 0.22, 0.45],
        ]),
        canopyMat
      );

      for (const sx of [-2.1, 2.1]) {
        for (const sz of [-3.4, -1.1, 3.1]) {
          const w = new THREE.Mesh(this.geoCyl, darkMat);
          w.rotation.z = Math.PI / 2;
          w.scale.set(1.48, 0.7, 1.48);
          w.position.set(sx, 0.74, sz);
          root.add(w);
        }
      }
      root.add(chassis, windshield, hood, canopy);
    } else if (typeId === 'boss_tank') {
      // Char super-lourd de commandement T-90M : double ERA Relikt, 14 galets, yeux Shtora-1, canon 125mm + pod SAM quadritube
      const hull = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.85, 0, 7.5, 2.45, 13.6],
          [0, 1.55, 7.05, 6.9, 1.35, 1.75],
          [-4.25, 2.05, 0, 0.65, 1.35, 12.6],
          [4.25, 2.05, 0, 0.65, 1.35, 12.6],
          [-2.35, 2.55, 6.1, 1.85, 0.45, 1.15],
          [0, 2.55, 6.1, 2.15, 0.45, 1.15],
          [2.35, 2.55, 6.1, 1.85, 0.45, 1.15],
        ]),
        warmMat
      );

      const tracks = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [-3.85, 1.12, 0, 1.62, 2.15, 14.4],
          [3.85, 1.12, 0, 1.62, 2.15, 14.4],
        ]),
        darkMat
      );

      for (const sx of [-4.45, 4.45]) {
        for (let w = 0; w < 7; w++) {
          const wheel = new THREE.Mesh(this.geoCyl, accentMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.scale.set(1.42, 0.42, 1.42);
          wheel.position.set(sx, 0.88, -5.4 + w * 1.8);
          root.add(wheel);
        }
      }

      for (const sx of [-2.1, 2.1]) {
        const drum = new THREE.Mesh(this.geoCyl, accentMat);
        drum.rotation.z = Math.PI / 2;
        drum.scale.set(1.35, 2.85, 1.35);
        drum.position.set(sx, 2.75, -7.2);
        root.add(drum);
      }

      const engine = new THREE.Mesh(this.geoBox, hotEngineMat);
      engine.scale.set(5.8, 0.65, 4.2);
      engine.position.set(0, 3.35, -4.1);

      turret = new THREE.Group();
      turret.position.set(0, 3.85, 0.65);
      const tHead = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 0.65, 0, 5.65, 1.92, 6.55],
          [0, 0.55, 3.35, 3.9, 1.4, 1.25],
          [0, 0.85, -3.55, 4.6, 1.15, 1.35],     // Panier arrière blindé
          [-3.0, 0.72, 1.2, 0.65, 0.85, 2.8],    // ERA tourelle G
          [3.0, 0.72, 1.2, 0.65, 0.85, 2.8],     // ERA tourelle D
        ]),
        bodyMat
      );
      // Yeux optiques actifs Shtora-1 (incandescents)
      const shtoraEyes = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [-1.55, 0.85, 3.95, 0.65, 0.55, 0.32],
          [1.55, 0.85, 3.95, 0.65, 0.55, 0.32],
        ]),
        lightMat
      );
      const cannon = new THREE.Mesh(this.geoCyl, hotEngineMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.scale.set(0.54, 10.6, 0.54);
      cannon.position.set(0, 0.55, 7.25);
      const evac = new THREE.Mesh(this.geoCyl, darkMat);
      evac.rotation.x = Math.PI / 2;
      evac.scale.set(0.86, 2.1, 0.86);
      evac.position.set(0, 0.55, 6.6);
      const samPod = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [2.35, 1.85, -1.2, 2.15, 1.35, 2.85],
          [-2.05, 3.4, -2.5, 0.1, 4.4, 0.1],     // Antenne comm 1
          [2.05, 3.2, -2.8, 0.1, 3.9, 0.1],      // Antenne comm 2
        ]),
        hotEngineMat
      );
      turret.add(tHead, shtoraEyes, cannon, evac, samPod);

      root.add(hull, tracks, engine, turret);
    } else if (typeId === 'bunker') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.2, 4.8, 8), makeThermalMaterial(0.45));
      base.position.y = 2.4;
      const slit = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.0, 1.0, 8), hotEngineMat);
      slit.position.y = 3.2;
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.8, 2.0, 8), makeThermalMaterial(0.55));
      dome.position.y = 5.6;

      turret = new THREE.Group();
      turret.position.y = 7.0;
      const pod = new THREE.Mesh(this.geoBox, hotEngineMat);
      pod.scale.set(3.2, 1.6, 3.8);
      turret.add(pod);

      root.add(base, slit, dome, turret);
    }

    // Ombre de contact douce radiale (AO) sous chaque véhicule/blindé/bunker : ancre visuellement l'unité !
    if (!isFoot) {
      const shW = isBoss ? 12.0 : typeId === 'tank' ? 9.4 : typeId === 'bunker' ? 19.5 : 6.8;
      const shD = isBoss ? 17.5 : typeId === 'tank' ? 13.8 : typeId === 'bunker' ? 19.5 : 11.4;
      const shMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const shMesh = new THREE.Mesh(this.geoShadowPlane, shMat);
      shMesh.scale.set(shW, 1, shD);
      shMesh.position.y = 0.09;
      shMesh.userData.dayOnlyShadow = true;
      root.add(shMesh);
    }

    return { root, turret, legs };
  }

  spawnEnemy(typeId, x, z, hpMult = 1.0, route = null) {
    const spec = ENEMY_TYPES[typeId];
    if (!spec) return null;

    const { root, turret, legs } = this.buildEnemyMesh(typeId);
    if (typeId !== 'infantry') {
      root.traverse((obj) => {
        if (obj.isMesh && !obj.userData?.dayOnlyShadow) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
    }
    this.applyMaterialMode(root, this.visualMode === 'DAY');
    root.position.set(x, 0, z);

    const routeCopy = Array.isArray(route) ? route.map((p) => ({ x: p.x, z: p.z })) : [];
    let initHeading = 0;
    if (routeCopy.length > 0) {
      initHeading = Math.atan2(routeCopy[0].x - x, routeCopy[0].z - z);
      root.rotation.y = initHeading;
    }
    this.group.add(root);

    const isVehicle = typeId !== 'infantry' && typeId !== 'rpg' && typeId !== 'bunker';
    const collRadius = typeId === 'boss_tank' ? 5.2 : typeId === 'tank' ? 4.4 : isVehicle ? 3.5 : 1.3;

    const maxHp = Math.round(spec.hp * hpMult);
    const enemy = {
      id: nextEntityId++,
      type: typeId,
      spec,
      isVehicle,
      collRadius,
      route: routeCopy,
      routeIndex: 0,
      mesh: root,
      turret,
      legs,
      x,
      z,
      vx: 0,
      vz: 0,
      heading: initHeading,
      hp: maxHp,
      maxHp,
      fireCooldown: 1.0 + Math.random() * spec.fireInterval,
      samCooldown: spec.isBoss ? 12.5 : 0,
      deployed: false,
      stridePhase: Math.random() * Math.PI * 2,
      dustTimer: Math.random() * 0.4,
      scatterTimer: 0,
      scatterVx: 0,
      scatterVz: 0,
      // Comportement de combat : sans ces trois champs, toutes les unités
      // s'arrêtent exactement au même rayon, alignées et parfaitement figées.
      standoff: 0.70 + Math.random() * 0.52,
      weavePhase: Math.random() * Math.PI * 2,
      weaveSpeed: 0.55 + Math.random() * 0.65,
      aiState: 'ADVANCE',
      aiLabel: '',
      flankSide: Math.random() < 0.5 ? 1 : -1,
      flankAngleOff: (0.75 + Math.random() * 0.45) * (Math.random() < 0.5 ? 1 : -1),
      replanCooldown: 0,
      stuckCheckTimer: 0.9,
      lastCheckX: x,
      lastCheckZ: z,
      smokeUsed: false,
      pendingSmokeBurst: false,
      salvosFired: 0,
      relocateTimer: 0,
      coverPos: null,
      evadeTimer: 0,
      lastThreatX: x,
      lastThreatZ: z,
      alive: true,
      hitFlash: 0,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  // ==================== ALLIÉS (FORCES ARMÉES SÉNÉGALAISES) ====================

  /**
   * Balise IR clignotante authentique "Death From Above" (noyau incandescent + anneau halo thermique).
   * Permet d'identifier immédiatement les alliés au sol en caméra FLIR WHOT / BHOT / JOUR.
   */
  createIrStrobeRig(yOffset = 4.35) {
    const rig = new THREE.Group();
    const strobeMat = tagEntityDay(makeHotMaterial(1.0), 0x52ff9a);
    const core = new THREE.Mesh(this.geoOct, strobeMat);
    core.scale.set(1.45, 1.45, 1.45);
    core.position.y = yOffset;

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(1.1, 4.4, 20), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = Math.max(0.35, yOffset - 0.15);
    rig.add(core, halo);
    return { rig, core, halo, haloMat };
  }

  spawnAlliedConvoy(waypoints, totalHp) {
    const count = 3;
    const hpEach = Math.round(totalHp / count);
    const dir = new THREE.Vector3(
      (waypoints[1]?.x ?? 0) - waypoints[0].x,
      0,
      (waypoints[1]?.z ?? 0) - waypoints[0].z
    ).normalize();
    const initHeading = Math.atan2(dir.x, dir.z);

    for (let i = 0; i < count; i++) {
      // Blindé tactique MRAP 6x6 des Forces Armées Sénégalaises (DIAMBAR) : 6 roues, pare-brise blindé, tourelleau MG + balise IR
      const root = new THREE.Group();
      const hullMat = tagEntityDay(makeThermalMaterial(0.62, { roughness: 0.48, metalness: 0.36 }), 0x4b633c);
      const cabMat = tagEntityDay(makeThermalMaterial(0.74, { roughness: 0.44, metalness: 0.42 }), 0x3b502e);
      const wheelMat = tagEntityDay(makeThermalMaterial(0.26, { roughness: 0.82, metalness: 0.2 }), 0x202224);
      const glassMat = tagEntityDay(makeThermalMaterial(0.22, { roughness: 0.16, metalness: 0.7 }), 0x162430);

      const hull = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.52, 0, 4.05, 1.75, 8.6],         // Coque blindée MRAP
          [0, 1.25, 4.55, 3.7, 0.92, 0.72],      // Pare-chocs blindé avant
          [0, 2.75, -0.4, 3.68, 1.38, 6.1],      // Habitacle blindé
          [0, 3.55, -0.8, 1.45, 0.32, 1.45],     // Tourelleau toit
        ]),
        hullMat
      );
      const mgBarrel = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 3.92, 0.45, 0.26, 0.26, 2.25],     // Mitrailleuse 12,7 mm défensive
          [0, 3.92, -0.22, 0.95, 0.65, 0.16],    // Bouclier tireur
        ]),
        cabMat
      );
      const windshield = new THREE.Mesh(this.geoBox, glassMat);
      windshield.scale.set(3.25, 0.82, 0.22);
      windshield.position.set(0, 2.88, 2.72);

      // Bandeaux tricolores discrets Sénégal (vert-jaune-rouge) sur le capot
      const flagG = new THREE.Mesh(this.geoBox, tagEntityDay(makeThermalMaterial(0.5), 0x0d7a3e));
      flagG.scale.set(0.85, 0.08, 0.55); flagG.position.set(-0.85, 2.46, 3.45);
      const flagY = new THREE.Mesh(this.geoBox, tagEntityDay(makeThermalMaterial(0.52), 0xe6c832));
      flagY.scale.set(0.85, 0.08, 0.55); flagY.position.set(0, 2.46, 3.45);
      const flagR = new THREE.Mesh(this.geoBox, tagEntityDay(makeThermalMaterial(0.5), 0xc82c26));
      flagR.scale.set(0.85, 0.08, 0.55); flagR.position.set(0.85, 2.46, 3.45);

      for (const sx of [-2.08, 2.08]) {
        for (const sz of [-2.85, -0.25, 2.75]) {
          const w = new THREE.Mesh(this.geoCyl, wheelMat);
          w.rotation.z = Math.PI / 2;
          w.scale.set(1.48, 0.68, 1.48);
          w.position.set(sx, 0.74, sz);
          root.add(w);
        }
      }

      const strobeRig = this.createIrStrobeRig(4.65);

      root.add(hull, mgBarrel, windshield, flagG, flagY, flagR, strobeRig.rig);
      hull.castShadow = true;
      hull.receiveShadow = true;
      this.applyMaterialMode(root, this.visualMode === 'DAY');

      // Aligner les 3 véhicules DIAMBAR exactement sur l'axe de la chaussée !
      const start = waypoints[0].clone().addScaledVector(dir, -i * 17);
      root.position.copy(start);
      root.rotation.y = initHeading;
      this.group.add(root);

      this.allies.push({
        id: nextEntityId++,
        kind: 'convoy',
        label: `DIAMBAR-${i + 1}`,
        mesh: root,
        strobe: strobeRig.core,
        strobeHalo: strobeRig.halo,
        strobeHaloMat: strobeRig.haloMat,
        x: start.x,
        z: start.z,
        heading: initHeading,
        hp: hpEach,
        maxHp: hpEach,
        speed: 4.8,
        waypoints,
        waypointIndex: 1,
        arrived: false,
        alive: true,
        strobePhase: i * 0.42,
        dustTimer: Math.random() * 0.4,
        fireCooldown: 1.4 + Math.random() * 1.4,
      });
    }
  }

  spawnAlliedBaseObjective(x, z, hp, label = 'BASE ALPHA') {
    const marker = new THREE.Group();
    marker.position.set(x, 0, z);

    // 4 fantassins alliés visibles + 2 balises IR clignotantes sur la position (style SAS "Death From Above")
    const defOffsets = [
      [-8.5, -5.5],
      [9.0, -4.0],
      [-7.0, 8.5],
      [8.0, 7.5],
    ];
    const soldierMat = tagEntityDay(makeHotMaterial(0.90), 0x48663d);
    const gearMat = tagEntityDay(makeThermalMaterial(0.35), 0x263420);
    const headMat = tagEntityDay(makeHotMaterial(0.96), 0x5c4632);
    for (const [ox, oz] of defOffsets) {
      const sGroup = new THREE.Group();
      sGroup.position.set(ox, 0, oz);
      sGroup.rotation.y = Math.atan2(ox, oz);
      const body = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 1.95, 0, 1.02, 1.35, 0.64],
          [-0.28, 0.65, 0, 0.36, 1.25, 0.42],
          [0.28, 0.65, 0, 0.36, 1.25, 0.42],
          [0.58, 1.98, 0.18, 0.28, 0.92, 0.34],
          [-0.58, 1.98, 0.14, 0.28, 0.92, 0.34],
        ]),
        soldierMat
      );
      const equip = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 2.05, -0.48, 0.72, 0.88, 0.38],    // Sac tactique FAS
          [0, 3.25, 0, 0.88, 0.38, 0.92],        // Casque militaire
          [0.42, 2.02, 0.75, 0.18, 0.22, 1.85],  // Fusil d'assaut
        ]),
        gearMat
      );
      const head = new THREE.Mesh(this.geoSphere, headMat);
      head.scale.set(0.72, 0.74, 0.72);
      head.position.y = 2.98;
      body.castShadow = true;
      sGroup.add(body, equip, head);
      marker.add(sGroup);
    }

    const strobeMain = this.createIrStrobeRig(3.2);
    strobeMain.rig.position.set(0, 0, 0);
    const strobeAux = this.createIrStrobeRig(3.0);
    strobeAux.rig.position.set(8.5, 0, -4.0);
    marker.add(strobeMain.rig, strobeAux.rig);

    this.applyMaterialMode(marker, this.visualMode === 'DAY');
    this.group.add(marker);

    this.allies.push({
      id: nextEntityId++,
      kind: 'base',
      label,
      mesh: marker,
      strobe: strobeMain.core,
      strobeHalo: strobeMain.halo,
      strobeHaloMat: strobeMain.haloMat,
      extraStrobe: strobeAux,
      defenderOffsets: defOffsets,
      x,
      z,
      hp,
      maxHp: hp,
      alive: true,
      strobePhase: 0.15,
      fireCooldown: 1.4,
    });
  }

  getPrimaryAllyPosition() {
    const alive = this.allies.filter((a) => a.alive);
    if (alive.length === 0) return new THREE.Vector3(0, 0, 0);
    let sx = 0;
    let sz = 0;
    for (const a of alive) {
      sx += a.x;
      sz += a.z;
    }
    return new THREE.Vector3(sx / alive.length, 0, sz / alive.length);
  }

  getAllyHealthSummary() {
    let hp = 0;
    let maxHp = 0;
    for (const a of this.allies) {
      hp += Math.max(0, a.hp);
      maxHp += a.maxHp;
    }
    return {
      hp: Math.round(hp),
      maxHp: Math.max(1, Math.round(maxHp)),
      ratio: maxHp > 0 ? Math.max(0, hp / maxHp) : 0,
    };
  }

  healAllies(percent = 0.15) {
    for (const a of this.allies) {
      if (a.alive) {
        a.hp = Math.min(a.maxHp, a.hp + a.maxHp * percent);
      }
    }
  }

  damageAlly(ally, amount) {
    if (!ally || !ally.alive) return;
    ally.hp = Math.max(0, ally.hp - amount);
    if (ally.hp <= 0) {
      ally.alive = false;
      if (ally.kind === 'convoy') {
        this.spawnWreck(ally.x, ally.z, 1.0);
        this.group.remove(ally.mesh);
        this.disposeSubtree(ally.mesh);
      }
    }
  }

  // ==================== FLASHES DE BOUCHE, PROJECTILES & ÉPAVES ====================

  spawnMuzzleFlash(x, y, z, scale = 1.8) {
    const mat = makeHotMaterial(1.0, { transparent: true, opacity: 1.0 });
    const mesh = new THREE.Mesh(this.geoOct, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    this.group.add(mesh);
    this.muzzleFlashes.push({ mesh, mat, age: 0, maxAge: 0.11 });
  }

  spawnExtractionChopper(lzX = 0, lzZ = 0) {
    if (this.extractionChopper) return;
    const root = new THREE.Group();
    const body = new THREE.Mesh(this.geoBox, tagEntityDay(makeThermalMaterial(0.68), 0x4b5f42));
    body.scale.set(3.6, 2.6, 11.5);

    const tail = new THREE.Mesh(this.geoBox, tagEntityDay(makeThermalMaterial(0.55), 0x3f5236));
    tail.scale.set(1.1, 1.2, 8.5);
    tail.position.set(0, 0.4, -9.2);

    const exhaust = new THREE.Mesh(this.geoBox, tagEntityDay(makeHotMaterial(1.0), 0x303436));
    exhaust.scale.set(4.2, 1.2, 3.0);
    exhaust.position.set(0, 1.6, 0.6);

    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 2.6, 0.4);
    const b1 = new THREE.Mesh(this.geoBox, tagEntityDay(makeHotMaterial(0.75), 0x262a2c));
    b1.scale.set(17, 0.18, 0.75);
    const b2 = new THREE.Mesh(this.geoBox, tagEntityDay(makeHotMaterial(0.75), 0x262a2c));
    b2.scale.set(0.75, 0.18, 17);
    mainRotor.add(b1, b2);

    const strobe = new THREE.Mesh(this.geoOct, tagEntityDay(makeHotMaterial(1.0), 0x52ff9a));
    strobe.scale.setScalar(1.3);
    strobe.position.set(0, 3.4, -12.5);

    root.add(body, tail, exhaust, mainRotor, strobe);
    root.position.set(lzX - 180, 68, lzZ - 140);
    this.applyMaterialMode(root, this.visualMode === 'DAY');
    this.group.add(root);

    this.extractionChopper = {
      mesh: root,
      mainRotor,
      strobe,
      target: new THREE.Vector3(lzX, 5.5, lzZ),
      landed: false,
    };
  }

  spawnSamMissile(fromX, fromZ) {
    const start = new THREE.Vector3(fromX, 5.0, fromZ);
    const mesh = new THREE.Mesh(this.geoCyl, makeHotMaterial(1.0));
    mesh.scale.set(1.0, 5.2, 1.0);
    mesh.position.copy(start);
    this.group.add(mesh);

    this.incomingSams.push({
      mesh,
      pos: start.clone(),
      start,
      elapsed: 0,
      duration: 4.4,
      trailTimer: 0,
      active: true,
    });
  }

  getActiveBoss() {
    for (const e of this.enemies) {
      if (e.alive && e.spec.isBoss) return e;
    }
    return null;
  }

  getIncomingSamThreat() {
    let soonest = null;
    for (const s of this.incomingSams) {
      if (!s.active) continue;
      const rem = Math.max(0, s.duration - s.elapsed);
      if (!soonest || rem < soonest.remaining) {
        soonest = { remaining: rem, pos: s.pos };
      }
    }
    return soonest;
  }

  spoofIncomingSams(onExplodePos) {
    let count = 0;
    for (let i = this.incomingSams.length - 1; i >= 0; i--) {
      const s = this.incomingSams[i];
      if (!s.active) continue;
      s.active = false;
      count++;
      if (onExplodePos) onExplodePos(s.pos.clone());
      this.group.remove(s.mesh);
      this.disposeSubtree(s.mesh);
      this.incomingSams.splice(i, 1);
    }
    return count;
  }

  spawnEnemyProjectile(fromX, fromZ, targetAlly, damage, isHeavy = false, isRocket = false) {
    const start = new THREE.Vector3(fromX, 2.8, fromZ);
    const end = new THREE.Vector3(
      targetAlly.x + (Math.random() - 0.5) * 6,
      1.8,
      targetAlly.z + (Math.random() - 0.5) * 6
    );
    const dist = start.distanceTo(end);
    const speed = isRocket ? 52 : isHeavy ? 72 : 84;
    const duration = Math.max(0.25, dist / speed);

    this.spawnMuzzleFlash(fromX, 3.0, fromZ, isHeavy ? 2.6 : 1.4);

    const mesh = new THREE.Mesh(this.geoSphere, makeHotMaterial(1.0));
    mesh.scale.set(isHeavy ? 1.5 : 0.85, isHeavy ? 1.5 : 0.85, isHeavy ? 3.5 : 2.1);
    mesh.position.copy(start);
    mesh.lookAt(end);
    this.group.add(mesh);

    this.enemyProjectiles.push({
      mesh,
      start,
      end,
      elapsed: 0,
      duration,
      targetAlly,
      damage,
      isHeavy,
      isRocket,
      trailTimer: 0,
    });
  }

  spawnAllyTracer(fromX, fromZ, enemy) {
    const start = new THREE.Vector3(fromX + (Math.random() - 0.5) * 10, 3.2, fromZ + (Math.random() - 0.5) * 10);
    const end = new THREE.Vector3(enemy.x, 1.8, enemy.z);
    this.spawnMuzzleFlash(start.x, start.y, start.z, 1.2);

    const mesh = new THREE.Mesh(this.geoSphere, makeHotMaterial(0.95));
    mesh.scale.set(0.45, 0.45, 2.8);
    mesh.position.copy(start);
    mesh.lookAt(end);
    this.group.add(mesh);

    this.allyTracers.push({ mesh, start, end, elapsed: 0, duration: 0.22, enemy });
  }

  spawnWreck(x, z, scale = 1.0) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const yaw = Math.random() * Math.PI * 2;
    const charMat = tagEntityDay(makeThermalMaterial(0.24, { roughness: 0.95, metalness: 0.32 }), 0x22201e);
    const emberMat = tagEntityDay(makeHotMaterial(0.96), 0xff6e1a, 0xd83b08);

    const hullBoxes = [
      [0, 0.75 * scale, 0, 3.8 * scale, 1.35 * scale, 6.8 * scale],
      [-1.95 * scale, 0.55 * scale, 2.0 * scale, 0.55 * scale, 1.0 * scale, 1.0 * scale],
      [1.95 * scale, 0.55 * scale, -1.9 * scale, 0.55 * scale, 1.0 * scale, 1.0 * scale],
    ];
    const hull = new THREE.Mesh(buildMergedBoxesGeometry(hullBoxes), charMat);
    hull.rotation.y = yaw;
    hull.rotation.z = 0.08;

    // Pour les chars & blindés lourds (scale >= 1.2), la tourelle est éjectée à côté de la carcasse !
    if (scale >= 1.2) {
      const blownTurret = new THREE.Mesh(
        buildMergedBoxesGeometry([
          [0, 0.55 * scale, 0, 2.6 * scale, 0.95 * scale, 3.1 * scale],
          [0, 0.55 * scale, 2.8 * scale, 0.32 * scale, 0.32 * scale, 4.2 * scale],
        ]),
        charMat
      );
      blownTurret.position.set(Math.cos(yaw) * 4.4 * scale, 0.25, Math.sin(yaw) * 4.4 * scale);
      blownTurret.rotation.set(0.32, yaw + 1.1, 0.48);
      group.add(blownTurret);
    }

    const fireCore = new THREE.Mesh(this.geoOct, emberMat);
    fireCore.scale.set(1.65 * scale, 1.9 * scale, 1.65 * scale);
    fireCore.position.y = 1.85 * scale;

    group.add(hull, fireCore);
    this.applyMaterialMode(group, this.visualMode === 'DAY');
    this.group.add(group);
    this.wrecks.push({ group, fireCore, x, z, scale, age: 0, maxAge: 32, smokeTimer: 0 });

    if (this.wrecks.length > 24) {
      const old = this.wrecks.shift();
      this.group.remove(old.group);
      this.disposeSubtree(old.group);
    }
  }

  applyBlastDamage(x, z, radius, baseDamage, armorPen, onKillCallback = null, options = {}) {
    const killed = [];
    let hits = 0;
    let ricochet = false;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) continue;

      const dist = Math.hypot(e.x - x, e.z - z);
      const effectiveRadius = radius + e.spec.hitRadius;

      if (dist <= effectiveRadius) {
        hits++;
        const falloff = Math.max(0.38, 1 - (dist / (effectiveRadius + 1.5)) * 0.58);
        const armorMitigation = 1 - e.spec.armor * (1 - armorPen);
        if (armorPen < 0.45 && e.spec.armor >= 0.72) {
          ricochet = true;
        }
        const finalDmg = baseDamage * falloff * Math.max(0.18, armorMitigation);

        e.hp -= finalDmg;
        e.hitFlash = 0.16;
        e.lastThreatX = x;
        e.lastThreatZ = z;

        if (e.hp <= 0) {
          e.alive = false;
          this.group.remove(e.mesh);
          this.disposeSubtree(e.mesh);
          if (e.type !== 'infantry' && e.type !== 'rpg') {
            this.spawnWreck(e.x, e.z, e.spec.isBoss ? 1.8 : e.type === 'tank' ? 1.35 : 0.95);
          }
          killed.push(e);
          this.enemies.splice(i, 1);
          if (onKillCallback) onKillCallback(e);
        } else if (
          !e.smokeUsed &&
          (e.type === 'tank' || e.type === 'boss_tank' || e.type === 'apc') &&
          e.hp / Math.max(1, e.maxHp) < 0.62
        ) {
          // Tactique blindée : rideau fumigène thermique + repli latéral A* !
          e.smokeUsed = true;
          e.pendingSmokeBurst = true;
          e.aiState = 'SMOKE_EVADE';
          e.aiLabel = 'FUMIGÈNE';
          e.relocateTimer = 5.2;
          e.route = [];
          e.routeIndex = 0;
        }
      } else if (dist <= effectiveRadius * 2.6) {
        e.lastThreatX = x;
        e.lastThreatZ = z;
        if (e.type === 'infantry' || e.type === 'rpg') {
          const ang = Math.atan2(e.z - z, e.x - x) + (Math.random() - 0.5) * 0.65;
          e.scatterTimer = 1.15 + Math.random() * 0.65;
          e.scatterVx = Math.cos(ang) * e.spec.speed * 1.48;
          e.scatterVz = Math.sin(ang) * e.spec.speed * 1.48;
          e.aiState = 'COVER';
          e.aiLabel = 'COUVERT';
          e.coverPos = null;
        } else if (e.isVehicle && e.type !== 'tank' && e.type !== 'boss_tank') {
          e.evadeTimer = 2.4;
          e.aiLabel = 'ESQUIVE';
        }
      }
    }

    // Dégâts de tir ami réels pour TOUTES les armes SAUF le 25 mm (appui rapproché chirurgical sans danger alliés)
    const weaponId = options?.weaponId || null;
    const exemptFriendlyFire = weaponId === '25mm';
    let friendlyHit = false;
    let friendlyDamage = 0;
    let friendlyDestroyed = false;

    if (!exemptFriendlyFire) {
      for (const a of this.allies) {
        if (!a.alive) continue;
        const dist = Math.hypot(a.x - x, a.z - z);
        const allyHitRadius = a.kind === 'base' ? 16 : 6.8;
        const effectiveAllyRadius = radius + allyHitRadius;
        if (dist <= effectiveAllyRadius) {
          const falloff = Math.max(0.32, 1 - (dist / (effectiveAllyRadius + 2)) * 0.64);
          const dmg = Math.max(12, Math.round(baseDamage * falloff * 0.52));
          const wasAlive = a.alive;
          this.damageAlly(a, dmg);
          friendlyHit = true;
          friendlyDamage += dmg;
          if (wasAlive && !a.alive) friendlyDestroyed = true;
        }
      }
    }

    return { hits, killed, friendlyHit, friendlyDamage, friendlyDestroyed, ricochet };
  }

  update(dt, callbacks = {}) {
    this.elapsed += dt;
    const spawnSmoke = callbacks.onSpawnSmoke;
    const world = callbacks.world || null;

    // 1. Mise à jour des balises IR alliées (impulsion double-flash authentique MW2 "Death From Above")
    const isDayNow = this.visualMode === 'DAY';
    for (const a of this.allies) {
      if (!a.alive) continue;
      if (a.strobe) {
        const cyc = (this.elapsed + (a.strobePhase || 0)) % 1.45;
        const pulseA = cyc < 0.11;
        const pulseB = cyc > 0.21 && cyc < 0.32;
        const on = pulseA || pulseB;
        const peak = pulseA ? (1 - cyc / 0.11) : pulseB ? (1 - (cyc - 0.21) / 0.11) : 0;
        a.strobe.visible = on;
        if (on) a.strobe.scale.setScalar(1.3 + peak * 0.7);
        if (a.strobeHalo) {
          a.strobeHalo.visible = on;
          if (on) {
            a.strobeHalo.scale.setScalar(0.85 + (1 - peak) * 0.65);
            if (a.strobeHaloMat) {
              a.strobeHaloMat.color.setHex(isDayNow ? 0x5bffa4 : 0xffffff);
              a.strobeHaloMat.opacity = 0.72 + peak * 0.28;
            }
          }
        }
        if (a.extraStrobe) {
          const cyc2 = (this.elapsed + (a.strobePhase || 0) + 0.68) % 1.45;
          const on2 = cyc2 < 0.11 || (cyc2 > 0.21 && cyc2 < 0.32);
          a.extraStrobe.core.visible = on2;
          a.extraStrobe.halo.visible = on2;
          if (on2) {
            a.extraStrobe.haloMat.color.setHex(isDayNow ? 0x5bffa4 : 0xffffff);
            a.extraStrobe.halo.scale.setScalar(1.15);
          }
        }
      }
    }

    // 1b. Mise à jour des alliés (convoi parfaitement centré sur la route & les ponts, espacement réaliste)
    let allConvoyArrived = false;
    const convoyAllies = this.allies.filter((a) => a.kind === 'convoy' && a.alive);
    if (convoyAllies.length > 0) {
      let arrivedCount = 0;
      for (let ci = 0; ci < convoyAllies.length; ci++) {
        const a = convoyAllies[ci];
        if (a.arrived) {
          arrivedCount++;
          continue;
        }
        const wp = a.waypoints[a.waypointIndex];
        if (!wp) {
          a.arrived = true;
          arrivedCount++;
          continue;
        }

        // Maintenir une distance de sécurité avec le camion sénégalais devant
        let speedScale = 1.0;
        if (ci > 0) {
          const lead = convoyAllies[ci - 1];
          const gap = Math.hypot(lead.x - a.x, lead.z - a.z);
          if (gap < 15.5) speedScale = Math.max(0.2, (gap - 10) / 5.5);
        }

        const dx = wp.x - a.x;
        const dz = wp.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 4.5) {
          a.waypointIndex++;
          if (a.waypointIndex >= a.waypoints.length) {
            a.arrived = true;
            arrivedCount++;
          }
        } else {
          const step = Math.min(d, a.speed * speedScale * dt);
          a.x += (dx / d) * step;
          a.z += (dz / d) * step;
          if (world) {
            const safe = world.resolveObstacles(a.x, a.z, 2.8);
            a.x = safe.x;
            a.z = safe.z;
          }
          const targetHeading = Math.atan2(dx, dz);
          a.heading = lerpAngle(a.heading ?? targetHeading, targetHeading, Math.min(1, dt * 6.0));
          a.mesh.position.set(a.x, 0, a.z);
          a.mesh.rotation.y = a.heading;

          a.dustTimer -= dt;
          if (a.dustTimer <= 0 && spawnSmoke) {
            a.dustTimer = 0.34;
            spawnSmoke(a.x - (dx / d) * 4.5, 0.8, a.z - (dz / d) * 4.5, 0.9, 2.8, 0.34, 1.0, 0, 1.1, 0);
            world?.addTrackMark?.(a.x, a.z, a.heading, 4.4, 6.2);
          }
        }
      }
      if (arrivedCount === convoyAllies.length) {
        allConvoyArrived = true;
      }
    }

    // Riposte défensive des forces alliées au sol (fusillades & traçantes visibles façon "Death From Above")
    for (const a of this.allies) {
      if (!a.alive || this.enemies.length === 0) continue;
      a.fireCooldown = (a.fireCooldown ?? 1.6) - dt;
      if (a.fireCooldown <= 0) {
        a.fireCooldown = 1.05 + Math.random() * 1.25;
        let nearest = null;
        let best = 108;
        for (const e of this.enemies) {
          if (!e.alive || e.type === 'bunker') continue;
          const d = Math.hypot(e.x - a.x, e.z - a.z);
          if (d < best) {
            best = d;
            nearest = e;
          }
        }
        if (nearest) {
          let fx = a.x;
          let fz = a.z;
          if (a.defenderOffsets?.length) {
            const off = a.defenderOffsets[Math.floor(Math.random() * a.defenderOffsets.length)];
            fx += off[0];
            fz += off[1];
          }
          this.spawnAllyTracer(fx, fz, nearest);
          this.spawnMuzzleFlash(fx, 2.2, fz);
        }
      }
    }

    // 2. Mise à jour de l'IA ennemie (Pathfinding A* anti-blocage + Tactiques de combat réalistes)
    const aliveAllies = this.allies.filter((a) => a.alive);
    const assignAStarRoute = (e, destX, destZ) => {
      if (!world || !world.findPath) {
        e.route = [{ x: destX, z: destZ }];
        e.routeIndex = 0;
        return;
      }
      const safeDest = world.resolveObstacles(destX, destZ, e.collRadius || 3.5);
      const path = world.findPath(e.x, e.z, safeDest.x, safeDest.z, e.isVehicle);
      e.route = path && path.length > 0 ? path : [{ x: safeDest.x, z: safeDest.z }];
      e.routeIndex = 0;
      e.replanCooldown = 1.6;
    };

    const pickTacticalRepositionPoint = (e, target, minRadius, maxRadius, angleShiftRad) => {
      const baseAng = Math.atan2(e.z - target.z, e.x - target.x);
      const candAngs = [
        baseAng + angleShiftRad,
        baseAng - angleShiftRad,
        baseAng + angleShiftRad * 1.55,
        baseAng - angleShiftRad * 1.55,
      ];
      const rad = minRadius + Math.random() * (maxRadius - minRadius);
      for (const ang of candAngs) {
        const cx = Math.max(-390, Math.min(390, target.x + Math.cos(ang) * rad));
        const cz = Math.max(-390, Math.min(390, target.z + Math.sin(ang) * rad));
        if (!world || !world.isPointBlocked(cx, cz, (e.collRadius || 3.5) + 1.2)) {
          return { x: cx, z: cz };
        }
      }
      return { x: target.x + Math.cos(baseAng) * rad, z: target.z + Math.sin(baseAng) * rad };
    };

    for (const e of this.enemies) {
      if (!e.alive || aliveAllies.length === 0) continue;

      if (e.replanCooldown > 0) e.replanCooldown -= dt;
      if (e.evadeTimer > 0) {
        e.evadeTimer -= dt;
        if (e.evadeTimer <= 0 && e.aiLabel === 'ESQUIVE') e.aiLabel = '';
      }

      // Rideau fumigène thermique défensif (Char / VCI / Boss T-90M)
      if (e.pendingSmokeBurst) {
        e.pendingSmokeBurst = false;
        if (spawnSmoke) {
          for (let s = 0; s < 5; s++) {
            const ang = (s / 5) * Math.PI * 2 + Math.random() * 0.4;
            spawnSmoke(
              e.x + Math.cos(ang) * 5.2,
              2.6,
              e.z + Math.sin(ang) * 5.2,
              2.8,
              9.2,
              0.92,
              3.4,
              Math.cos(ang) * 2.5,
              1.4,
              Math.sin(ang) * 2.5
            );
          }
        }
      }

      let target = aliveAllies[0];
      let bestDist = Infinity;
      for (const a of aliveAllies) {
        const d = Math.hypot(a.x - e.x, a.z - e.z);
        if (d < bestDist) {
          bestDist = d;
          target = a;
        }
      }

      // Fuite / dispersion tactique après une explosion proche (en cherchant un couvert proche !)
      if (e.scatterTimer > 0) {
        e.scatterTimer -= dt;
        e.vx = e.scatterVx;
        e.vz = e.scatterVz;
        let nx = e.x + e.vx * dt;
        let nz = e.z + e.vz * dt;
        if (world) {
          const safe = world.resolveObstacles(nx, nz, e.collRadius || 1.4);
          nx = safe.x;
          nz = safe.z;
        }
        e.x = nx;
        e.z = nz;
        e.mesh.position.set(e.x, 0, e.z);
        e.mesh.rotation.y = Math.atan2(e.vx, e.vz);
        if (e.legs) {
          e.stridePhase += dt * 16;
          e.legs[0].rotation.x = Math.sin(e.stridePhase) * 0.8;
          e.legs[1].rotation.x = -Math.sin(e.stridePhase) * 0.8;
        }
        if (e.scatterTimer <= 0 && world?.findNearestCover) {
          const cov = world.findNearestCover(e.x, e.z, target.x, target.z, 68);
          if (cov) {
            e.coverPos = cov;
            e.aiState = 'COVER';
            e.aiLabel = 'COUVERT';
            assignAStarRoute(e, cov.x, cov.z);
          }
        }
        continue;
      }

      const dx = target.x - e.x;
      const dz = target.z - e.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      const desiredAngle = Math.atan2(dx, dz);

      // Choix dynamique de la tactique selon le rôle de l'unité
      if (e.spec.speed > 0) {
        if (e.aiState === 'SMOKE_EVADE' || e.aiState === 'RELOCATE') {
          e.relocateTimer -= dt;
          if ((!e.route || e.routeIndex >= e.route.length) && e.relocateTimer > 0.6) {
            const minR = e.type === 'artillery' || e.type === 'sam' ? Math.max(125, e.spec.range * 0.78) : 68;
            const maxR = e.type === 'artillery' || e.type === 'sam' ? Math.min(265, e.spec.range * 0.96) : 118;
            const shift = (0.58 + Math.random() * 0.45) * e.flankSide;
            const rep = pickTacticalRepositionPoint(e, target, minR, maxR, shift);
            assignAStarRoute(e, rep.x, rep.z);
          }
          if (e.relocateTimer <= 0 || (e.route && e.routeIndex >= e.route.length && e.relocateTimer < 4.5)) {
            e.aiState = 'ADVANCE';
            e.aiLabel = '';
            e.flankSide *= -1;
          }
        }

        // Pick-ups armés : contournement rapide sur les flancs dès < 155 m !
        if (e.type === 'technical' && e.aiState === 'ADVANCE' && dist < 155 && dist > e.spec.range * 0.85) {
          e.aiState = 'FLANK';
          e.aiLabel = 'FLANC';
          const flankPt = pickTacticalRepositionPoint(e, target, 62, 86, e.flankAngleOff);
          assignAStarRoute(e, flankPt.x, flankPt.z);
        }

        // Infanterie & RPG : recherche active de couvert derrière un bâtiment intact dès l'approche (< 215 m)
        if (
          (e.type === 'infantry' || e.type === 'rpg') &&
          e.aiState === 'ADVANCE' &&
          dist < 215 &&
          dist > e.spec.range * 0.72 &&
          !e.coverPos &&
          world?.findNearestCover
        ) {
          const cov = world.findNearestCover(e.x, e.z, target.x, target.z, 78);
          if (cov && Math.hypot(cov.x - target.x, cov.z - target.z) < dist + 20) {
            e.coverPos = cov;
            e.aiState = 'COVER';
            e.aiLabel = 'COUVERT';
            assignAStarRoute(e, cov.x, cov.z);
          }
        }
      }

      const mustReposition =
        (e.aiState === 'SMOKE_EVADE' || e.aiState === 'RELOCATE') &&
        e.route &&
        e.routeIndex < e.route.length;
      const movingToCover =
        e.aiState === 'COVER' &&
        e.coverPos &&
        Math.hypot(e.coverPos.x - e.x, e.coverPos.z - e.z) > 6.0;
      const technicalStrafe =
        e.type === 'technical' &&
        dist <= e.spec.range * (e.standoff ?? 0.92) + 8 &&
        dist >= 42 &&
        e.aiState !== 'SMOKE_EVADE';
      const needsAdvance =
        e.spec.speed > 0 &&
        (mustReposition || movingToCover || dist > e.spec.range * (e.standoff ?? 0.88));

      if (needsAdvance) {
        // 1. Suivre le graphe routier ou calculer un chemin A* garanti dégagé
        let goalX = movingToCover ? e.coverPos.x : target.x;
        let goalZ = movingToCover ? e.coverPos.z : target.z;
        const wpReach = e.isVehicle ? 14.5 : 9.5;

        while (e.route && e.routeIndex < e.route.length) {
          const wp = e.route[e.routeIndex];
          if (Math.hypot(wp.x - e.x, wp.z - e.z) < wpReach) {
            e.routeIndex++;
          } else {
            break;
          }
        }

        if (e.route && e.routeIndex < e.route.length) {
          goalX = e.route[e.routeIndex].x;
          goalZ = e.route[e.routeIndex].z;
        } else if (world && e.replanCooldown <= 0 && !world.isSegmentClear(e.x, e.z, goalX, goalZ, e.collRadius || 3.5)) {
          assignAStarRoute(e, goalX, goalZ);
          if (e.route.length > 0) {
            goalX = e.route[0].x;
            goalZ = e.route[0].z;
          }
        }

        // 2. Chien de garde anti-blocage : si progrès < 2 m en 0.9 s -> replanification A* immédiate !
        e.stuckCheckTimer -= dt;
        if (e.stuckCheckTimer <= 0) {
          const moved = Math.hypot(e.x - e.lastCheckX, e.z - e.lastCheckZ);
          e.lastCheckX = e.x;
          e.lastCheckZ = e.z;
          e.stuckCheckTimer = 0.9;
          if (moved < (e.isVehicle ? 2.2 : 1.3) && world) {
            const finalDestX = movingToCover ? e.coverPos.x : target.x;
            const finalDestZ = movingToCover ? e.coverPos.z : target.z;
            assignAStarRoute(e, finalDestX, finalDestZ);
            if (e.route.length > 0) {
              goalX = e.route[0].x;
              goalZ = e.route[0].z;
            }
          }
        }

        const gdx = goalX - e.x;
        const gdz = goalZ - e.z;
        const gDist = Math.max(0.01, Math.hypot(gdx, gdz));
        let ux = gdx / gDist;
        let uz = gdz / gDist;

        // 3. Évitement dynamique des bâtiments/murs/eau + dépassement coopératif des véhicules devant !
        if (world) {
          const steered = world.steerDirection(e.x, e.z, ux, uz, e.collRadius || 2.4);
          ux = steered.ux;
          uz = steered.uz;
        }

        if (e.isVehicle) {
          let sepX = 0;
          let sepZ = 0;
          for (const other of this.enemies) {
            if (other === e || !other.alive || !other.isVehicle) continue;
            const odx = e.x - other.x;
            const odz = e.z - other.z;
            const od = Math.hypot(odx, odz);
            if (od > 0.05 && od < 14.5) {
              const push = (14.5 - od) / 14.5;
              sepX += (odx / od) * push * 0.72;
              sepZ += (odz / od) * push * 0.72;
              const aheadDot = (-odx * ux - odz * uz) / od;
              if (aheadDot > 0.52) {
                sepX += -uz * e.flankSide * push * 0.95;
                sepZ += ux * e.flankSide * push * 0.95;
              }
            }
          }
          ux += sepX;
          uz += sepZ;
          const uLen = Math.hypot(ux, uz) || 1;
          ux /= uLen;
          uz /= uLen;
        }

        // Ralentissement réaliste en virage + bonus de vitesse en esquive/flanc/fumigène
        const moveAngle = Math.atan2(ux, uz);
        let turnDelta = moveAngle - (e.heading ?? moveAngle);
        while (turnDelta > Math.PI) turnDelta -= Math.PI * 2;
        while (turnDelta < -Math.PI) turnDelta += Math.PI * 2;
        const turnNorm = Math.min(1, Math.abs(turnDelta) / 1.2);
        const turnFactor = e.isVehicle ? 1 - 0.55 * turnNorm : 1 - 0.28 * turnNorm;
        const speedMult =
          e.aiState === 'SMOKE_EVADE'
            ? 1.18
            : e.evadeTimer > 0
            ? 1.26
            : e.aiState === 'FLANK'
            ? 1.12
            : 1.0;
        const stepSpeed = e.spec.speed * speedMult * Math.max(0.32, turnFactor);

        let nextX = e.x + ux * stepSpeed * dt;
        let nextZ = e.z + uz * stepSpeed * dt;

        // 4. Résolution stricte anti-traversée (0 % pénétration maison/mur/rivière/océan/oasis)
        if (world) {
          const safe = world.resolveObstacles(nextX, nextZ, e.collRadius || 2.4);
          nextX = safe.x;
          nextZ = safe.z;
        }

        const stepDx = nextX - e.x;
        const stepDz = nextZ - e.z;
        e.vx = stepDx / Math.max(0.001, dt);
        e.vz = stepDz / Math.max(0.001, dt);
        e.x = nextX;
        e.z = nextZ;

        if (Math.hypot(stepDx, stepDz) > 0.01) {
          const moveAng = Math.atan2(stepDx, stepDz);
          e.heading = lerpAngle(e.heading, moveAng, Math.min(1, dt * (e.isVehicle ? 5.8 : 10.5)));
        }
        e.mesh.position.set(e.x, 0, e.z);
        e.mesh.rotation.y = e.heading;
        if (e.turret) {
          e.turret.rotation.y = lerpAngle(e.turret.rotation.y, desiredAngle - e.heading, Math.min(1, dt * 4.8));
        }

        if (e.legs) {
          e.stridePhase += dt * 11;
          e.legs[0].rotation.x = Math.sin(e.stridePhase) * 0.65;
          e.legs[1].rotation.x = -Math.sin(e.stridePhase) * 0.65;
        } else if (spawnSmoke) {
          e.dustTimer -= dt;
          if (e.dustTimer <= 0) {
            e.dustTimer = e.type === 'technical' ? 0.22 : 0.36;
            const backX = e.x - Math.sin(e.heading) * 4.2;
            const backZ = e.z - Math.cos(e.heading) * 4.2;
            spawnSmoke(backX, 0.9, backZ, 0.95, 2.9, 0.36, 1.05, 0, 1.2, 0);
            if (e.type === 'tank' || e.type === 'boss_tank' || e.type === 'apc') {
              const tw = e.type === 'boss_tank' ? 8.2 : e.type === 'tank' ? 6.2 : 4.8;
              world?.addTrackMark?.(e.x, e.z, e.heading, tw, 7.0);
            }
          }
        }
      } else {
        if (technicalStrafe) {
          // Harcèlement mobile : le pick-up contourne l'objectif en tirant !
          e.aiLabel = 'FLANC';
          const tangentX = (-dz / dist) * e.flankSide;
          const tangentZ = (dx / dist) * e.flankSide;
          let ux = tangentX;
          let uz = tangentZ;
          if (world) {
            const st = world.steerDirection(e.x, e.z, ux, uz, e.collRadius || 3.2);
            ux = st.ux;
            uz = st.uz;
            if (st.steered) e.flankSide *= -1;
          }
          const spd = e.spec.speed * 0.62;
          let nx = e.x + ux * spd * dt;
          let nz = e.z + uz * spd * dt;
          if (world) {
            const safe = world.resolveObstacles(nx, nz, e.collRadius || 3.2);
            nx = safe.x;
            nz = safe.z;
          }
          e.vx = (nx - e.x) / Math.max(0.001, dt);
          e.vz = (nz - e.z) / Math.max(0.001, dt);
          e.x = nx;
          e.z = nz;
          e.heading = lerpAngle(e.heading, Math.atan2(e.vx, e.vz), Math.min(1, dt * 5.0));
          e.mesh.position.set(e.x, 0, e.z);
          e.mesh.rotation.y = e.heading;
        } else {
          e.vx = 0;
          e.vz = 0;

          // Mouvement de combat : l'infanterie se décale latéralement à couvert
          if (!e.isVehicle && e.spec.speed > 0) {
            e.weavePhase = (e.weavePhase ?? 0) + dt * (e.weaveSpeed ?? 0.8);
            const weave = Math.sin(e.weavePhase) * 0.9;
            const rightX = Math.cos(desiredAngle);
            const rightZ = -Math.sin(desiredAngle);
            let wx = e.x + rightX * weave * dt;
            let wz = e.z + rightZ * weave * dt;
            if (world) {
              const safe = world.resolveObstacles(wx, wz, e.collRadius || 1.3);
              wx = safe.x;
              wz = safe.z;
            }
            e.x = wx;
            e.z = wz;
            e.mesh.position.set(e.x, 0, e.z);
            if (e.legs) {
              e.stridePhase += dt * Math.abs(weave) * 9;
              e.legs[0].rotation.x = Math.sin(e.stridePhase) * 0.5;
              e.legs[1].rotation.x = -Math.sin(e.stridePhase) * 0.5;
            }
          }
        }

        if (e.turret) {
          e.turret.rotation.y = lerpAngle(e.turret.rotation.y, desiredAngle - e.heading, Math.min(1, dt * 5.2));
        } else if (e.spec.speed > 0 && !technicalStrafe) {
          e.heading = lerpAngle(e.heading, desiredAngle, Math.min(1, dt * 6.0));
          e.mesh.rotation.y = e.heading;
        }

        // Débarquement tactique du camion de transport de troupes (escouade vers couvert + camion vide se retire !)
        if (e.spec.deploysSquad && !e.deployed) {
          e.deployed = true;
          for (let s = 0; s < 4; s++) {
            const ang = (s / 4) * Math.PI * 2;
            const pt = world
              ? world.resolveObstacles(e.x + Math.cos(ang) * 7, e.z + Math.sin(ang) * 7, 1.4)
              : { x: e.x + Math.cos(ang) * 7, z: e.z + Math.sin(ang) * 7 };
            const sold = this.spawnEnemy('infantry', pt.x, pt.z, 1.0);
            if (sold && world?.findNearestCover) {
              const cov = world.findNearestCover(pt.x, pt.z, target.x, target.z, 55);
              if (cov) {
                sold.coverPos = cov;
                sold.aiState = 'COVER';
                sold.aiLabel = 'COUVERT';
                assignAStarRoute(sold, cov.x, cov.z);
              }
            }
          }
          const rpgPt = world
            ? world.resolveObstacles(e.x + 6, e.z - 5, 1.4)
            : { x: e.x + 6, z: e.z - 5 };
          this.spawnEnemy('rpg', rpgPt.x, rpgPt.z, 1.0);
          callbacks.onTroopsDeployed?.(e);

          // Le camion vide dégage la voie pour les chars suivants !
          e.aiState = 'RELOCATE';
          e.aiLabel = 'REPLI';
          e.relocateTimer = 7.0;
          const pull = pickTacticalRepositionPoint(e, target, 125, 175, 0.85 * e.flankSide);
          assignAStarRoute(e, pull.x, pull.z);
        }

        // Le Boss Char de Commandement tire aussi occasionnellement un SAM sur l'AC-130 !
        if (e.spec.isBoss && callbacks.aircraftPos) {
          e.samCooldown -= dt;
          if (e.samCooldown <= 0) {
            e.samCooldown = 14.5;
            this.spawnMuzzleFlash(e.x, 6.2, e.z, 3.8);
            this.spawnSamMissile(e.x, e.z);
            callbacks.onSamLaunched?.(e);
          }
        }

        const dmgMult = callbacks.enemyDmgMult || 1.0;
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0) {
          e.fireCooldown = e.spec.fireInterval * (0.85 + Math.random() * 0.3);
          e.salvosFired++;

          if (e.spec.firesSam && !e.spec.isBoss && callbacks.aircraftPos) {
            this.spawnMuzzleFlash(e.x, 5.2, e.z, 3.6);
            if (spawnSmoke) {
              spawnSmoke(e.x, 3.0, e.z, 2.2, 6.5, 0.95, 1.4, 0, 4.5, 0);
            }
            this.spawnSamMissile(e.x, e.z);
            callbacks.onSamLaunched?.(e);

            // Tactique SAM : "Tire et Décampe" après lancement !
            e.aiState = 'RELOCATE';
            e.aiLabel = 'REPLI';
            e.relocateTimer = 6.2;
            e.route = [];
            e.routeIndex = 0;
          } else if (e.spec.firesSalvo) {
            const dmgEach = e.spec.dps * 0.7 * dmgMult;
            for (let r = 0; r < 4; r++) {
              this.pendingSalvos.push({
                delay: r * 0.22,
                shooter: e,
                target,
                damage: dmgEach,
              });
            }
            if (spawnSmoke) {
              spawnSmoke(e.x, 3.4, e.z, 2.4, 6.0, 0.92, 1.2, 0, 3.5, 0);
            }
            callbacks.onEnemyRocket?.(e);

            // Tactique Grad MLRS : change de position après chaque salve !
            e.aiState = 'RELOCATE';
            e.aiLabel = 'REPLI';
            e.relocateTimer = 6.8;
            e.route = [];
            e.routeIndex = 0;
          } else {
            const dmg = e.spec.dps * (e.spec.fireInterval * 0.45) * dmgMult;
            const isRocket = Boolean(e.spec.firesRocket);
            const heavy = isRocket || Boolean(e.spec.firesShell);

            if (isRocket && spawnSmoke) {
              const bx = e.x - (dx / dist) * 2.5;
              const bz = e.z - (dz / dist) * 2.5;
              spawnSmoke(bx, 2.2, bz, 1.3, 4.0, 0.92, 0.95, -(dx / dist) * 8, 2.0, -(dz / dist) * 8);
            }

            this.spawnEnemyProjectile(e.x, e.z, target, dmg, heavy, isRocket);
            if (heavy && callbacks.onEnemyRocket) {
              callbacks.onEnemyRocket(e);
            }

            // Chars lourds : décalage tactique de flanc tous les 3 obus tirés
            if ((e.type === 'tank' || e.type === 'boss_tank') && e.salvosFired % 3 === 0) {
              e.aiState = 'RELOCATE';
              e.aiLabel = 'FLANC';
              e.relocateTimer = 4.6;
              e.route = [];
              e.routeIndex = 0;
            }
          }
        }
      }
    }

    // 2b. Exécution des salves Grad programmées (pilotées par dt, respecte la pause)
    for (let i = this.pendingSalvos.length - 1; i >= 0; i--) {
      const sv = this.pendingSalvos[i];
      sv.delay -= dt;
      if (sv.delay <= 0) {
        this.pendingSalvos.splice(i, 1);
        if (sv.shooter?.alive && sv.target?.alive) {
          this.spawnEnemyProjectile(
            sv.shooter.x + (Math.random() - 0.5) * 3,
            sv.shooter.z + (Math.random() - 0.5) * 3,
            sv.target,
            sv.damage,
            true,
            true
          );
        }
      }
    }

    // 3. Projectiles ennemis (avec fumée de propulseur pour les roquettes RPG)
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      p.mesh.position.lerpVectors(p.start, p.end, t);
      p.mesh.position.y += Math.sin(t * Math.PI) * (p.isHeavy ? 6.5 : 1.5);

      if (p.isRocket && spawnSmoke) {
        p.trailTimer -= dt;
        if (p.trailTimer <= 0) {
          p.trailTimer = 0.06;
          spawnSmoke(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, 0.7, 2.1, 0.82, 0.6, 0, 0.6, 0);
        }
      }

      if (t >= 1) {
        this.group.remove(p.mesh);
        this.disposeSubtree(p.mesh);
        this.enemyProjectiles.splice(i, 1);
        if (p.targetAlly && p.targetAlly.alive) {
          this.damageAlly(p.targetAlly, p.damage);
          if (callbacks.onAllyDamaged) {
            callbacks.onAllyDamaged(p.end, p.damage, p.isHeavy);
          }
        }
      }
    }

    // 3b. Missiles sol-air SAM grimpant vers l'AC-130
    if (callbacks.aircraftPos) {
      for (let i = this.incomingSams.length - 1; i >= 0; i--) {
        const s = this.incomingSams[i];
        s.elapsed += dt;
        const t = Math.min(1, s.elapsed / s.duration);
        s.pos.lerpVectors(s.start, callbacks.aircraftPos, t * t * 0.35 + t * 0.65);
        s.mesh.position.copy(s.pos);
        s.mesh.lookAt(callbacks.aircraftPos);
        s.mesh.rotateX(Math.PI / 2);

        if (spawnSmoke) {
          s.trailTimer -= dt;
          if (s.trailTimer <= 0) {
            s.trailTimer = 0.045;
            spawnSmoke(s.pos.x, s.pos.y, s.pos.z, 1.1, 3.6, 0.94, 0.95, 0, 1.0, 0);
          }
        }

        if (t >= 1) {
          this.group.remove(s.mesh);
          this.disposeSubtree(s.mesh);
          this.incomingSams.splice(i, 1);
          callbacks.onGunshipHit?.();
        }
      }
    }

    // 3c. Hélicoptère d'extraction 3D (Mission 3 Tonnerre Noir)
    if (this.extractionChopper) {
      const ch = this.extractionChopper;
      ch.mainRotor.rotation.y += dt * 26;
      ch.strobe.visible = Math.sin(this.elapsed * 9.5) > 0.4;
      const toTarget = new THREE.Vector3().subVectors(ch.target, ch.mesh.position);
      const dist = toTarget.length();
      if (dist > 1.5) {
        const spd = Math.min(dist, Math.max(8, dist * 0.45) * dt);
        ch.mesh.position.addScaledVector(toTarget.normalize(), spd);
        ch.mesh.lookAt(ch.target.x, ch.mesh.position.y, ch.target.z);
      } else {
        ch.landed = true;
        if (spawnSmoke && Math.random() < dt * 7) {
          const ang = Math.random() * Math.PI * 2;
          spawnSmoke(ch.target.x + Math.cos(ang) * 9, 1.2, ch.target.z + Math.sin(ang) * 9, 1.2, 3.8, 0.35, 0.9, Math.cos(ang) * 8, 1.2, Math.sin(ang) * 8);
        }
      }
    }

    // 4. Traçantes défensives alliées
    for (let i = this.allyTracers.length - 1; i >= 0; i--) {
      const tr = this.allyTracers[i];
      tr.elapsed += dt;
      const t = Math.min(1, tr.elapsed / tr.duration);
      tr.mesh.position.lerpVectors(tr.start, tr.end, t);
      if (t >= 1) {
        this.group.remove(tr.mesh);
        this.disposeSubtree(tr.mesh);
        this.allyTracers.splice(i, 1);
      }
    }

    // 5. Flashes de bouche
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const fl = this.muzzleFlashes[i];
      fl.age += dt;
      if (fl.age >= fl.maxAge) {
        this.group.remove(fl.mesh);
        this.disposeSubtree(fl.mesh);
        this.muzzleFlashes.splice(i, 1);
      } else {
        fl.mat.opacity = 1 - fl.age / fl.maxAge;
      }
    }

    // 6. Épaves en feu avec colonnes continues de fumée chaude dérivant au vent
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i];
      w.age += dt;
      const flicker = 0.72 + Math.sin(this.elapsed * 20 + i * 3) * 0.28;
      const lifeRatio = Math.max(0, 1 - w.age / w.maxAge);
      w.fireCore.scale.setScalar(Math.max(0.01, lifeRatio * 1.5 * flicker));

      if (lifeRatio > 0.25 && spawnSmoke) {
        w.smokeTimer -= dt;
        if (w.smokeTimer <= 0) {
          w.smokeTimer = 0.42 + Math.random() * 0.35;
          spawnSmoke(w.x, 2.2, w.z, 1.3 * w.scale, 5.2 * w.scale, 0.58 * lifeRatio + 0.22, 2.8, 1.6, 5.4, 0.5);
        }
      }

      if (w.age >= w.maxAge) {
        this.group.remove(w.group);
        this.disposeSubtree(w.group);
        this.wrecks.splice(i, 1);
      }
    }

    return { allConvoyArrived };
  }
}
