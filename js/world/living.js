// SPECTRE-130 — Détails instanciés, vie ambiante (trafic, zébus, villageois) et nuages.
// Extrait de js/world.js — méthodes rattachées à TacticalWorld.prototype par world.js.

import * as THREE from '../../assets/vendor/three.module.js';
import {
  makeThermalMaterial,
  makeHotMaterial,
  tagDayStyle,
  createRng,
  enableShadows,
  buildMergedBoxesGeometry,
  ridgeHeightNoise,
  duneHeightNoise,
} from './materials.js';
import { BIOME_PRESETS } from './presets.js';

export const livingMethods = {

  // ==================== VÉGÉTATION & MICRO-DÉTAILS INSTANCIÉS PAR BIOME ====================

  buildInstancedDetails(biomeId) {
    const bp = this.activeBiome || BIOME_PRESETS.kedougou;
    const seedMap = { faleme: 303, kedougou: 707, casamance: 505, ferlo: 909, dakar: 1111 };
    const rand = createRng(seedMap[biomeId] || 707);

    const treePositions = [];
    const palmPositions = [];
    const baobabPositions = [];
    const rockPositions = [];
    const bushPositions = [];

    const isClear = (x, z) => {
      if (Math.hypot(x, z) < 58) return false;
      if (typeof this.oceanWestX === 'number' && x < this.oceanWestX + 36) return false;
      if (biomeId !== 'faleme' && (Math.abs(x) < 22 || Math.abs(z) < 22)) return false;
      if (biomeId === 'dakar' && Math.abs(x + 194) < 20) return false;
      if (typeof this.activeRiverX === 'number') {
        // +19 : le chenal est creusé sur ~17 m de part et d'autre, les arbres
        // poussaient jusque dans la pente et se retrouvaient les pieds dans l'eau.
        const rHalf = this.getRiverHalfWidth(z, this.riverWaterHalfWidth) + 19;
        if (Math.abs(x - this.getRiverCenterX(z, this.activeRiverX)) < rHalf) return false;
      }
      if (typeof this.activeRailX === 'number' && Math.abs(x - this.activeRailX) < 28) return false;
      if (this.isNearAnyRoad?.(x, z, 6.5)) return false;
      if (this.isPointBlocked(x, z, 6.5)) return false;
      const rw = this.radarFeatures?.runway;
      if (rw && Math.abs(x - rw.x) < 108 && Math.abs(z - rw.z) < 192) return false;
      return true;
    };

    // Palmiers : berges de rivière OU alignement sur la Corniche Atlantique de Dakar !
    if (biomeId === 'dakar') {
      for (let z = -460; z <= 460; z += 18) {
        if (Math.abs(z) < 22 || Math.abs(z - 175) < 22 || Math.abs(z + 175) < 22) continue;
        palmPositions.push({ x: -210, y: 0, z, s: 1.0 + rand() * 0.45, r: rand() * Math.PI * 2 });
      }
    } else if (typeof this.activeRiverX === 'number' && bp.palmCount > 0) {
      for (let i = 0; i < bp.palmCount; i++) {
        const z = -520 + rand() * 980;
        const side = rand() < 0.5 ? -1 : 1;
        const rHalf = this.getRiverHalfWidth(z, this.riverWaterHalfWidth);
        const x = this.getRiverCenterX(z, this.activeRiverX) + side * (rHalf + 17.0 + rand() * 16);
        if (this.isPointBlocked(x, z, 3.0)) continue;
        if (this.bridgeZs.some((bz) => Math.abs(z - bz) < 22)) continue;
        const y = this.getTerrainHeight(x, z);
        if (y > 8) continue;
        palmPositions.push({ x, y, z, s: 0.9 + rand() * 0.65, r: rand() * Math.PI * 2 });
      }
    }

    // Bosquets / Forêt dense (Casamance x2, Ferlo clairsemé) + Baobabs sénégalais
    for (let c = 0; c < bp.treeClusters; c++) {
      const ang = rand() * Math.PI * 2;
      const dist = 68 + rand() * 440;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const count = biomeId === 'casamance' ? 6 + Math.floor(rand() * 7) : 4 + Math.floor(rand() * 5);
      for (let i = 0; i < count; i++) {
        const x = cx + (rand() - 0.5) * 44;
        const z = cz + (rand() - 0.5) * 44;
        if (!isClear(x, z)) continue;
        const y = this.getTerrainHeight(x, z);
        if (y > 42) continue;
        if (biomeId === 'casamance' && rand() < 0.24) {
          palmPositions.push({ x, y, z, s: 1.0 + rand() * 0.75, r: rand() * Math.PI * 2 });
        } else if (rand() < bp.baobabRatio && y < 14) {
          baobabPositions.push({ x, y, z, s: 1.05 + rand() * 0.7, r: rand() * Math.PI * 2 });
        } else {
          treePositions.push({ x, y, z, s: 0.78 + rand() * 1.15, r: rand() * Math.PI * 2 });
        }
      }
    }

    // Rochers stratifiés
    for (let i = 0; i < bp.rockCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 62 + rand() * 580;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (!isClear(x, z)) continue;
      const y = this.getTerrainHeight(x, z);
      const scaleBoost = y > 10 ? 1.85 : 1.0;
      rockPositions.push({
        x, y, z,
        sx: (1.6 + rand() * 4.8) * scaleBoost,
        sy: (0.8 + rand() * 3.0) * scaleBoost,
        sz: (1.6 + rand() * 4.8) * scaleBoost,
        r: rand() * Math.PI * 2,
      });
    }

    // Broussailles
    for (let i = 0; i < bp.bushCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 56 + rand() * 450;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (!isClear(x, z)) continue;
      const y = this.getTerrainHeight(x, z);
      if (y > 55) continue;
      bushPositions.push({ x, y, z, s: 0.8 + rand() * 1.5 });
    }

    const dummy = this._dummy;
    const tint = this._tmpColor;

    if (treePositions.length > 0) {
      const trunks = new THREE.InstancedMesh(this.geoCyl, this.makeDualMaterial(0.19, 0x5c432c), treePositions.length);
      const crowns = new THREE.InstancedMesh(this.geoDodec, this.makeDualMaterial(0.14, bp.foliageColor), treePositions.length);
      treePositions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y + 1.8 * p.s, p.z);
        dummy.rotation.set(0, p.r, 0);
        dummy.scale.set(1.0 * p.s, 3.6 * p.s, 1.0 * p.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x, p.y + 4.6 * p.s, p.z);
        // Houppier légèrement aplati / étiré et incliné : un dodécaèdre
        // uniforme sur toutes les instances donne une forêt de clones.
        const squash = 0.82 + rand() * 0.42;
        dummy.rotation.set((rand() - 0.5) * 0.16, p.r, (rand() - 0.5) * 0.16);
        dummy.scale.set(3.2 * p.s, 2.6 * p.s * squash, 3.2 * p.s * (0.86 + rand() * 0.3));
        dummy.updateMatrix();
        crowns.setMatrixAt(idx, dummy.matrix);

        // Variation de teinte par arbre : c'est ce qui casse l'aspect "blob".
        const v = 0.80 + rand() * 0.38;
        const warm = rand() < 0.22 ? 0.10 : 0;
        tint.setRGB(v + warm, v + warm * 0.5, v * 0.94);
        crowns.setColorAt(idx, tint);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      this.group.add(trunks, crowns);
    }

    if (palmPositions.length > 0) {
      const pTrunks = new THREE.InstancedMesh(this.geoCyl, this.makeDualMaterial(0.20, 0x75593d), palmPositions.length);
      const pCrowns = new THREE.InstancedMesh(this.geoCone, this.makeDualMaterial(0.15, bp.palmColor), palmPositions.length);
      palmPositions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y + 4.0 * p.s, p.z);
        dummy.rotation.set(0.06, p.r, 0);
        dummy.scale.set(0.7 * p.s, 8.2 * p.s, 0.7 * p.s);
        dummy.updateMatrix();
        pTrunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x, p.y + 8.3 * p.s, p.z);
        dummy.rotation.set(0, p.r, Math.PI);
        dummy.scale.set(4.2 * p.s, 2.2 * p.s, 4.2 * p.s);
        dummy.updateMatrix();
        pCrowns.setMatrixAt(idx, dummy.matrix);

        const pv = 0.82 + rand() * 0.36;
        tint.setRGB(pv, pv + 0.06, pv * 0.92);
        pCrowns.setColorAt(idx, tint);
      });
      pTrunks.instanceMatrix.needsUpdate = true;
      pCrowns.instanceMatrix.needsUpdate = true;
      if (pCrowns.instanceColor) pCrowns.instanceColor.needsUpdate = true;
      this.group.add(pTrunks, pCrowns);
    }

    if (baobabPositions.length > 0) {
      const bTrunks = new THREE.InstancedMesh(this.geoCyl, this.makeDualMaterial(0.22, 0x6f5742), baobabPositions.length);
      const bCrowns = new THREE.InstancedMesh(this.geoDodec, this.makeDualMaterial(0.16, 0x4b7434), baobabPositions.length);
      baobabPositions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y + 3.2 * p.s, p.z);
        dummy.rotation.set(0, p.r, 0);
        dummy.scale.set(2.8 * p.s, 6.4 * p.s, 2.8 * p.s);
        dummy.updateMatrix();
        bTrunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(p.x, p.y + 7.2 * p.s, p.z);
        dummy.scale.set(6.8 * p.s, 2.8 * p.s, 6.8 * p.s);
        dummy.updateMatrix();
        bCrowns.setMatrixAt(idx, dummy.matrix);

        const bv = 0.86 + rand() * 0.26;
        tint.setRGB(bv, bv, bv * 0.96);
        bCrowns.setColorAt(idx, tint);
      });
      bTrunks.instanceMatrix.needsUpdate = true;
      bCrowns.instanceMatrix.needsUpdate = true;
      if (bCrowns.instanceColor) bCrowns.instanceColor.needsUpdate = true;
      this.group.add(bTrunks, bCrowns);
    }

    if (rockPositions.length > 0) {
      const rocks = new THREE.InstancedMesh(this.geoDodec, this.makeDualMaterial(0.24, bp.rockColor), rockPositions.length);
      rockPositions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y + p.sy * 0.36, p.z);
        dummy.rotation.set(0, p.r, 0);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        rocks.setMatrixAt(idx, dummy.matrix);
      });
      rocks.instanceMatrix.needsUpdate = true;
      this.group.add(rocks);
    }

    if (bushPositions.length > 0) {
      const bushes = new THREE.InstancedMesh(this.geoDodec, this.makeDualMaterial(0.15, bp.bushColor), bushPositions.length);
      bushPositions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y + 0.7 * p.s, p.z);
        dummy.rotation.set(0, idx, 0);
        dummy.scale.set(1.55 * p.s, 0.85 * p.s, 1.55 * p.s);
        dummy.updateMatrix();
        bushes.setMatrixAt(idx, dummy.matrix);

        const bv2 = 0.84 + rand() * 0.34;
        tint.setRGB(bv2 + (rand() < 0.3 ? 0.08 : 0), bv2, bv2 * 0.9);
        bushes.setColorAt(idx, tint);
      });
      bushes.instanceMatrix.needsUpdate = true;
      if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
      this.group.add(bushes);
    }
  },


  // ==================== MONDE VIVANT INSTANCIÉ (6 DRAW CALLS TOTAL !) ====================

  buildLivingWorld(biomeId, { trafficLoops = [], herdSpots = [], civSpots = [] }) {
    const rand = createRng(4412 + biomeId.length * 131);

    // 1. Circulation civile sénégalaise : Taxis jaune-noir, « Car Rapide » bleu-jaune, berlines & pick-ups (2 InstancedMesh !)
    const vehStyles = [
      { bodyHex: 0xf4c828, cabHex: 0x1e2226, w: 2.3, h: 1.0, d: 4.9, cabH: 0.85, cabD: 2.5 }, // Taxi Dakar jaune-noir
      { bodyHex: 0x2674c4, cabHex: 0xf6cf36, w: 2.5, h: 1.5, d: 6.4, cabH: 0.75, cabD: 5.4 }, // Minibus Car Rapide !
      { bodyHex: 0xe6e8ea, cabHex: 0x3b4852, w: 2.3, h: 1.0, d: 4.8, cabH: 0.85, cabD: 2.4 }, // Berline blanche
      { bodyHex: 0xc24834, cabHex: 0x383c40, w: 2.4, h: 1.15, d: 5.4, cabH: 0.90, cabD: 2.3 }, // Pick-up civil
    ];
    for (let li = 0; li < trafficLoops.length; li++) {
      const pts = trafficLoops[li];
      if (!pts || pts.length < 2) continue;
      const vehiclesOnLoop = biomeId === 'dakar' && li === 0 ? 4 : 3;
      for (let v = 0; v < vehiclesOnLoop; v++) {
        const st = vehStyles[(li * 3 + v) % vehStyles.length];
        this.ambientTraffic.push({
          pts,
          seg: Math.floor((v / vehiclesOnLoop) * (pts.length - 1)),
          t: (v * 0.37) % 1,
          dir: v % 2 === 0 ? 1 : -1,
          laneOff: v % 2 === 0 ? 3.2 : -3.2,
          speed: 11.5 + rand() * 5.5,
          ...st,
        });
      }
    }
    if (this.ambientTraffic.length > 0) {
      const vBodyMat = this.makeDualMaterial(0.56, 0xffffff);
      const vCabMat = this.makeDualMaterial(0.68, 0xffffff);
      this.trafficBodyInst = new THREE.InstancedMesh(this.geoBox, vBodyMat, this.ambientTraffic.length);
      this.trafficCabInst = new THREE.InstancedMesh(this.geoBox, vCabMat, this.ambientTraffic.length);
      this.group.add(this.trafficBodyInst, this.trafficCabInst);
    }

    // 2. Troupeaux de zébus / bétail animés près des fermes & oasis (2 InstancedMesh !)
    const zebuCoats = [0xebe2d2, 0xb88c62, 0x8a5d3b, 0xd8ccb8];
    for (const [hx, hz] of herdSpots) {
      const count = biomeId === 'ferlo' ? 8 : 6;
      for (let i = 0; i < count; i++) {
        const ang = rand() * Math.PI * 2;
        const dist = 4 + rand() * 18;
        this.ambientHerds.push({
          homeX: hx,
          homeZ: hz,
          x: hx + Math.cos(ang) * dist,
          z: hz + Math.sin(ang) * dist,
          phase: rand() * Math.PI * 2,
          radius: 5 + rand() * 12,
          speed: 0.25 + rand() * 0.35,
          coatHex: zebuCoats[Math.floor(rand() * zebuCoats.length)],
        });
      }
    }
    if (this.ambientHerds.length > 0) {
      const hMat = this.makeDualMaterial(0.64, 0xffffff);
      this.herdBodyInst = new THREE.InstancedMesh(this.geoBox, hMat, this.ambientHerds.length);
      this.herdHeadInst = new THREE.InstancedMesh(this.geoBox, hMat, this.ambientHerds.length);
      this.group.add(this.herdBodyInst, this.herdHeadInst);
    }

    // 3. Villageois & piétons dans les marchés, places et Corniche (1 InstancedMesh !)
    const boubouColors = [0x2674b8, 0xe8b82e, 0xd44a32, 0xf2f0e8, 0x2e8c54];
    for (const [cx, cz] of civSpots) {
      for (let i = 0; i < 7; i++) {
        this.ambientCivilians.push({
          homeX: cx,
          homeZ: cz,
          phase: rand() * Math.PI * 2,
          rx: 5 + rand() * 14,
          rz: 5 + rand() * 14,
          speed: 0.38 + rand() * 0.42,
          colorHex: boubouColors[Math.floor(rand() * boubouColors.length)],
        });
      }
    }
    if (this.ambientCivilians.length > 0) {
      this.civilianInst = new THREE.InstancedMesh(
        this.geoCyl,
        this.makeDualMaterial(0.76, 0xffffff),
        this.ambientCivilians.length
      );
      this.group.add(this.civilianInst);
    }

    // 4. Nuée d'oiseaux / rapaces planant en haute altitude (1 InstancedMesh !)
    const birdCount = 12;
    for (let i = 0; i < birdCount; i++) {
      this.ambientBirds.push({
        cx: (rand() - 0.5) * 280,
        cz: (rand() - 0.5) * 280,
        alt: 36 + rand() * 34,
        radius: 55 + rand() * 95,
        angle: rand() * Math.PI * 2,
        speed: (0.16 + rand() * 0.14) * (i % 2 === 0 ? 1 : -1),
      });
    }
    this.birdInst = new THREE.InstancedMesh(
      this.geoBox,
      this.makeDualMaterial(0.62, biomeId === 'dakar' ? 0xf2f4f6 : 0x3c342e),
      birdCount
    );
    this.group.add(this.birdInst);

    this.updateLivingWorld(0.016);
  },


  updateLivingWorld(dt) {
    const dummy = this._dummy;

    // 1. Véhicules civils sur les routes
    if (this.trafficBodyInst && this.trafficCabInst) {
      for (let i = 0; i < this.ambientTraffic.length; i++) {
        const v = this.ambientTraffic[i];
        const a = v.pts[v.seg];
        const b = v.pts[v.seg + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.max(1, Math.hypot(dx, dz));
        v.t += (v.dir * v.speed * dt) / segLen;
        if (v.t > 1) {
          if (v.seg < v.pts.length - 2) { v.seg++; v.t = 0; }
          else { v.t = 1; v.dir = -1; }
        } else if (v.t < 0) {
          if (v.seg > 0) { v.seg--; v.t = 1; }
          else { v.t = 0; v.dir = 1; }
        }
        const pa = v.pts[v.seg];
        const pb = v.pts[v.seg + 1];
        const sdx = pb.x - pa.x;
        const sdz = pb.z - pa.z;
        const slen = Math.max(1, Math.hypot(sdx, sdz));
        const nx = -sdz / slen;
        const nz = sdx / slen;
        const px = pa.x + sdx * v.t + nx * v.laneOff * v.dir;
        const pz = pa.z + sdz * v.t + nz * v.laneOff * v.dir;
        const yaw = Math.atan2(sdx * v.dir, sdz * v.dir);

        dummy.position.set(px, v.h * 0.5 + 0.12, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(v.w, v.h, v.d);
        dummy.updateMatrix();
        this.trafficBodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px, v.h + v.cabH * 0.5 + 0.12, pz);
        dummy.scale.set(v.w * 0.90, v.cabH, v.cabD);
        dummy.updateMatrix();
        this.trafficCabInst.setMatrixAt(i, dummy.matrix);
      }
      this.trafficBodyInst.instanceMatrix.needsUpdate = true;
      this.trafficCabInst.instanceMatrix.needsUpdate = true;
    }

    // 2. Zébus en pâturage
    if (this.herdBodyInst && this.herdHeadInst) {
      for (let i = 0; i < this.ambientHerds.length; i++) {
        const h = this.ambientHerds[i];
        const ang = this.elapsed * h.speed + h.phase;
        const nx = h.homeX + Math.cos(ang) * h.radius;
        const nz = h.homeZ + Math.sin(ang * 0.75) * h.radius;
        const yaw = Math.atan2(nx - h.x, nz - h.z);
        h.x = nx;
        h.z = nz;

        dummy.position.set(nx, 1.0, nz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1.05, 1.15, 2.2);
        dummy.updateMatrix();
        this.herdBodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(nx + Math.sin(yaw) * 1.2, 1.35, nz + Math.cos(yaw) * 1.2);
        dummy.scale.set(0.65, 0.72, 0.75);
        dummy.updateMatrix();
        this.herdHeadInst.setMatrixAt(i, dummy.matrix);
      }
      this.herdBodyInst.instanceMatrix.needsUpdate = true;
      this.herdHeadInst.instanceMatrix.needsUpdate = true;
    }

    // 3. Villageois piétons
    if (this.civilianInst) {
      for (let i = 0; i < this.ambientCivilians.length; i++) {
        const c = this.ambientCivilians[i];
        const t = this.elapsed * c.speed + c.phase;
        const px = c.homeX + Math.cos(t) * c.rx;
        const pz = c.homeZ + Math.sin(t * 1.3) * c.rz;
        dummy.position.set(px, 0.95, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.75, 1.85, 0.75);
        dummy.updateMatrix();
        this.civilianInst.setMatrixAt(i, dummy.matrix);
      }
      this.civilianInst.instanceMatrix.needsUpdate = true;
    }

    // 4. Oiseaux planant
    if (this.birdInst) {
      for (let i = 0; i < this.ambientBirds.length; i++) {
        const b = this.ambientBirds[i];
        b.angle += b.speed * dt;
        const bx = b.cx + Math.cos(b.angle) * b.radius;
        const bz = b.cz + Math.sin(b.angle) * b.radius;
        const yaw = Math.atan2(-Math.sin(b.angle) * b.speed, Math.cos(b.angle) * b.speed);
        const flap = 0.14 + Math.abs(Math.sin(this.elapsed * 5.2 + i)) * 0.12;
        dummy.position.set(bx, b.alt + Math.sin(this.elapsed * 1.4 + i) * 1.8, bz);
        dummy.rotation.set(0, yaw, 0.22 * Math.sign(b.speed));
        dummy.scale.set(3.4, flap, 0.9);
        dummy.updateMatrix();
        this.birdInst.setMatrixAt(i, dummy.matrix);
      }
      this.birdInst.instanceMatrix.needsUpdate = true;
    }
  },


  buildSmokePool() {
    if (this.smokeSources.length === 0) return;
    const perSource = 4;
    for (const src of this.smokeSources) {
      for (let i = 0; i < perSource; i++) {
        const pMat = new THREE.MeshBasicMaterial({
          map: this.smokePuffTexture,
          color: new THREE.Color(src.heat, src.heat, src.heat),
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        pMat.userData.flirColor = new THREE.Color(src.heat, src.heat, src.heat);
        tagDayStyle(pMat, 0xd8d6d0);
        this.dualMaterials.push(pMat);
        const mesh = new THREE.Mesh(this.geoSmokePlane, pMat);
        mesh.rotation.x = -Math.PI / 2;
        this.group.add(mesh);
        this.smokeParticles.push({
          src, mesh, mat: pMat,
          phase: i / perSource,
          driftAngle: (Math.random() - 0.5) * 0.35,
        });
      }
    }
  },


  /**
   * 14 grappes de cumulus 3D réunies en 1 SEUL InstancedMesh (56 draws -> 1 draw !)
   */
  buildAltitudeClouds() {
    const rand = createRng(8842);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.28, 0.28, 0.28),
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    mat.userData.flirColor = new THREE.Color(0.28, 0.28, 0.28);
    tagDayStyle(mat, 0xf8f6f0);
    this.dualMaterials.push(mat);

    const clusterCount = 14;
    const puffsPer = 4;
    const total = clusterCount * puffsPer;
    this.cloudInst = new THREE.InstancedMesh(this.geoSphere, mat, total);
    this.cloudItems = [];
    const dummy = this._dummy;
    let idx = 0;

    for (let i = 0; i < clusterCount; i++) {
      const ang = (i / clusterCount) * Math.PI * 2 + rand() * 0.3;
      const dist = 360 + rand() * 340;
      const cx = Math.cos(ang) * dist;
      // 152 m passait sous les anciens sommets, mais le nouveau massif monte à ~255 m :
      // les nuages traversaient la roche. La couche est remontée au-dessus des crêtes
      // (et reste très en dessous de l'appareil, qui orbite à ~3 500 m).
      const cy = 330 + rand() * 55;
      const cz = Math.sin(ang) * dist;
      const speed = 3.5 + rand() * 4.0;
      for (let p = 0; p < puffsPer; p++) {
        const s = 26 + rand() * 32;
        const item = {
          x: cx + (rand() - 0.5) * 44,
          y: cy + (rand() - 0.5) * 6,
          z: cz + (rand() - 0.5) * 34,
          sx: s * 1.6,
          sy: s * 0.48,
          sz: s * 1.25,
          speed,
        };
        this.cloudItems.push(item);
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(item.sx, item.sy, item.sz);
        dummy.updateMatrix();
        this.cloudInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    this.cloudInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.cloudInst);
  }
};
