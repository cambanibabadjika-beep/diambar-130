// SPECTRE-130 — Système d'armement balistique réaliste (25mm, 40mm, 105mm)
// Arcs balistiques 3D, traînées de fumée, doubles ondes de choc 105mm, explosions secondaires (cook-off & dépôts),
// recul latéral de fuselage, lueur de bouche FLIR et refroidissement/rechargement réalistes.

import * as THREE from '../assets/vendor/three.module.js';
import { WEAPON_ORDER, getUpgradedWeaponStats, getSystemStats, DEFAULT_UPGRADES } from './config.js';
import { makeHotMaterial } from './world.js';

export class WeaponSystem {
  constructor(scene, audio, camera, flirRenderer, world, entities) {
    this.scene = scene;
    this.audio = audio;
    this.camera = camera;
    this.flir = flirRenderer;
    this.world = world;
    this.entities = entities;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.upgrades = { ...DEFAULT_UPGRADES };
    this.activeWeaponId = '25mm';
    this.state = {};
    this.projectiles = [];
    this.particles = [];
    this.shockwaves = [];
    this.pendingSecondaries = [];
    this.flares = [];
    this.laserMissiles = [];
    this.flareCooldown = 0;
    this.flareMaxCooldown = 12.0;
    this.missileCooldown = 0;
    this.missileMaxCooldown = 18.0;

    // Anneau 3D de zone d'effet au sol (40mm / 105mm)
    this.groundRingMat = makeHotMaterial(0.88, {
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.groundRing = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.0, 48), this.groundRingMat);
    this.groundRing.rotation.x = -Math.PI / 2;
    this.groundRing.position.y = 0.22;
    this.group.add(this.groundRing);

    // Géométries partagées (60 FPS constants)
    this.geoSphere = new THREE.SphereGeometry(1, 8, 7);
    this.geoRing = new THREE.RingGeometry(0.76, 1.0, 40);
    this.geoThinRing = new THREE.RingGeometry(0.90, 1.0, 44);
    this.geoTracer = new THREE.CylinderGeometry(0.16, 0.48, 1, 6);
    this.geoTracer.rotateX(Math.PI / 2);

    this.maxParticles = this.flir?.isMobile ? 140 : 340;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.aimAssistStrength = 0.72;
    this.onWeaponFired = null;
    this.onWeaponReloaded = null;
    this.onWeaponSwitched = null;

    this.reset(this.upgrades);
  }

  disposeMaterial(mat) {
    if (!mat) return;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose?.());
    else mat.dispose?.();
  }

  reset(upgrades = DEFAULT_UPGRADES) {
    this.upgrades = { ...DEFAULT_UPGRADES, ...upgrades };
    this.activeWeaponId = '25mm';
    this.maxParticles = this.flir?.isMobile ? 140 : 340;
    this.shotsFired = 0;
    this.shotsHit = 0;

    for (const p of this.projectiles) {
      this.group.remove(p.mesh);
      this.disposeMaterial(p.mesh.material);
      if (p.markerMesh) {
        this.group.remove(p.markerMesh);
        this.disposeMaterial(p.markerMesh.material);
      }
    }
    for (const pt of this.particles) {
      this.group.remove(pt.mesh);
      this.disposeMaterial(pt.mat);
    }
    for (const sw of this.shockwaves) {
      this.group.remove(sw.mesh);
      this.disposeMaterial(sw.mat);
    }
    for (const fl of this.flares) {
      this.group.remove(fl.mesh);
      this.disposeMaterial(fl.mat);
    }
    for (const lm of this.laserMissiles) {
      this.group.remove(lm.mesh);
      this.disposeMaterial(lm.mat);
    }
    this.projectiles = [];
    this.particles = [];
    this.shockwaves = [];
    this.pendingSecondaries = [];
    this.flares = [];
    this.laserMissiles = [];

    const sys = getSystemStats(this.upgrades);
    this.flareMaxCooldown = sys.flareCooldown;
    this.flareCooldown = 0;
    this.missileMaxCooldown = sys.missileCooldown;
    this.missileCooldown = 0;

    this.state = {};
    for (const id of WEAPON_ORDER) {
      const stats = getUpgradedWeaponStats(id, this.upgrades);
      this.state[id] = {
        stats,
        fireCooldown: 0,
        heat: 0,
        overheated: false,
        ammo: stats.magazineSize || 999,
        maxAmmo: stats.magazineSize || 999,
        reloading: false,
        reloadTimer: 0,
      };
    }
  }

  selectWeapon(weaponId) {
    if (!this.state[weaponId]) return;
    if (this.activeWeaponId !== weaponId) {
      this.activeWeaponId = weaponId;
      this.audio.playWeaponSwitch(weaponId);
      this.onWeaponSwitched?.(weaponId);
    }
  }

  cycleWeapon(dir = 1) {
    const idx = WEAPON_ORDER.indexOf(this.activeWeaponId);
    const nextIdx = (idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.selectWeapon(WEAPON_ORDER[nextIdx]);
    return this.activeWeaponId;
  }

  manualReload() {
    const st = this.state[this.activeWeaponId];
    if (!st || st.stats.usesHeat || st.reloading || st.ammo >= st.maxAmmo) return;
    st.reloading = true;
    st.reloadTimer = st.stats.reloadTime;
    this.audio.playReload(this.activeWeaponId);
  }

  getActiveState() {
    return this.state[this.activeWeaponId];
  }

  canFire() {
    const st = this.state[this.activeWeaponId];
    if (!st || st.fireCooldown > 0) return false;
    if (st.stats.usesHeat) return !st.overheated;
    return !st.reloading && st.ammo > 0;
  }

  /**
   * Tire un projectile balistique réaliste depuis l'armement bâbord de l'AC-130
   */
  tryFire(targetPoint, onImpactCallback) {
    if (!this.canFire()) return false;

    const id = this.activeWeaponId;
    const st = this.state[id];
    const stats = st.stats;

    st.fireCooldown = 1 / stats.fireRate;
    this.shotsFired++;

    if (stats.usesHeat) {
      st.heat = Math.min(100, st.heat + stats.heatPerShot);
      if (st.heat >= 100) {
        st.overheated = true;
        this.audio.playOverheat();
      }
    } else {
      st.ammo--;
      if (st.ammo <= 0) {
        st.reloading = true;
        st.reloadTimer = stats.reloadTime;
        this.audio.playReload(id);
      }
    }

    // Légère dispersion balistique réaliste + calculateur de tir FCC (anticipation assistée en Standard/Vétéran)
    const heatDispersion = stats.usesHeat ? 1 + (st.heat / 100) * 0.35 : 1;
    const spreadAng = Math.random() * Math.PI * 2;
    const spreadDist = Math.random() * stats.spread * heatDispersion;

    let aimX = targetPoint.x;
    let aimZ = targetPoint.z;
    const start = this.camera.gunPos.clone();
    const baseFlight = this.camera.computeFlightTime(stats.muzzleVelocity, targetPoint);

    // Assistance balistique FCC (comme le calculateur de tir réel de l'AC-130J) :
    // si le viseur est proche d'une cible ennemie, compense automatiquement le mouvement pendant le vol.
    if (this.aimAssistStrength > 0.01 && this.entities?.enemies?.length) {
      const snapRadius = id === 'gbu39' ? 34 : id === '105mm' ? 28 : id === '40mm' ? 22 : id === '30mm' ? 19 : 17;
      let bestEnemy = null;
      let bestDist = snapRadius;
      for (const e of this.entities.enemies) {
        if (!e.alive) continue;
        const dNow = Math.hypot(e.x - targetPoint.x, e.z - targetPoint.z);
        const leadX = e.x + (e.vx || 0) * baseFlight;
        const leadZ = e.z + (e.vz || 0) * baseFlight;
        const dLead = Math.hypot(leadX - targetPoint.x, leadZ - targetPoint.z);
        const dMin = Math.min(dNow, dLead);
        if (dMin < bestDist) {
          bestDist = dMin;
          bestEnemy = { e, leadX, leadZ };
        }
      }
      if (bestEnemy) {
        const pull = this.aimAssistStrength * (1 - (bestDist / snapRadius) * 0.35);
        aimX += (bestEnemy.leadX - aimX) * pull;
        aimZ += (bestEnemy.leadZ - aimZ) * pull;
      }
    }

    const impact = new THREE.Vector3(
      aimX + Math.cos(spreadAng) * spreadDist,
      0.15,
      aimZ + Math.sin(spreadAng) * spreadDist
    );

    const flightTime = this.camera.computeFlightTime(stats.muzzleVelocity, impact);

    // Traçante lumineuse 3D haute visibilité (or-blanc incandescent façon Shadow Company AC-130)
    const tracerLen = id === 'gbu39' ? 26 : id === '105mm' ? 24 : id === '40mm' ? 16 : id === '30mm' ? 15 : 13;
    const tracerMat = makeHotMaterial(1.0);
    tracerMat.color.setHex(
      id === 'gbu39'
        ? 0xffd27a
        : id === '105mm'
        ? 0xfff3c4
        : id === '40mm'
        ? 0xffe6a8
        : id === '30mm'
        ? 0xffd890
        : 0xfff8dc
    );
    const tracerMesh = new THREE.Mesh(this.geoTracer, tracerMat);
    tracerMesh.scale.set(stats.tracerWidth, stats.tracerWidth, tracerLen);
    tracerMesh.position.copy(start);
    tracerMesh.lookAt(impact);
    this.group.add(tracerMesh);

    // Anneau balistique au sol pendant le temps de vol (30mm / 40mm / 105mm / GBU-39)
    let markerMesh = null;
    if (id !== '25mm') {
      const mMat = makeHotMaterial(0.95, {
        transparent: true,
        opacity: id === 'gbu39' ? 0.68 : 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      if (id === 'gbu39') mMat.color.setHex(0xffcf60);
      markerMesh = new THREE.Mesh(this.geoThinRing, mMat);
      markerMesh.rotation.x = -Math.PI / 2;
      markerMesh.position.set(impact.x, 0.28, impact.z);
      markerMesh.scale.setScalar(stats.splashRadius * 0.9);
      this.group.add(markerMesh);
    }

    this.projectiles.push({
      weaponId: id,
      stats,
      start,
      impact,
      elapsed: 0,
      flightTime,
      arcHeight: id === 'gbu39' ? 26 : id === '105mm' ? 14 : id === '40mm' ? 6 : id === '30mm' ? 3.2 : 1.5,
      trailTimer: 0,
      mesh: tracerMesh,
      markerMesh,
      onImpactCallback,
    });

    // Audio multi-couches + flash de bouche bâbord + recul physique de l'avion
    this.audio.playWeaponFire(id, flightTime);
    this.camera.addShake(stats.shakeFire);
    if (id === 'gbu39') {
      this.camera.addRecoilRoll?.(0.065);
      this.flir.triggerMuzzleFlash?.(0.45);
    } else if (id === '105mm') {
      this.camera.addRecoilRoll?.(0.145);
      this.flir.triggerMuzzleFlash?.(1.0);
    } else if (id === '40mm') {
      this.camera.addRecoilRoll?.(0.048);
      this.flir.triggerMuzzleFlash?.(0.52);
    } else if (id === '30mm') {
      this.camera.addRecoilRoll?.(0.024);
      this.flir.triggerMuzzleFlash?.(0.34);
    } else {
      this.camera.addRecoilRoll?.(0.008);
      this.flir.triggerMuzzleFlash?.(0.20);
    }
    this.onWeaponFired?.(id, flightTime);

    return true;
  }

  hasActiveLaserMissile() {
    return this.laserMissiles.length > 0;
  }

  /**
   * Tire un missile guidé laser AGM-114 qui suit en temps réel la position du viseur du joueur !
   */
  fireLaserMissile(initialTarget, onImpactCallback) {
    if (this.missileCooldown > 0) return false;
    this.missileCooldown = this.missileMaxCooldown;

    const start = this.camera.gunPos.clone();
    const mat = makeHotMaterial(1.0);
    const mesh = new THREE.Mesh(this.geoTracer, mat);
    mesh.scale.set(1.15, 1.15, 14);
    mesh.position.copy(start);
    mesh.lookAt(initialTarget);
    this.group.add(mesh);

    this.laserMissiles.push({
      mesh,
      mat,
      pos: start.clone(),
      target: initialTarget.clone(),
      speed: 148,
      elapsed: 0,
      maxTime: 3.6,
      trailTimer: 0,
      onImpactCallback,
    });

    this.shotsFired++;
    this.audio.playLaserMissileLaunch?.();
    this.flir.triggerMuzzleFlash?.(0.65);
    this.camera.addShake(0.45);
    return true;
  }

  /**
   * Largage des leurres infrarouges "Angel of Death" (déviation des missiles SAM + panaches 3D incandescents)
   */
  deployFlares() {
    if (this.flareCooldown > 0) return { deployed: false, deflected: 0 };

    this.flareCooldown = this.flareMaxCooldown;
    this.audio.playFlareVolley?.();
    this.flir.triggerMuzzleFlash?.(0.75);

    const camPos = this.camera.aircraftPos;
    const forward = new THREE.Vector3();
    this.camera.camera.getWorldDirection(forward).normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const down = new THREE.Vector3(0, -1, 0);

    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spreadIdx = Math.floor(i / 2);
      const start = camPos
        .clone()
        .addScaledVector(forward, 18 + spreadIdx * 2.5)
        .addScaledVector(down, 7 + spreadIdx * 0.6)
        .addScaledVector(right, side * (4 + spreadIdx * 1.4));

      const vel = forward
        .clone()
        .multiplyScalar(22 + Math.random() * 10)
        .addScaledVector(right, side * (16 + spreadIdx * 5.2 + Math.random() * 5))
        .addScaledVector(down, 14 + Math.random() * 8);

      const mat = makeHotMaterial(1.0, { transparent: true, opacity: 1.0 });
      const mesh = new THREE.Mesh(this.geoSphere, mat);
      mesh.position.copy(start);
      mesh.scale.setScalar(1.35);
      this.group.add(mesh);

      this.flares.push({
        mesh,
        mat,
        vel,
        age: 0,
        maxAge: 2.3 + Math.random() * 0.6,
        smokeTimer: 0,
      });
    }

    const deflected = this.entities.spoofIncomingSams((pos) => {
      this.spawnSmokePuff(pos.x, pos.y, pos.z, 3.0, 11.0, 1.0, 1.3, 0, 2, 0);
      this.audio.playSamIntercept?.();
    });

    return { deployed: true, deflected };
  }

  computeSpatialAudio(worldX, worldZ) {
    const w = typeof window !== 'undefined' ? Math.max(1, window.innerWidth) : 1280;
    const h = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : 720;
    const proj = this.camera.worldToScreen(new THREE.Vector3(worldX, 0, worldZ), w, h);
    const pan = Math.max(-0.85, Math.min(0.85, (proj.x / w) * 2 - 1));
    const zoomFactor = this.camera.getZoomConfig ? this.camera.getZoomConfig().factor : 1;
    return { pan, zoomFactor };
  }

  /**
   * Utilitaire réutilisable pour poussière de véhicules, fumée d'épaves ou souffle RPG
   */
  spawnSmokePuff(x, y, z, startScale = 1.4, endScale = 4.2, heat = 0.55, maxAge = 1.6, vx = 0, vy = 3.2, vz = 0) {
    if (this.particles.length >= Math.floor(this.maxParticles * 0.9)) return;
    const mat = makeHotMaterial(heat, { transparent: true, opacity: 0.58, depthWrite: false });
    const mesh = new THREE.Mesh(this.geoSphere, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      mat,
      vx: vx + 1.8, // léger vent dominant sur la vallée
      vy,
      vz: vz + 0.4,
      age: 0,
      maxAge,
      startScale,
      endScale,
      startHeat: heat,
      endHeat: 0.22,
      gravity: -0.25,
      bounce: false,
    });
  }

  /**
   * Programme une explosion secondaire (cook-off de char/VCI ou dépôt de carburant)
   */
  scheduleSecondaryExplosion(x, z, delay = 0.45, radius = 22, damage = 220, onImpactCallback = null) {
    this.pendingSecondaries.push({
      x,
      z,
      delay,
      radius,
      damage,
      onImpactCallback,
    });
  }

  spawnExplosion(x, z, weaponId, splashRadius) {
    const isGbu = weaponId === 'gbu39';
    const is105 = isGbu || weaponId === '105mm' || weaponId === 'fuel';
    const is40 = !is105 && (weaponId === '40mm' || weaponId === '30mm' || weaponId === 'cookoff');
    const is25 = !is105 && !is40;

    // 1. Onde de choc supersonique + dôme flash thermique (style Shadow Company AC-130)
    if (is105 || is40) {
      const swMat = makeHotMaterial(1.0, {
        transparent: true,
        opacity: is105 ? 1.0 : 0.86,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      swMat.color.setHex(is105 ? 0xfff8e2 : 0xffe8b8);
      const sw = new THREE.Mesh(this.geoThinRing, swMat);
      sw.rotation.x = -Math.PI / 2;
      sw.position.set(x, 0.6, z);
      sw.scale.setScalar(1.4);
      this.group.add(sw);
      this.shockwaves.push({
        mesh: sw,
        mat: swMat,
        age: 0,
        maxAge: is105 ? 0.64 : 0.36,
        maxRadius: splashRadius * (is105 ? 1.72 : 1.16),
      });

      // Dôme flash aveuglant initial (0,16 s) + deuxième onde poussiéreuse lourde pour le 105 mm
      if (is105) {
        const flashMat = makeHotMaterial(1.0, { transparent: true, opacity: 0.96, depthWrite: false });
        flashMat.color.setHex(0xfffbe6);
        const flashDome = new THREE.Mesh(this.geoSphere, flashMat);
        flashDome.position.set(x, 1.2, z);
        flashDome.scale.setScalar(4.0);
        this.group.add(flashDome);
        this.particles.push({
          mesh: flashDome,
          mat: flashMat,
          kind: 'flash',
          vx: 0,
          vy: 2.0,
          vz: 0,
          age: 0,
          maxAge: 0.22,
          startScale: 4.5,
          endScale: splashRadius * 0.78,
          startHeat: 1.0,
          endHeat: 0.85,
          gravity: 0,
          bounce: false,
        });

        const dustMat = makeHotMaterial(0.78, {
          transparent: true,
          opacity: 0.76,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        dustMat.color.setHex(0xd4c3a3);
        const dustRing = new THREE.Mesh(this.geoRing, dustMat);
        dustRing.rotation.x = -Math.PI / 2;
        dustRing.position.set(x, 0.42, z);
        dustRing.scale.setScalar(2.2);
        this.group.add(dustRing);
        this.shockwaves.push({
          mesh: dustRing,
          mat: dustMat,
          age: 0,
          maxAge: 1.15,
          maxRadius: splashRadius * 1.28,
        });
      }
    } else if (is25) {
      // Micro-anneau d'impact sec HEI 25 mm (visible au strafing sur route et sol)
      const sw25Mat = makeHotMaterial(0.95, {
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      sw25Mat.color.setHex(0xfff0c8);
      const sw25 = new THREE.Mesh(this.geoThinRing, sw25Mat);
      sw25.rotation.x = -Math.PI / 2;
      sw25.position.set(x, 0.35, z);
      sw25.scale.setScalar(0.6);
      this.group.add(sw25);
      this.shockwaves.push({
        mesh: sw25,
        mat: sw25Mat,
        age: 0,
        maxAge: 0.20,
        maxRadius: Math.max(3.6, splashRadius * 1.15),
      });
    }

    // 2. Boule de feu thermique incandescente multi-noyaux (blanc-or -> orange vif -> braise)
    const coreCount = is105 ? 6 : is40 ? 3 : 1;
    for (let i = 0; i < coreCount; i++) {
      const mat = makeHotMaterial(1.0, { transparent: true, opacity: 0.98 });
      const mesh = new THREE.Mesh(this.geoSphere, mat);
      const r0 = is105 ? 4.5 + i * 1.7 : is40 ? 2.4 + i * 0.5 : 1.25;
      mesh.position.set(
        x + (Math.random() - 0.5) * r0 * 0.72,
        r0 * 0.55 + i * (is105 ? 2.1 : 0.6),
        z + (Math.random() - 0.5) * r0 * 0.72
      );
      mesh.scale.setScalar(r0);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        kind: 'fire',
        vx: (Math.random() - 0.5) * 4.8,
        vy: is105 ? 16 + i * 4.5 : is40 ? 9.5 + i * 2.0 : 5.2,
        vz: (Math.random() - 0.5) * 4.8,
        age: 0,
        maxAge: is105 ? 0.88 + i * 0.09 : is40 ? 0.48 : 0.22,
        startScale: r0,
        endScale: r0 * (is105 ? 3.5 : is40 ? 2.35 : 2.1),
        startHeat: 1.0,
        endHeat: 0.38,
        gravity: 0,
        bounce: false,
      });
    }

    // 3. Panache champignon 105 mm / geyser vertical de poussière & fumée 40 mm & 25 mm
    const smokeCount = is105 ? 16 : is40 ? 8 : 3;
    for (let i = 0; i < smokeCount; i++) {
      const isCap = is105 && i >= 6;
      const mat = makeHotMaterial(0.86, { transparent: true, opacity: is105 ? 0.80 : is40 ? 0.62 : 0.52, depthWrite: false });
      const mesh = new THREE.Mesh(this.geoSphere, mat);
      const spread = isCap ? 14.5 : is105 ? 6.5 : is40 ? 4.2 : 1.3;
      mesh.position.set(
        x + (Math.random() - 0.5) * spread,
        isCap ? 10 + Math.random() * 8 : 1.2 + Math.random() * (is105 ? 6 : 2.4),
        z + (Math.random() - 0.5) * spread
      );
      const s0 = isCap ? 4.8 + Math.random() * 3.0 : is105 ? 3.4 + Math.random() * 2.0 : is40 ? 1.9 + Math.random() * 1.2 : 0.95;
      mesh.scale.setScalar(s0);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        kind: 'smoke',
        vx: (Math.random() - 0.5) * (isCap ? 10.5 : is105 ? 5.0 : 3.6) + 2.5,
        vy: isCap ? 13 + Math.random() * 6 : (is105 ? 15 : is40 ? 9.2 : 6.4) + Math.random() * 4.5,
        vz: (Math.random() - 0.5) * (isCap ? 10.5 : is105 ? 5.0 : 3.6) + 0.8,
        age: 0,
        maxAge: is105 ? 4.8 + Math.random() * 1.8 : is40 ? 2.4 + Math.random() * 0.8 : 0.85,
        startScale: s0,
        endScale: s0 * (is105 ? 4.0 : is40 ? 2.8 : 2.2),
        startHeat: is105 ? 0.82 : is40 ? 0.72 : 0.64,
        endHeat: 0.20,
        gravity: -0.32,
        bounce: false,
      });
    }

    // 4. Gerbe d'éclats incandescents & débris projetés à haute vélocité (rebond au sol)
    const sparkCount = is105 ? 24 : is40 ? 12 : 5;
    for (let i = 0; i < sparkCount; i++) {
      const mat = makeHotMaterial(1.0, { transparent: true, opacity: 1.0 });
      const mesh = new THREE.Mesh(this.geoSphere, mat);
      mesh.position.set(x, 1.3, z);
      const sz = is105 ? 0.85 : is40 ? 0.54 : 0.34;
      mesh.scale.setScalar(sz);
      this.group.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = (is105 ? 35 : is40 ? 21 : 12) * (0.35 + Math.random() * 0.95);
      this.particles.push({
        mesh,
        mat,
        kind: 'spark',
        vx: Math.cos(ang) * spd,
        vy: (is105 ? 32 : is40 ? 19 : 12) * (0.45 + Math.random() * 0.85),
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: is105 ? 1.8 : is40 ? 1.05 : 0.50,
        startScale: sz,
        endScale: 0.12,
        startHeat: 1.0,
        endHeat: 0.55,
        gravity: 38,
        bounce: true,
      });
    }

    // 5. Cratère thermique & Auto-Gain Control (AGC) FLIR
    if (is105) {
      this.world.addCrater(x, z, 14.0);
      this.flir.triggerFlash(1.0);
    } else if (is40) {
      this.world.addCrater(x, z, 6.0);
      this.flir.triggerFlash(0.38);
    } else {
      this.flir.triggerFlash(0.06);
    }

    while (this.particles.length > this.maxParticles) {
      const oldest = this.particles.shift();
      this.group.remove(oldest.mesh);
      this.disposeMaterial(oldest.mat);
    }
  }

  update(dt, aimGroundPoint) {
    // 1. Anneau 3D au sol
    const active = this.state[this.activeWeaponId];
    if (aimGroundPoint && active) {
      this.groundRing.position.set(aimGroundPoint.x, 0.22, aimGroundPoint.z);
      if (this.activeWeaponId === 'gbu39') {
        this.groundRing.visible = true;
        this.groundRing.scale.setScalar(active.stats.splashRadius);
        this.groundRingMat.opacity = 0.52;
      } else if (this.activeWeaponId === '105mm') {
        this.groundRing.visible = true;
        this.groundRing.scale.setScalar(active.stats.splashRadius);
        this.groundRingMat.opacity = 0.45;
      } else if (this.activeWeaponId === '40mm' || this.activeWeaponId === '30mm') {
        this.groundRing.visible = true;
        this.groundRing.scale.setScalar(active.stats.splashRadius);
        this.groundRingMat.opacity = this.activeWeaponId === '40mm' ? 0.34 : 0.28;
      } else {
        this.groundRing.visible = false;
      }
    }

    // 2. Cooldowns, leurres IR, missile guidé laser, surchauffe et rechargement
    this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);

    // Missiles guidés laser AGM-114 (suivent en direct le pointeur laser du joueur !)
    for (let i = this.laserMissiles.length - 1; i >= 0; i--) {
      const m = this.laserMissiles[i];
      m.elapsed += dt;
      if (aimGroundPoint) {
        m.target.lerp(aimGroundPoint, 1 - Math.exp(-9 * dt));
      }
      const toTarget = new THREE.Vector3().subVectors(m.target, m.pos);
      const dist = toTarget.length();
      const step = m.speed * dt;
      m.mesh.lookAt(m.target);

      m.trailTimer -= dt;
      if (m.trailTimer <= 0) {
        m.trailTimer = 0.032;
        this.spawnSmokePuff(m.pos.x, m.pos.y, m.pos.z, 1.15, 3.6, 0.94, 0.95, 0, 0.6, 0);
      }

      if (dist <= step + 2.5 || m.elapsed >= m.maxTime) {
        const imp = m.target.clone();
        this.group.remove(m.mesh);
        this.disposeMaterial(m.mat);
        this.laserMissiles.splice(i, 1);

        // Détonation antichar haute précision (650 dégâts, pénétration 100%)
        this.spawnExplosion(imp.x, imp.z, '105mm', 21);
        this.audio.playImpact('laser', this.computeSpatialAudio(imp.x, imp.z));
        this.camera.addShake(1.75);

        const bRes = this.world.damageBuildings(imp.x, imp.z, 20, 420);
        const collapsed = typeof bRes === 'number' ? bRes : bRes.collapsed;
        const detonatedDepots = typeof bRes === 'object' && bRes.detonatedDepots ? bRes.detonatedDepots : [];
        for (const dep of detonatedDepots) {
          this.scheduleSecondaryExplosion(dep.x, dep.z, 0.14, 30, 320, m.onImpactCallback);
        }

        const result = this.entities.applyBlastDamage(imp.x, imp.z, 20, 650, 1.0, null, { weaponId: 'laser' });
        for (const k of result.killed) {
          if (k.type === 'tank' || k.type === 'apc' || k.type === 'bunker' || k.spec.isBoss) {
            this.scheduleSecondaryExplosion(k.x, k.z, 0.35, k.spec.isBoss ? 26 : 16, 150, m.onImpactCallback);
          }
        }
        if (result.hits > 0 || collapsed > 0) this.shotsHit++;
        if (m.onImpactCallback) {
          m.onImpactCallback({
            weaponId: 'laser',
            impact: imp,
            hits: result.hits,
            killed: result.killed,
            friendlyHit: result.friendlyHit,
            friendlyDamage: result.friendlyDamage,
            friendlyDestroyed: result.friendlyDestroyed,
            ricochet: false,
            collapsed,
            fuelExploded: detonatedDepots.length > 0,
          });
        }
      } else {
        m.pos.addScaledVector(toTarget.normalize(), step);
        m.mesh.position.copy(m.pos);
      }
    }

    for (let i = this.flares.length - 1; i >= 0; i--) {
      const fl = this.flares[i];
      fl.age += dt;
      fl.vel.y -= 14 * dt;
      fl.vel.multiplyScalar(1 - dt * 0.45);
      fl.mesh.position.addScaledVector(fl.vel, dt);
      fl.smokeTimer -= dt;
      if (fl.smokeTimer <= 0 && fl.age < 1.8) {
        fl.smokeTimer = 0.065;
        this.spawnSmokePuff(fl.mesh.position.x, fl.mesh.position.y, fl.mesh.position.z, 1.2, 4.2, 0.92, 1.25, 0, -1.2, 0);
      }
      const fade = Math.max(0, 1 - fl.age / fl.maxAge);
      fl.mat.opacity = fade;
      fl.mesh.scale.setScalar(Math.max(0.15, 1.35 * fade));
      if (fl.age >= fl.maxAge) {
        this.group.remove(fl.mesh);
        this.disposeMaterial(fl.mat);
        this.flares.splice(i, 1);
      }
    }

    for (const id of WEAPON_ORDER) {
      const st = this.state[id];
      st.fireCooldown = Math.max(0, st.fireCooldown - dt);

      if (st.stats.usesHeat) {
        const rate = st.overheated ? st.stats.overheatCoolRate : st.stats.coolRate;
        st.heat = Math.max(0, st.heat - rate * dt);
        if (st.overheated && st.heat <= 18) {
          st.overheated = false;
        }
      } else if (st.reloading) {
        st.reloadTimer -= dt;
        if (st.reloadTimer <= 0) {
          st.reloading = false;
          st.reloadTimer = 0;
          st.ammo = st.maxAmmo;
          this.audio.playReloadComplete(id);
          this.onWeaponReloaded?.(id);
        }
      }
    }

    // 3. Projectiles balistiques en vol (trajectoire parabolique + sillage thermique)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.flightTime);

      p.mesh.position.lerpVectors(p.start, p.impact, t);
      p.mesh.position.y += Math.sin(t * Math.PI) * p.arcHeight;

      // Orienter la traçante dans la tangente de vol
      const tNext = Math.min(1, t + 0.04);
      const nextPos = new THREE.Vector3().lerpVectors(p.start, p.impact, tNext);
      nextPos.y += Math.sin(tNext * Math.PI) * p.arcHeight;
      p.mesh.lookAt(nextPos);

      // Sillage de fumée chaude pour les obus de 40mm et 105mm
      if (p.weaponId !== '25mm') {
        p.trailTimer -= dt;
        if (p.trailTimer <= 0) {
          // Cadence de fumée ralentie : avec un temps de vol réel de 3 à 11 s, l'ancien pas
          // (45 ms) saturait le plafond de 310 particules avant même la moitié de la trajectoire.
          p.trailTimer = p.weaponId === '105mm' ? 0.075 : 0.095;
          this.spawnSmokePuff(
            p.mesh.position.x,
            p.mesh.position.y,
            p.mesh.position.z,
            p.weaponId === '105mm' ? 1.1 : 0.65,
            p.weaponId === '105mm' ? 3.2 : 1.9,
            0.78,
            0.55,
            0,
            0.5,
            0
          );
        }
      }

      if (p.markerMesh) {
        const s = Math.max(0.15, (1 - t) * p.stats.splashRadius * 0.9);
        p.markerMesh.scale.setScalar(s);
        p.markerMesh.material.opacity = 0.25 + t * 0.65;
      }

      if (t >= 1) {
        this.group.remove(p.mesh);
        this.disposeMaterial(p.mesh.material);
        if (p.markerMesh) {
          this.group.remove(p.markerMesh);
          this.disposeMaterial(p.markerMesh.material);
        }
        this.projectiles.splice(i, 1);

        // Détonation au sol (avec panoramique stéréo 3D et filtrage atmosphérique lié au zoom)
        this.spawnExplosion(p.impact.x, p.impact.z, p.weaponId, p.stats.splashRadius);
        this.audio.playImpact(p.weaponId, this.computeSpatialAudio(p.impact.x, p.impact.z));
        this.camera.addShake(p.stats.shakeImpact);

        const bRes = this.world.damageBuildings(
          p.impact.x,
          p.impact.z,
          p.stats.splashRadius,
          p.stats.damage * (p.weaponId === 'gbu39' ? 1.45 : p.weaponId === '105mm' ? 1.15 : 0.5)
        );
        const collapsed = typeof bRes === 'number' ? bRes : bRes.collapsed;
        const detonatedDepots = typeof bRes === 'object' && bRes.detonatedDepots ? bRes.detonatedDepots : [];

        // Dépôts de carburant touchés -> explosion thermobarique secondaire !
        for (const dep of detonatedDepots) {
          this.scheduleSecondaryExplosion(dep.x, dep.z, 0.14, 30, 320, p.onImpactCallback);
        }

        // GBU-39 SDB : pluie de 4 sous-munitions cluster autour du point d'impact !
        if (p.weaponId === 'gbu39') {
          for (let c = 0; c < 4; c++) {
            const ang = (c / 4) * Math.PI * 2 + Math.random() * 0.55;
            const dist = 12 + Math.random() * 14;
            this.scheduleSecondaryExplosion(
              p.impact.x + Math.cos(ang) * dist,
              p.impact.z + Math.sin(ang) * dist,
              0.14 + c * 0.09,
              15,
              185,
              p.onImpactCallback
            );
          }
        }

        const result = this.entities.applyBlastDamage(
          p.impact.x,
          p.impact.z,
          p.stats.splashRadius,
          p.stats.damage,
          p.stats.armorPen,
          null,
          { weaponId: p.weaponId }
        );

        // Cook-off munitions pour chars, blindés VCI, boss et bunkers détruits
        for (const k of result.killed) {
          if (k.type === 'tank' || k.type === 'apc' || k.type === 'bunker' || k.spec.isBoss) {
            this.scheduleSecondaryExplosion(
              k.x,
              k.z,
              0.35 + Math.random() * 0.45,
              k.spec.isBoss ? 26 : k.type === 'tank' ? 16 : 12,
              k.spec.isBoss ? 200 : 110,
              p.onImpactCallback
            );
          }
        }

        if (result.ricochet && p.weaponId === '25mm') {
          this.audio.playRicochet?.();
        }

        if (result.hits > 0 || collapsed > 0) {
          this.shotsHit++;
        }
        if (p.onImpactCallback) {
          p.onImpactCallback({
            weaponId: p.weaponId,
            impact: p.impact,
            hits: result.hits,
            killed: result.killed,
            friendlyHit: result.friendlyHit,
            friendlyDamage: result.friendlyDamage,
            friendlyDestroyed: result.friendlyDestroyed,
            ricochet: result.ricochet,
            collapsed,
            fuelExploded: detonatedDepots.length > 0,
          });
        }
      }
    }

    // 4. Explosions secondaires programmées (cook-off blindés / dépôts de carburant)
    for (let i = this.pendingSecondaries.length - 1; i >= 0; i--) {
      const sec = this.pendingSecondaries[i];
      sec.delay -= dt;
      if (sec.delay <= 0) {
        this.pendingSecondaries.splice(i, 1);
        const isFuel = sec.radius >= 24;
        this.spawnExplosion(sec.x, sec.z, isFuel ? 'fuel' : 'cookoff', sec.radius);
        this.audio.playSecondaryExplosion?.(isFuel, this.computeSpatialAudio(sec.x, sec.z));
        this.camera.addShake(isFuel ? 1.85 : 0.85);

        const res = this.entities.applyBlastDamage(sec.x, sec.z, sec.radius, sec.damage, 0.9, null, {
          weaponId: isFuel ? 'fuel' : 'cookoff',
        });
        if (sec.onImpactCallback && (res.killed.length > 0 || res.friendlyHit || isFuel)) {
          sec.onImpactCallback({
            weaponId: 'secondary',
            impact: new THREE.Vector3(sec.x, 0, sec.z),
            hits: res.hits,
            killed: res.killed,
            friendlyHit: res.friendlyHit,
            friendlyDamage: res.friendlyDamage,
            friendlyDestroyed: res.friendlyDestroyed,
            collapsed: 0,
            isSecondary: true,
          });
        }
      }
    }

    // 5. Ondes de choc
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const t = Math.min(1, sw.age / sw.maxAge);
      const easeOut = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(1 + easeOut * sw.maxRadius);
      sw.mat.opacity = Math.max(0, (1 - t) * 0.94);
      if (t >= 1) {
        this.group.remove(sw.mesh);
        this.disposeMaterial(sw.mat);
        this.shockwaves.splice(i, 1);
      }
    }

    // 6. Particules (feu, panaches fumée, éclats avec rebond au sol)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      const t = Math.min(1, pt.age / pt.maxAge);

      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;

      if (pt.mesh.position.y < 0.25) {
        pt.mesh.position.y = 0.25;
        if (pt.bounce && pt.vy < -2) {
          pt.vy = -pt.vy * 0.38;
          pt.vx *= 0.65;
          pt.vz *= 0.65;
        }
      }

      const s = pt.startScale + (pt.endScale - pt.startScale) * t;
      pt.mesh.scale.setScalar(Math.max(0.05, s));

      const heat = pt.startHeat + (pt.endHeat - pt.startHeat) * t;
      if (pt.kind === 'fire' || pt.kind === 'spark') {
        // Rendu thermique réaliste : blanc-or aveuglant -> orange feu -> braise rouge (superbe en mode JOUR & chaud en FLIR)
        const r = Math.min(1, heat * 1.15);
        const g = Math.max(0.12, heat * heat * 0.96);
        const b = Math.max(0.02, Math.pow(Math.max(0, heat), 3.4) * 0.78);
        pt.mat.color.setRGB(r, g, b);
      } else if (pt.kind === 'flash') {
        pt.mat.color.setRGB(1.0, 0.97, 0.86);
      } else if (pt.kind === 'smoke') {
        // Fumée chaude gris-sable en mode jour, grise chaude refroidissante en FLIR
        const shade = Math.max(0.16, heat * 0.78);
        pt.mat.color.setRGB(shade * 1.04, shade * 0.98, shade * 0.90);
      } else {
        pt.mat.color.setRGB(heat, heat, heat);
      }
      pt.mat.opacity = Math.max(0, (1 - t) * (pt.kind === 'flash' ? 0.95 : 0.84));

      if (t >= 1) {
        this.group.remove(pt.mesh);
        this.disposeMaterial(pt.mat);
        this.particles.splice(i, 1);
      }
    }
  }

  getAccuracy() {
    if (this.shotsFired === 0) return 0;
    return Math.min(100, (this.shotsHit / this.shotsFired) * 100);
  }
}
