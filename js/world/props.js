// SPECTRE-130 — Grands complexes stratégiques et props du décor (port, base, raffinerie, ville…).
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

/**
 * Ré-échelle les UV d'une BoxGeometry pour que le motif de façade garde une
 * taille constante en unités monde, quelle que soit la taille du bâtiment.
 * Sans ça un immeuble de 24 m et une baraque de 6 m affichent le même nombre
 * d'étages : c'est la principale raison pour laquelle les villes paraissaient
 * "en carton".
 */
function scaleBoxUvToWorld(geo, w, h, d, tileW = 15, tileH = 12) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  // Ordre des faces BoxGeometry : px, nx, py, ny, pz, nz (4 sommets chacune).
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const su = Math.max(0.34, faces[f][0] / tileW);
    const sv = Math.max(0.34, faces[f][1] / tileH);
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
}

export const propsMethods = {

  /**
   * Port Maritime Autonome de Dakar : Môle à conteneurs, Navire Cargo amarré et 3 Portiques Géants !
   */
  addMaritimePort(coastX = -242, cz = 115) {
    this.radarFeatures.labels.push({ x: coastX - 30, z: cz, text: 'PORT' });
    const g = new THREE.Group();
    g.position.set(coastX, 0, cz);

    // Grand môle en béton avançant dans l'Atlantique
    const pier = new THREE.Mesh(new THREE.BoxGeometry(118, 2.2, 92), this.matConcrete);
    pier.position.set(-46, 1.1, 0);
    pier.receiveShadow = true;
    g.add(pier);

    // 3 grues portiques portuaires (bleu & orange) fusionnées en 1 seul mesh !
    const craneBoxes = [];
    for (const gz of [-30, 0, 30]) {
      craneBoxes.push(
        [-72, 14, gz - 5, 2.2, 28, 2.2],
        [-72, 14, gz + 5, 2.2, 28, 2.2],
        [-58, 14, gz - 5, 2.2, 28, 2.2],
        [-58, 14, gz + 5, 2.2, 28, 2.2],
        [-74, 27, gz, 52, 2.4, 11]
      );
    }
    const cranes = new THREE.Mesh(buildMergedBoxesGeometry(craneBoxes), this.makeDualMaterial(0.52, 0xd46a24));
    cranes.castShadow = true;
    g.add(cranes);

    // Piles de conteneurs sur le terminal portuaire (1 InstancedMesh coloré)
    const cCount = 24;
    const cMat = this.makeDualMaterial(0.46, 0x3b6e8c);
    const cInst = new THREE.InstancedMesh(this.geoBox, cMat, cCount);
    const dummy = this._dummy;
    for (let i = 0; i < cCount; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4) % 3;
      const lvl = Math.floor(i / 12);
      dummy.position.set(-18 - col * 9.5, 3.6 + lvl * 3.1, -24 + row * 22);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(7.6, 2.9, 14.5);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
    }
    cInst.instanceMatrix.needsUpdate = true;
    g.add(cInst);

    // Grand Navire Porte-Conteneurs amarré au quai !
    const ship = new THREE.Group();
    ship.position.set(-124, 0, 0);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(26, 7.5, 118), this.makeDualMaterial(0.46, 0x263846));
    hull.position.y = 3.6;
    hull.castShadow = true;
    const keel = new THREE.Mesh(new THREE.BoxGeometry(27, 2.4, 116), this.makeDualMaterial(0.38, 0x9c2e26));
    keel.position.y = 1.0;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(22, 16, 16), this.makeDualMaterial(0.58, 0xf2f2ee));
    bridge.position.set(0, 14.5, 42);
    bridge.castShadow = true;
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.2, 9, 10), this.makeDualMaterial(0.78, 0xd85a24));
    funnel.position.set(0, 24.5, 44);
    // Cargaison de conteneurs sur le pont du cargo (fusionnés)
    const deckBoxes = [
      [-5.5, 10.5, -24, 9, 6.2, 22], [5.5, 10.5, -24, 9, 6.2, 22],
      [-5.5, 10.5, 4, 9, 6.2, 24], [5.5, 10.5, 4, 9, 6.2, 24],
      [0, 15.2, -10, 18, 3.5, 38],
    ];
    const cargoBlocks = new THREE.Mesh(buildMergedBoxesGeometry(deckBoxes), this.makeDualMaterial(0.48, 0x356488));
    cargoBlocks.castShadow = true;
    ship.add(hull, keel, bridge, funnel, cargoBlocks);
    g.add(ship);

    this.smokeSources.push({ x: coastX - 124, y: 29.5, z: cz + 44, scale: 6.2, heat: 0.62, rate: 0.52 });
    this.group.add(g);
  },


  /**
   * Ferme Solaire Photovoltaïque optimisée GPU (3 draw calls au lieu de 31 !)
   */
  addSolarFarm(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(48, 32), this.makeDualMaterial(0.28, 0xb8a384));
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.03;
    pad.receiveShadow = true;
    g.add(pad);

    const panelMat = this.makeDualMaterial(0.22, 0x1e3f6e, {}, 0x050e1c);
    const legMat = this.makeDualMaterial(0.36, 0x858d94);
    const panels = new THREE.InstancedMesh(this.geoBox, panelMat, 15);
    const posts = new THREE.InstancedMesh(this.geoCyl, legMat, 15);
    const dummy = this._dummy;
    let idx = 0;
    for (let r = -1; r <= 1; r++) {
      for (let c = -2; c <= 2; c++) {
        const px = c * 8.6;
        const pz = r * 9.2;
        dummy.position.set(px, 2.1, pz);
        dummy.rotation.set(0.36, 0, 0);
        dummy.scale.set(7.4, 0.25, 4.6);
        dummy.updateMatrix();
        panels.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(px, 1.0, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.35, 2.0, 0.35);
        dummy.updateMatrix();
        posts.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    panels.instanceMatrix.needsUpdate = true;
    posts.instanceMatrix.needsUpdate = true;
    g.add(panels, posts);
    this.group.add(g);
    this.addBoxObstacle(cx, cz, 48, 32);
  },


  addSenegalFlagpole(x, z, height = 16) {
    const g = new THREE.Group();
    g.position.set(x, this.getTerrainHeight(x, z), z);

    const pole = new THREE.Mesh(this.geoCyl, this.makeDualMaterial(0.46, 0xd8dce0));
    pole.scale.set(0.28, height, 0.28);
    pole.position.y = height / 2;
    g.add(pole);

    const flagPivot = new THREE.Group();
    flagPivot.position.set(0.2, height - 1.5, 0);

    const mGreen = this.makeDualMaterial(0.48, 0x00853f);
    const mYellow = this.makeDualMaterial(0.68, 0xfdef42);
    const mRed = this.makeDualMaterial(0.56, 0xe31b23);

    const s1 = new THREE.Mesh(this.geoBox, mGreen); s1.scale.set(1.6, 2.8, 0.12); s1.position.x = 0.8;
    const s2 = new THREE.Mesh(this.geoBox, mYellow); s2.scale.set(1.6, 2.8, 0.12); s2.position.x = 2.4;
    const s3 = new THREE.Mesh(this.geoBox, mRed); s3.scale.set(1.6, 2.8, 0.12); s3.position.x = 4.0;
    const star = new THREE.Mesh(this.geoBox, mGreen); star.scale.set(0.55, 0.55, 0.18); star.position.x = 2.4; star.rotation.z = Math.PI / 4;
    flagPivot.add(s1, s2, s3, star);
    g.add(flagPivot);
    this.group.add(g);
    this.flags.push({ pivot: flagPivot, phase: Math.random() * Math.PI * 2 });
  },


  // ==================== GRANDS COMPLEXES STRATÉGIQUES (OPTIMISÉS GPU) ====================

  addAirbaseComplex(cx, cz) {
    this.radarFeatures.runway = { x: cx, z: cz, w: 30, len: 340 };
    this.radarFeatures.labels.push({ x: cx, z: cz - 140, text: 'AÉRO' });
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const runway = new THREE.Mesh(new THREE.PlaneGeometry(28, 340), this.matRunway);
    runway.rotation.x = -Math.PI / 2;
    runway.position.y = 0.045;
    runway.receiveShadow = true;

    const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(14, 295), this.matConcrete);
    taxiway.rotation.x = -Math.PI / 2;
    taxiway.position.set(34, 0.036, 0);
    taxiway.receiveShadow = true;

    const apron = new THREE.Mesh(new THREE.PlaneGeometry(72, 224), this.matConcrete);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(64, 0.03, 0);
    apron.receiveShadow = true;
    g.add(runway, taxiway, apron);

    for (const tz of [-130, 0, 130]) {
      const link = new THREE.Mesh(new THREE.PlaneGeometry(34, 13), this.matConcrete);
      link.rotation.x = -Math.PI / 2;
      link.position.set(17, 0.039, tz);
      g.add(link);
    }

    // Feux de piste + PAPI regroupés en 1 seul InstancedMesh
    const edgeCoords = [];
    for (let z = -158; z <= 158; z += 26) {
      edgeCoords.push([-15.2, 0.55, z, 0.85], [15.2, 0.55, z, 0.85]);
    }
    for (let p = 0; p < 4; p++) {
      edgeCoords.push([-20 - p * 2.6, 0.7, 132, 0.95]);
    }
    const edgeInst = new THREE.InstancedMesh(this.geoSphere, makeHotMaterial(0.88), edgeCoords.length);
    const dummy = this._dummy;
    edgeCoords.forEach(([ex, ey, ez, sc], idx) => {
      dummy.position.set(ex, ey, ez);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      edgeInst.setMatrixAt(idx, dummy.matrix);
    });
    edgeInst.instanceMatrix.needsUpdate = true;
    g.add(edgeInst);

    for (let i = 0; i < 6; i++) {
      const lt = new THREE.Mesh(this.geoSphere, makeHotMaterial(1.0));
      lt.scale.setScalar(1.35);
      lt.position.set(0, 0.85, 178 + i * 16);
      g.add(lt);
      this.approachLights.push({ mesh: lt, index: 5 - i });
    }

    for (const hz of [-74, -6, 62]) {
      const hg = new THREE.Group();
      hg.position.set(78, 0, hz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(28, 7.2, 36), this.matMetalDark);
      base.position.y = 3.6;
      const arch = new THREE.Mesh(
        new THREE.CylinderGeometry(14, 14, 36, 12, 1, false, 0, Math.PI),
        this.matMetalCorrugated
      );
      arch.rotation.z = Math.PI / 2;
      arch.rotation.y = Math.PI / 2;
      arch.position.y = 7.2;
      hg.add(base, arch);
      enableShadows(hg, true, true);
      g.add(hg);
      this.addBoxObstacle(cx + 80, cz + hz, 34, 38);
    }

    const atc = new THREE.Group();
    atc.position.set(68, 0, -124);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(8.5, 24, 8.5), this.matConcrete);
    shaft.position.y = 12;
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.4, 5.2, 8), this.makeDualMaterial(0.62, 0x2d485c));
    cab.position.y = 27.2;
    const dish = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.1, 1.0), makeHotMaterial(0.90));
    dish.position.y = 31.8;
    atc.add(shaft, cab, dish);
    enableShadows(atc, true, true);
    g.add(atc);
    this.radarDishes.push(dish);
    this.addBoxObstacle(cx + 68, cz - 124, 14, 14);

    // 2 avions de transport stationnés sur le tarmac (géométrie fusionnée = 2 draws au lieu de 18 !)
    const fMat = this.makeDualMaterial(0.50, 0x8a928a);
    for (const pz of [-38, 32]) {
      const boxes = [
        [0, 2.5, 0, 3.6, 3.4, 26],
        [0, 3.7, -1.5, 32, 0.55, 4.6],
        [0, 6.1, 10.8, 0.55, 6.2, 4.2],
        [0, 4.0, 11.2, 12.5, 0.42, 2.6],
      ];
      const plane = new THREE.Mesh(buildMergedBoxesGeometry(boxes), fMat);
      plane.position.set(45, 0, pz);
      plane.rotation.y = -Math.PI / 2;
      plane.castShadow = true;
      plane.receiveShadow = true;
      g.add(plane);
      this.addBoxObstacle(cx + 45, cz + pz, 26, 28);
    }

    this.addWindSock(cx - 24, cz - 80);
    this.addSenegalFlagpole(cx + 55, cz - 122, 17);

    this.group.add(g);
    this.addFuelDepot(cx + 52, cz - 108);
    this.addFuelDepot(cx + 52, cz + 118);
  },


  addWindSock(x, z) {
    const g = new THREE.Group();
    g.position.set(x, this.getTerrainHeight(x, z), z);
    const pole = new THREE.Mesh(this.geoCyl, this.makeDualMaterial(0.46, 0xd8dce0));
    pole.scale.set(0.32, 8.5, 0.32);
    pole.position.y = 4.25;
    const sock = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 4.2, 8, 1, true),
      this.makeDualMaterial(0.76, 0xe85a2a, { side: THREE.DoubleSide })
    );
    sock.rotation.z = -Math.PI / 2;
    sock.position.set(2.2, 8.1, 0);
    g.add(pole, sock);
    this.group.add(g);
    this.windSocks.push({ sock, phase: Math.random() * Math.PI * 2 });
  },


  addWindFarm(points) {
    const towerMat = this.makeDualMaterial(0.48, 0xeaece8);
    const bladeMat = this.makeDualMaterial(0.56, 0xdfe4e8);
    const mastGeo = new THREE.CylinderGeometry(1.15, 2.3, 46, 8);
    const bladeGeo = buildMergedBoxesGeometry([
      [0, 10.2, 0, 1.15, 20.5, 0.35],
      [8.8, -5.1, 0, 18.0, 1.15, 0.35],
      [-8.8, -5.1, 0, 18.0, 1.15, 0.35],
    ]);

    for (const [wx, wz] of points) {
      const wy = this.getTerrainHeight(wx, wz);
      const g = new THREE.Group();
      g.position.set(wx, wy, wz);
      g.rotation.y = 0.65;

      const mast = new THREE.Mesh(mastGeo, towerMat);
      mast.position.y = 23;
      const rotor = new THREE.Mesh(bladeGeo, bladeMat);
      rotor.position.set(0, 46.5, 2.2);
      g.add(mast, rotor);
      this.group.add(g);
      this.windTurbines.push({ rotor, speed: 1.05 + Math.random() * 0.45 });
    }
  },


  addRadomeListeningStation(cx, cz) {
    this.radarFeatures.labels.push({ x: cx, z: cz, text: 'RADAR' });
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const pad = new THREE.Mesh(new THREE.PlaneGeometry(62, 56), this.matConcrete);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.032;
    pad.receiveShadow = true;
    g.add(pad);

    const domeMat = this.makeDualMaterial(0.56, 0xeef0eb);
    for (const [rx, rz, rad] of [[-14, -10, 8.4], [13, -12, 6.6], [0, 13, 9.4]]) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(rad, 14, 10), domeMat);
      dome.position.set(rx, rad * 0.78 + 2.5, rz);
      dome.castShadow = true;
      g.add(dome);
      this.addCircleObstacle(cx + rx, cz + rz, rad + 1.5);
    }

    const dish = new THREE.Mesh(new THREE.BoxGeometry(9.8, 2.5, 1.1), makeHotMaterial(0.90));
    dish.position.set(23, 16.5, 12);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.6, 15.5, 8), this.makeDualMaterial(0.38, 0x8e959c));
    mast.position.set(23, 7.75, 12);
    g.add(mast, dish);
    this.radarDishes.push(dish);
    this.group.add(g);
    this.addCommsTower(cx - 25, cz + 19, 36);
  },


  addHilltopRelayOutpost(cx, cz) {
    const cy = this.getTerrainHeight(cx, cz);
    const g = new THREE.Group();
    g.position.set(cx, cy, cz);
    const boxes = [
      [0, 1.2, 0, 28, 7.5, 24],
      [-3, 7.4, -2, 16, 5.5, 13],
    ];
    const base = new THREE.Mesh(buildMergedBoxesGeometry(boxes), this.matConcrete);
    const dish = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.0, 0.9), makeHotMaterial(0.90));
    dish.position.set(-3, 12.2, -2);
    g.add(base, dish);
    this.radarDishes.push(dish);
    this.group.add(g);
    this.addCommsTower(cx + 9, cz - 7, 30);
  },


  addOilRefinery(cx, cz) {
    this.radarFeatures.labels.push({ x: cx, z: cz, text: 'RAFF.' });
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const concretePad = new THREE.Mesh(new THREE.PlaneGeometry(122, 96), this.matConcrete);
    concretePad.rotation.x = -Math.PI / 2;
    concretePad.position.y = 0.032;
    concretePad.receiveShadow = true;
    g.add(concretePad);

    const tankGeo = new THREE.CylinderGeometry(10.2, 10.2, 11.2, 16);
    const tankCoords = [[-36, -24], [-36, 6], [-8, -24], [-8, 6], [20, -24], [20, 6]];
    const tankInst = new THREE.InstancedMesh(tankGeo, this.matMetalCorrugated, tankCoords.length);
    const dummy = this._dummy;
    tankCoords.forEach(([tx, tz], i) => {
      dummy.position.set(tx, 5.6, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tankInst.setMatrixAt(i, dummy.matrix);
      this.addCircleObstacle(cx + tx, cz + tz, 11.2);
    });
    tankInst.instanceMatrix.needsUpdate = true;
    tankInst.castShadow = true;
    tankInst.receiveShadow = true;
    g.add(tankInst);

    const hotPipeMat = this.makeDualMaterial(0.68, 0xb8b6aa);
    const pipeBoxes = [
      [44, 14.5, -20, 5.4, 29, 5.4],
      [44, 14.5, -2, 5.4, 29, 5.4],
      [44, 14.5, 16, 5.4, 29, 5.4],
      [0, 4.8, -9, 92, 1.4, 2.0],
      [0, 6.4, -12.5, 92, 1.4, 2.0],
    ];
    const pipes = new THREE.Mesh(buildMergedBoxesGeometry(pipeBoxes), hotPipeMat);
    pipes.castShadow = true;
    g.add(pipes);
    for (const zOff of [-20, -2, 16]) this.addCircleObstacle(cx + 44, cz + zOff, 4.2);

    for (const [fx, fz] of [[48, -34], [48, 28]]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.1, 34, 8), this.matMetalDark);
      stack.position.set(fx, 17, fz);
      const flareFlame = new THREE.Mesh(this.geoSphere, this.makeDualMaterial(1.0, 0xff8a24, {}, 0xff5a10));
      flareFlame.scale.set(3.8, 5.8, 3.8);
      flareFlame.position.set(fx, 36.2, fz);
      g.add(stack, flareFlame);
      this.fireBarrels.push({ flame: flareFlame, phase: Math.random() * 6, baseScale: [3.8, 5.8, 3.8] });
      this.smokeSources.push({ x: cx + fx, y: 39.5, z: cz + fz, scale: 8.5, heat: 0.64, rate: 0.55 });
    }

    this.group.add(g);
    this.addFuelDepot(cx + 28, cz + 32);
    this.addFuelDepot(cx - 22, cz + 34);
  },


  addRailwayYardWithTrain(xPos, trainZ = 75) {
    this.radarFeatures.railX = xPos;
    this.radarFeatures.labels.push({ x: xPos - 14, z: trainZ, text: 'GARE' });
    const g = new THREE.Group();

    const ballast = new THREE.Mesh(new THREE.PlaneGeometry(19, 1550), this.makeDualMaterial(0.24, 0x7c7060));
    ballast.rotation.x = -Math.PI / 2;
    ballast.position.set(xPos, 0.022, 0);
    ballast.receiveShadow = true;
    g.add(ballast);

    const tieCount = 140;
    const tieInst = new THREE.InstancedMesh(this.geoBox, this.makeDualMaterial(0.18, 0x4f3d2d), tieCount);
    const dummy = this._dummy;
    for (let i = 0; i < tieCount; i++) {
      dummy.position.set(xPos, 0.032, -450 + i * 6.4);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(14.5, 0.16, 0.85);
      dummy.updateMatrix();
      tieInst.setMatrixAt(i, dummy.matrix);
    }
    tieInst.instanceMatrix.needsUpdate = true;
    g.add(tieInst);

    const craneMat = this.makeDualMaterial(0.48, 0xc77d2b);
    const craneBoxes = [];
    for (const gz of [trainZ - 16, trainZ + 40]) {
      craneBoxes.push(
        [xPos - 13, 7.75, gz, 1.6, 15.5, 2.2],
        [xPos + 13, 7.75, gz, 1.6, 15.5, 2.2],
        [xPos, 15.6, gz, 29, 2.0, 2.8]
      );
    }
    const cranes = new THREE.Mesh(buildMergedBoxesGeometry(craneBoxes), craneMat);
    cranes.castShadow = true;
    g.add(cranes);

    const dock = new THREE.Mesh(new THREE.BoxGeometry(13, 1.6, 122), this.matConcrete);
    dock.position.set(xPos - 18.5, 0.8, trainZ + 12);
    dock.receiveShadow = true;
    const depot = new THREE.Mesh(new THREE.BoxGeometry(18, 7.5, 42), this.matMetalCorrugated);
    depot.position.set(xPos - 34, 3.75, trainZ - 14);
    depot.castShadow = true;
    depot.receiveShadow = true;
    g.add(dock, depot);
    this.addBoxObstacle(xPos - 18.5, trainZ + 12, 14, 122);
    this.addBoxObstacle(xPos - 34, trainZ - 14, 20, 44);

    // Train de fret lourd animé (fusionné en 3 meshes au lieu de 15 !)
    const trainGroup = new THREE.Group();
    trainGroup.position.set(xPos - 4.2, 0, trainZ);
    const locoBoxes = [
      [0, 2.75, -76, 5.2, 5.1, 17.5],
      [0, 2.75, -57, 5.2, 5.1, 17.5],
    ];
    const redBoxes = [];
    const blueBoxes = [];
    for (let i = 0; i < 7; i++) {
      const cz = -36 + i * 16.8;
      (i % 2 === 0 ? redBoxes : blueBoxes).push([0, 2.4, cz, 4.9, 4.4, 14.8]);
    }
    const locos = new THREE.Mesh(buildMergedBoxesGeometry(locoBoxes), this.makeDualMaterial(0.58, 0x2f5a3e));
    const carsR = new THREE.Mesh(buildMergedBoxesGeometry(redBoxes), this.makeDualMaterial(0.42, 0x8f3a2c));
    const carsB = new THREE.Mesh(buildMergedBoxesGeometry(blueBoxes), this.makeDualMaterial(0.45, 0x34526e));
    locos.castShadow = true;
    carsR.castShadow = true;
    carsB.castShadow = true;
    trainGroup.add(locos, carsR, carsB);
    g.add(trainGroup);

    const locoSmoke = { x: xPos - 4.2, y: 6.4, z: trainZ - 76, scale: 4.8, heat: 0.72, rate: 0.35 };
    this.smokeSources.push(locoSmoke);
    this.movingTrain = {
      group: trainGroup,
      x: xPos - 4.2,
      z: trainZ,
      speed: -9.5,
      smokeSource: locoSmoke,
    };

    this.group.add(g);
  },


  /**
   * Quartier Urbain Sénégalais (adapté au biome : Dakar moderne haut, Casamance toits rouges, Sahel ocre)
   */
  addUrbanQuarter(cx, cz, opts = {}) {
    const label = opts.label || 'VILLE';
    const dakarStyle = Boolean(opts.dakarStyle);
    this.radarFeatures.labels.push({ x: cx, z: cz, text: label });

    this.addRoadSegment(cx - 98, cz, cx + 98, cz, 8.8, 0.32, false);
    this.addRoadSegment(cx, cz - 98, cx, cz + 98, 8.8, 0.32, false);

    // Trame viaire secondaire : deux rues parallèles par axe. Les îlots se
    // referment, les bâtiments gagnent une façade sur rue au lieu de flotter
    // isolés au milieu de la savane.
    for (const off of [-48, 48]) {
      this.addRoadSegment(cx - 98, cz + off, cx + 98, cz + off, 7.6, 0.32, false);
      this.addRoadSegment(cx + off, cz - 98, cx + off, cz + 98, 7.6, 0.32, false);
    }

    // Grande Mosquée (dôme blanc, cour à fontaine, double minaret)
    const g = new THREE.Group();
    g.position.set(cx - 26, 0, cz - 26);
    const domeMat = this.makeDualMaterial(0.50, dakarStyle ? 0xf2f4ef : 0xdfe3da);
    const spireMat = this.makeDualMaterial(0.58, 0x2b6e44);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(22, 9.6, 18), dakarStyle ? this.matWallDakar : this.matWallOchre);
    hall.position.set(0, 4.8, -3);
    hall.castShadow = true;
    hall.receiveShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7.8, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(0, 9.6, -3);
    const courtyard = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), this.matConcrete);
    courtyard.rotation.x = -Math.PI / 2;
    courtyard.position.set(0, 0.04, 13);
    const minBoxes = [[12.5, 14, -11.5, 3.0, 28, 3.0], [-12.5, 14, -11.5, 3.0, 28, 3.0]];
    const minarets = new THREE.Mesh(buildMergedBoxesGeometry(minBoxes), domeMat);
    minarets.castShadow = true;
    const spireBoxes = [[12.5, 29.5, -11.5, 2.2, 4.0, 2.2], [-12.5, 29.5, -11.5, 2.2, 4.0, 2.2]];
    const spires = new THREE.Mesh(buildMergedBoxesGeometry(spireBoxes), spireMat);
    g.add(hall, dome, courtyard, minarets, spires);
    this.group.add(g);
    this.addBoxObstacle(cx - 26, cz - 24, 28, 32);

    // Château d'eau municipal surélevé
    const wt = new THREE.Group();
    wt.position.set(cx + 62, 0, cz - 64);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 18, 10), this.makeDualMaterial(0.52, 0xdcd7cc));
    stem.position.y = 9;
    stem.castShadow = true;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 4.6, 6.8, 12), this.makeDualMaterial(0.56, 0xc8d4db));
    bowl.position.y = 20.5;
    wt.add(stem, bowl);
    this.group.add(wt);
    this.addCircleObstacle(cx + 62, cz - 64, 7.5);

    this.addMarketPlaza(cx + 26, cz - 26);

    const hBoost = dakarStyle ? 1.55 : 1.0;
    const blocks = [
      [cx - 62, cz - 28, 16, Math.round(11 * hBoost), 14, !dakarStyle],
      [cx - 64, cz + 26, 18, Math.round(9 * hBoost), 14, !dakarStyle],
      [cx - 28, cz + 28, 15, Math.round(13 * hBoost), 13, false],
      [cx + 26, cz + 28, 17, Math.round(10 * hBoost), 14, !dakarStyle],
      [cx + 64, cz - 28, 16, Math.round(11 * hBoost), 13, !dakarStyle],
      [cx + 66, cz + 28, 15, Math.round(12 * hBoost), 13, false],
      [cx - 26, cz - 68, 16, Math.round(10 * hBoost), 12, !dakarStyle],
      [cx + 26, cz - 68, 15, Math.round(11 * hBoost), 13, false],
      [cx - 28, cz + 68, 17, Math.round(9 * hBoost), 13, true],
      [cx + 28, cz + 68, 16, Math.round(11 * hBoost), 12, !dakarStyle],
    ];
    blocks.forEach(([bx, bz, bw, bh, bd, court], i) => {
      this.addDestructibleBuilding(bx, bz, bw, bh, bd, court, this.pickBuildingStyle(i));
    });

    this.addFootballPitch(cx - 64, cz - 64);
    this.addSchoolDispensary(cx + 64, cz + 66);
  },


  addFootballPitch(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const turf = new THREE.Mesh(new THREE.PlaneGeometry(34, 22), this.makeDualMaterial(0.18, 0x3f7d32));
    turf.rotation.x = -Math.PI / 2;
    turf.position.y = 0.032;
    turf.receiveShadow = true;

    const lineMat = this.makeDualMaterial(0.54, 0xf2f0e6);
    const lineBoxes = [
      [0, 0.05, 0, 0.45, 0.04, 21],
      [0, 0.05, -10.3, 32, 0.04, 0.45],
      [0, 0.05, 10.3, 32, 0.04, 0.45],
      [-16.2, 1.1, 0, 0.6, 2.2, 5.2],
      [16.2, 1.1, 0, 0.6, 2.2, 5.2],
    ];
    const lines = new THREE.Mesh(buildMergedBoxesGeometry(lineBoxes), lineMat);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(24, 3.2, 4.2), this.matConcrete);
    stand.position.set(0, 1.6, -13.6);
    stand.castShadow = true;
    stand.receiveShadow = true;
    g.add(turf, lines, stand);
    this.group.add(g);
    this.addBoxObstacle(cx, cz - 13.6, 25, 5);
  },


  addSchoolDispensary(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(32, 26), this.matConcrete);
    yard.rotation.x = -Math.PI / 2;
    yard.position.y = 0.032;
    yard.receiveShadow = true;
    const walls = new THREE.Mesh(
      buildMergedBoxesGeometry([[0, 2.75, -7.5, 22, 5.5, 7.5], [-7.2, 2.5, 3.0, 7.5, 5.0, 14]]),
      this.matWallDakar
    );
    walls.castShadow = true;
    walls.receiveShadow = true;
    const roofs = new THREE.Mesh(
      buildMergedBoxesGeometry([[0, 5.65, -7.5, 22.8, 0.45, 8.2], [-7.2, 5.15, 3.0, 8.2, 0.45, 14.8]]),
      this.matRoofTile
    );
    g.add(yard, walls, roofs);
    this.group.add(g);
    this.addBoxObstacle(cx - 2, cz - 2, 25, 22);
  },


  addCenterPivotField(cx, cz, radius = 34) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const cropMat = this.makeDualMaterial(0.16, 0x4b8736);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 28), cropMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.025;
    disc.receiveShadow = true;

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 3.2, 8), this.matMetalCorrugated);
    hub.position.y = 1.6;

    const armGroup = new THREE.Group();
    armGroup.position.y = 2.6;
    const truss = new THREE.Mesh(this.geoBox, this.makeDualMaterial(0.46, 0xcad0d4));
    truss.scale.set(radius * 0.94, 0.45, 0.55);
    truss.position.x = radius * 0.47;
    armGroup.add(truss);

    g.add(disc, hub, armGroup);
    this.group.add(g);
    this.pivotArms.push({ arm: armGroup, speed: 0.09 + Math.random() * 0.04 });
  },


  addFarmsteadHamlet(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const greenhouseMat = this.makeDualMaterial(0.58, 0xe4ece2);
    const ghBoxes = [[18, 2.2, -14, 24, 4.4, 7.6], [18, 2.2, 0, 24, 4.4, 7.6]];
    const ghs = new THREE.Mesh(buildMergedBoxesGeometry(ghBoxes), greenhouseMat);
    ghs.castShadow = true;
    g.add(ghs);
    this.addBoxObstacle(cx + 18, cz - 7, 26, 24);

    const basinWall = new THREE.Mesh(new THREE.BoxGeometry(15, 1.4, 11), this.matConcrete);
    basinWall.position.set(-16, 0.7, 16);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 8.6), this.makeDualMaterial(0.10, 0x26748e));
    water.rotation.x = -Math.PI / 2;
    water.position.set(-16, 1.45, 16);
    g.add(basinWall, water);
    this.addBoxObstacle(cx - 16, cz + 16, 16, 12);

    const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 11, 10), this.matMetalCorrugated);
    silo.position.set(12, 5.5, 18);
    silo.castShadow = true;
    g.add(silo);
    this.addCircleObstacle(cx + 12, cz + 18, 4.2);

    this.group.add(g);
    this.addDestructibleBuilding(cx - 14, cz - 10, 14, 7.5, 11, true, this.pickBuildingStyle(cx));
  },


  /**
   * Ligne haute tension optimisée GPU (2 InstancedMesh + 1 LineSegments = 3 draw calls au lieu de 37 !)
   */
  addPowerlineCorridor(x1, z1, x2, z2, count = 10) {
    const steelMat = this.makeDualMaterial(0.42, 0x7a838a);
    const dx = x2 - x1;
    const dz = z2 - z1;
    const angle = Math.atan2(dx, dz);
    const perpX = Math.cos(angle);
    const perpZ = -Math.sin(angle);
    const anchorRows = [];

    const total = count + 1;
    const mastGeo = new THREE.CylinderGeometry(0.65, 2.8, 29, 4);
    const masts = new THREE.InstancedMesh(mastGeo, steelMat, total);
    const arms = new THREE.InstancedMesh(this.geoBox, steelMat, total);
    const dummy = this._dummy;

    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      const py = this.getTerrainHeight(px, pz);

      dummy.position.set(px, py + 14.5, pz);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      masts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 24.5, pz);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(15.5, 0.85, 0.85);
      dummy.updateMatrix();
      arms.setMatrixAt(i, dummy.matrix);

      anchorRows.push([
        new THREE.Vector3(px - perpX * 7.5, py + 24.6, pz - perpZ * 7.5),
        new THREE.Vector3(px, py + 29.0, pz),
        new THREE.Vector3(px + perpX * 7.5, py + 24.6, pz + perpZ * 7.5),
      ]);
    }
    masts.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    this.group.add(masts, arms);

    const cablePts = [];
    const subSegs = 5;
    for (let i = 0; i < anchorRows.length - 1; i++) {
      for (let w = 0; w < 3; w++) {
        const a = anchorRows[i][w];
        const b = anchorRows[i + 1][w];
        for (let s = 0; s < subSegs; s++) {
          const t0 = s / subSegs;
          const t1 = (s + 1) / subSegs;
          const sag0 = 4.2 * t0 * (1 - t0) * 3.8;
          const sag1 = 4.2 * t1 * (1 - t1) * 3.8;
          cablePts.push(
            a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0 - sag0, a.z + (b.z - a.z) * t0,
            a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1 - sag1, a.z + (b.z - a.z) * t1
          );
        }
      }
    }
    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3));
    const cables = new THREE.LineSegments(
      cableGeo,
      new THREE.LineBasicMaterial({ color: 0x4a4e52, transparent: true, opacity: 0.72 })
    );
    this.group.add(cables);
  },


  addMarketPlaza(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(38, 38), this.matConcrete);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.032;
    plaza.receiveShadow = true;
    g.add(plaza);

    const redBoxes = [];
    const blueBoxes = [];
    let idx = 0;
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        if (ix === 0 && iz === 0) continue;
        (idx++ % 2 === 0 ? redBoxes : blueBoxes).push([ix * 11.8, 1.4, iz * 11.8, 7.2, 2.8, 4.8]);
      }
    }
    const stallsA = new THREE.Mesh(buildMergedBoxesGeometry(redBoxes), this.makeDualMaterial(0.49, 0xc25438));
    const stallsB = new THREE.Mesh(buildMergedBoxesGeometry(blueBoxes), this.makeDualMaterial(0.49, 0x3b7694));
    stallsA.castShadow = true;
    stallsB.castShadow = true;
    g.add(stallsA, stallsB);
    this.addFireBarrel(cx, cz);
    this.group.add(g);
    this.addBoxObstacle(cx, cz, 32, 32);
  },


  addRoundabout(cx, cz, radius = 15) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.45, radius, 24), this.matAsphalt);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.056;
    ring.receiveShadow = true;
    const island = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.44, radius * 0.48, 0.9, 20), this.makeDualMaterial(0.32, 0x4f783b));
    island.position.y = 0.45;
    const monument = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.4, 6.2, 8), this.makeDualMaterial(0.52, 0xded6c5));
    monument.position.y = 3.5;
    monument.castShadow = true;
    g.add(ring, island, monument);
    this.group.add(g);
    this.addCircleObstacle(cx, cz, radius * 0.46);
  },


  // ==================== ROUTES TEXTURÉES (DUAL JOUR / FLIR) ====================

  addRoadSegment(x1, z1, x2, z2, width = 12, heat = 0.34, addPoles = false) {
    this.radarFeatures.roads.push({ x1, z1, x2, z2, width });

    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const nx = -dz / Math.max(1, len);
    const nz = dx / Math.max(1, len);

    const shoulderGeo = new THREE.PlaneGeometry(width + 5.2, len + width * 0.45);
    shoulderGeo.rotateX(-Math.PI / 2);
    const shoulder = new THREE.Mesh(
      shoulderGeo,
      this.makeDualMaterial(heat - 0.08, this.activeBiome?.shoulderColor || 0xa88a62)
    );
    shoulder.rotation.y = angle;
    shoulder.position.set((x1 + x2) / 2, 0.012 + this.roadLayerIndex * 0.0005, (z1 + z2) / 2);
    shoulder.receiveShadow = true;
    this.group.add(shoulder);

    const repY = Math.max(1, Math.round(len / 28));
    const flirTex = this.asphaltTexture.clone();
    flirTex.needsUpdate = true;
    flirTex.repeat.set(1, repY);
    const dayTex = this.dayAsphaltTexture.clone();
    dayTex.needsUpdate = true;
    dayTex.repeat.set(1, repY);

    const shadeVal = Math.min(1, heat + 0.16);
    const flirColor = new THREE.Color(shadeVal, shadeVal, shadeVal);
    const flirEm = new THREE.Color(shadeVal * 0.30, shadeVal * 0.30, shadeVal * 0.30);
    const roadMat = new THREE.MeshLambertMaterial({
      color: flirColor,
      emissive: flirEm,
      map: flirTex,
    });
    this.roadAsphaltClones.push({
      mat: roadMat,
      flirTex,
      dayTex,
      flirShade: flirColor.getHex(),
      flirEmissive: flirEm.getHex(),
    });

    const roadY = 0.036 + Math.min(0.018, this.roadLayerIndex * 0.0018);
    this.roadLayerIndex++;

    const roadGeo = new THREE.PlaneGeometry(width, len + width * 0.4);
    roadGeo.rotateX(-Math.PI / 2);
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.y = angle;
    road.position.set((x1 + x2) / 2, roadY, (z1 + z2) / 2);
    road.receiveShadow = true;
    this.group.add(road);

    // Bordures surélevées : cassent la platitude de la chaussée et projettent
    // une ombre nette le long du trottoir. 1 seul draw call pour les deux côtés.
    const curbMat = this.makeDualMaterial(heat + 0.04, this.activeBiome?.curbColor || 0xc0b6a2);
    const curbInst = new THREE.InstancedMesh(this.geoBox, curbMat, 2);
    const curbOffset = width / 2 + 0.42;
    const curbLen = len + width * 0.4;
    const curbDummy = this._dummy;
    for (let s = 0; s < 2; s++) {
      const sign = s === 0 ? -1 : 1;
      curbDummy.position.set(
        (x1 + x2) / 2 + nx * curbOffset * sign,
        0.13,
        (z1 + z2) / 2 + nz * curbOffset * sign
      );
      curbDummy.rotation.set(0, angle, 0);
      curbDummy.scale.set(0.46, 0.26, curbLen);
      curbDummy.updateMatrix();
      curbInst.setMatrixAt(s, curbDummy.matrix);
    }
    curbInst.instanceMatrix.needsUpdate = true;
    curbInst.castShadow = true;
    curbInst.receiveShadow = true;
    this.group.add(curbInst);

    const lineCount = Math.floor(len / 20);
    if (lineCount > 1) {
      const lineMat = this.makeDualMaterial(heat + 0.14, 0xf2d156);
      const lineGeo = new THREE.PlaneGeometry(0.65, 5.8);
      lineGeo.rotateX(-Math.PI / 2);
      const dashInst = new THREE.InstancedMesh(lineGeo, lineMat, lineCount - 1);
      const dummy = this._dummy;
      for (let i = 1; i < lineCount; i++) {
        const t = i / lineCount;
        dummy.position.set(x1 + dx * t, 0.064, z1 + dz * t);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dashInst.setMatrixAt(i - 1, dummy.matrix);
      }
      dashInst.instanceMatrix.needsUpdate = true;
      this.group.add(dashInst);
    }

    if (addPoles) {
      const poleCount = Math.floor(len / 74);
      const validPoles = [];
      for (let i = 1; i < poleCount; i++) {
        const t = i / poleCount;
        const px = x1 + dx * t + nx * (width * 0.68);
        const pz = z1 + dz * t + nz * (width * 0.68);
        if (Math.hypot(px, pz) < 48) continue;
        if (typeof this.activeRiverX === 'number' && Math.abs(px - this.getRiverCenterX(pz, this.activeRiverX)) < 26) continue;
        validPoles.push({ px, pz, py: this.getTerrainHeight(px, pz) });
      }
      if (validPoles.length > 0) {
        const poleMat = this.makeDualMaterial(0.32, 0x6c737a);
        const lampMat = makeHotMaterial(0.88);
        const polesInst = new THREE.InstancedMesh(this.geoCyl, poleMat, validPoles.length);
        const lampsInst = new THREE.InstancedMesh(this.geoSphere, lampMat, validPoles.length);
        const dummy = this._dummy;

        validPoles.forEach(({ px, pz, py }, idx) => {
          dummy.position.set(px, py + 4.0, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.42, 8.0, 0.42);
          dummy.updateMatrix();
          polesInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(px - nx * 1.4, py + 7.7, pz - nz * 1.4);
          dummy.scale.set(0.95, 0.95, 0.95);
          dummy.updateMatrix();
          lampsInst.setMatrixAt(idx, dummy.matrix);
        });
        polesInst.instanceMatrix.needsUpdate = true;
        lampsInst.instanceMatrix.needsUpdate = true;
        this.group.add(polesInst, lampsInst);
      }
    }
  },


  addCheckpoint(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const boxes = [
      [-10.2, 0.75, -5.5, 3.6, 1.5, 1.2],
      [10.2, 0.75, 5.5, 3.6, 1.5, 1.2],
      [14.2, 1.6, 0, 4.0, 3.2, 4.0],
    ];
    const struct = new THREE.Mesh(buildMergedBoxesGeometry(boxes), this.matConcrete);
    struct.castShadow = true;
    struct.receiveShadow = true;
    const arm = new THREE.Mesh(this.geoBox, this.makeDualMaterial(0.62, 0xd83428));
    arm.scale.set(0.32, 6.2, 0.32);
    arm.position.set(11.4, 3.4, -2.6);
    arm.rotation.z = 0.28;
    g.add(struct, arm);
    this.addFireBarrel(x + Math.cos(rotY) * 14.5, z - Math.sin(rotY) * 14.5 + 4.2);
    this.group.add(g);
    this.addCircleObstacle(x + Math.cos(rotY) * 14.2, z - Math.sin(rotY) * 14.2, 2.8);
  },

  /**
   * Passage à niveau réaliste (planches de franchissement, barrières rouge-blanc, feux clignotants)
   */
  addRailwayCrossing(railX, z, roadWidth = 15) {
    const g = new THREE.Group();
    g.position.set(railX, 0, z);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(21, 0.16, roadWidth + 2.4), this.makeDualMaterial(0.36, 0x5c5852));
    deck.position.y = 0.06;
    deck.receiveShadow = true;
    g.add(deck);

    const postBoxes = [];
    const barBoxes = [];
    const halfZ = roadWidth * 0.5 + 2.4;
    for (const [px, pz] of [[-12.2, -halfZ], [12.2, halfZ]]) {
      postBoxes.push([px, 2.1, pz, 0.65, 4.2, 0.65]);
      barBoxes.push([px, 3.6, pz, 0.35, 0.35, 3.8]);
      const lamp = new THREE.Mesh(this.geoSphere, this.makeDualMaterial(0.96, 0xff2c24, {}, 0xff1a10));
      lamp.scale.setScalar(0.85);
      lamp.position.set(px, 4.5, pz);
      g.add(lamp);
      this.beaconLights.push({ mesh: lamp, phase: px > 0 ? 0 : Math.PI });
    }
    const posts = new THREE.Mesh(buildMergedBoxesGeometry(postBoxes), this.makeDualMaterial(0.46, 0xe8e4dc));
    const bars = new THREE.Mesh(buildMergedBoxesGeometry(barBoxes), this.makeDualMaterial(0.56, 0xd83228));
    g.add(posts, bars);
    this.group.add(g);
  },

  /**
   * Parasols colorés & paillotes de plage sur la côte Atlantique de Dakar (2 InstancedMesh = 2 draws)
   */
  addBeachCabanas(coastX = -242) {
    const spots = [];
    for (let z = -380; z <= 380; z += 44) {
      if (z > 48 && z < 182) continue; // Dégager la zone du port maritime
      spots.push([coastX + 18, z]);
      spots.push([coastX + 24, z + 18]);
    }
    if (spots.length === 0) return;
    const poles = new THREE.InstancedMesh(this.geoCyl, this.makeDualMaterial(0.30, 0x7c5a38), spots.length);
    const tops = new THREE.InstancedMesh(this.geoCone, this.makeDualMaterial(0.54, 0xd88e3a), spots.length);
    const dummy = this._dummy;
    spots.forEach(([px, pz], i) => {
      dummy.position.set(px, 1.3, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.35, 2.6, 0.35);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 2.9, pz);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(3.4, 1.5, 3.4);
      dummy.updateMatrix();
      tops.setMatrixAt(i, dummy.matrix);
    });
    poles.instanceMatrix.needsUpdate = true;
    tops.instanceMatrix.needsUpdate = true;
    this.group.add(poles, tops);
  },

  /**
   * Carrière minière en gradins de latérite rouge (Vallée de la Falémé)
   */
  addQuarryTerrace(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const pitMat = this.makeDualMaterial(0.24, 0x9b5432);
    const rimMat = this.makeDualMaterial(0.30, 0xb86d42);
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(24, 42, 14), rimMat);
    ring1.rotation.x = -Math.PI / 2; ring1.position.y = 0.028;
    const ring2 = new THREE.Mesh(new THREE.CircleGeometry(24, 14), pitMat);
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.022;
    const machBoxes = [
      [-12, 2.2, -6, 6.5, 4.4, 9.2],
      [14, 2.0, 8, 5.2, 4.0, 8.0],
    ];
    const mach = new THREE.Mesh(buildMergedBoxesGeometry(machBoxes), this.makeDualMaterial(0.62, 0xdca024));
    mach.castShadow = true;
    g.add(ring1, ring2, mach);
    this.group.add(g);
    this.radarFeatures.labels.push({ x: cx, z: cz, text: 'MINE' });
    this.addCircleObstacle(cx, cz, 26);
  },

  /**
   * Campement nomade sahélien (tentes & feu de camp) en bordure d'oasis (Ferlo)
   */
  addOasisCamp(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const tentBoxes = [
      [-10, 1.6, -6, 7.2, 3.2, 5.4],
      [10, 1.6, -4, 7.2, 3.2, 5.4],
      [0, 1.7, 10, 8.0, 3.4, 5.8],
    ];
    const tents = new THREE.Mesh(buildMergedBoxesGeometry(tentBoxes), this.makeDualMaterial(0.46, 0xd8c298));
    tents.castShadow = true;
    g.add(tents);
    this.addFireBarrel(cx, cz);
    this.group.add(g);
    this.addCircleObstacle(cx, cz, 14);
  },


  addFireBarrel(x, z) {
    const barrel = new THREE.Mesh(this.geoCyl, this.makeDualMaterial(0.44, 0x524a44));
    barrel.scale.set(1.2, 1.8, 1.2);
    barrel.position.set(x, 0.9, z);
    const flame = new THREE.Mesh(this.geoSphere, this.makeDualMaterial(0.96, 0xff7e1f, {}, 0xff4c08));
    flame.scale.set(1.1, 1.4, 1.1);
    flame.position.set(x, 2.05, z);
    this.group.add(barrel, flame);
    this.fireBarrels.push({ flame, phase: Math.random() * Math.PI * 2, baseScale: [1.1, 1.4, 1.1] });
  },


  addFriendlyStrobe(x, y, z) {
    const mat = makeHotMaterial(1.0);
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.55, 0), mat);
    mesh.position.set(x, y, z);
    const haloMat = new THREE.MeshBasicMaterial({
      map: this.lampPoolTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(x, Math.max(0.28, y - 0.15), z);
    this.group.add(mesh, halo);
    this.strobeLights.push({ mesh, halo, mat, haloMat, phase: Math.random() * 1.45 });
    return mesh;
  },


  addCommsTower(x, z, height = 32) {
    const baseH = this.getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, baseH, z);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.8, height, 4), this.makeDualMaterial(0.46, 0xc74838));
    mast.position.y = height / 2;
    mast.castShadow = true;
    const beacon = new THREE.Mesh(this.geoSphere, this.makeDualMaterial(0.98, 0xff3020, {}, 0xff2210));
    beacon.scale.setScalar(1.45);
    beacon.position.y = height + 0.9;
    g.add(mast, beacon);
    this.beaconLights.push({ mesh: beacon, phase: Math.random() * Math.PI * 2 });
    this.group.add(g);
    if (baseH < 2) this.addCircleObstacle(x, z, 4.5);
  },


  addIndustrialSiloComplex(cx, cz) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(54, 44), this.matConcrete);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.032;
    pad.receiveShadow = true;
    g.add(pad);

    const cylGeo = new THREE.CylinderGeometry(6.0, 6.0, 15.5, 14);
    const coords = [[-12, -8], [-12, 8], [2, -8], [2, 8]];
    const silos = new THREE.InstancedMesh(cylGeo, this.matMetalCorrugated, coords.length);
    const dummy = this._dummy;
    coords.forEach(([sx, sz], i) => {
      dummy.position.set(sx, 7.75, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      silos.setMatrixAt(i, dummy.matrix);
      this.addCircleObstacle(cx + sx, cz + sz, 6.8);
    });
    silos.instanceMatrix.needsUpdate = true;
    silos.castShadow = true;
    const hall = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 26), this.matMetalDark);
    hall.position.set(17, 4.5, 0);
    hall.castShadow = true;
    g.add(silos, hall);
    this.addBoxObstacle(cx + 17, cz, 17, 27);
    this.group.add(g);
  },


  addShippingContainers(x, z, rotY = 0, count = 4) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const boxesA = [];
    const boxesB = [];
    for (let i = 0; i < count; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      (i % 2 === 0 ? boxesA : boxesB).push([col * 3.8 - 1.9, 1.5, row * 10.2 - 5, 3.2, 3.0, 9.2]);
    }
    if (count >= 4) boxesA.push([-1.9, 4.5, -5, 3.2, 3.0, 9.2]);
    if (boxesA.length) {
      const mA = new THREE.Mesh(buildMergedBoxesGeometry(boxesA), this.makeDualMaterial(0.46, 0x356484));
      mA.castShadow = true;
      g.add(mA);
    }
    if (boxesB.length) {
      const mB = new THREE.Mesh(buildMergedBoxesGeometry(boxesB), this.makeDualMaterial(0.44, 0x98402e));
      mB.castShadow = true;
      g.add(mB);
    }
    this.group.add(g);
    this.addBoxObstacle(x, z, 11, count >= 4 ? 22 : 12);
  },


  addMilitaryTent(x, z, rotY = 0, medical = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const tentMat = this.makeDualMaterial(0.45, medical ? 0xe5e2d8 : 0x5d6b47);
    const body = new THREE.Mesh(this.geoBox, tentMat);
    body.scale.set(8.8, 3.8, 13.8);
    body.position.y = 1.9;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    if (medical) {
      const cross = new THREE.Mesh(
        buildMergedBoxesGeometry([[0, 3.9, 0, 3.8, 0.2, 1.1], [0, 3.9, 0, 1.1, 0.2, 3.8]]),
        this.makeDualMaterial(0.68, 0xd82828)
      );
      g.add(cross);
    }
    this.group.add(g);
    this.addBoxObstacle(x, z, 10, 15);
  },


  addParkedVehicle(x, z, rotY = 0, warmEngine = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const body = new THREE.Mesh(
      buildMergedBoxesGeometry([
        [0, 1.02, 0, 3.0, 1.05, 6.4],
        [0, 1.98, -0.35, 2.68, 0.98, 2.85],
      ]),
      this.makeDualMaterial(warmEngine ? 0.56 : 0.36, warmEngine ? 0x4f6340 : 0x9c8e78, { roughness: 0.48, metalness: 0.32 })
    );
    const details = new THREE.Mesh(
      buildMergedBoxesGeometry([
        [0, 2.04, 1.08, 2.48, 0.72, 0.18],       // Pare-brise foncé
        [0, 2.04, -1.78, 2.44, 0.65, 0.16],      // Lunette arrière
        [0, 0.85, 3.25, 3.05, 0.38, 0.28],       // Pare-chocs avant
        [-1.52, 0.56, 2.0, 0.45, 1.08, 1.08],    // Roues
        [1.52, 0.56, 2.0, 0.45, 1.08, 1.08],
        [-1.52, 0.56, -2.0, 0.45, 1.08, 1.08],
        [1.52, 0.56, -2.0, 0.45, 1.08, 1.08],
      ]),
      this.makeDualMaterial(0.24, 0x1e242a, { roughness: 0.4, metalness: 0.45 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body, details);
    this.group.add(g);
  },


  addFuelDepot(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.4, 11.5), this.matConcrete);
    pad.position.y = 0.2;
    const tankMat = this.makeDualMaterial(0.84, 0xd8582c);
    const cyl1 = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 9.2, 10), tankMat);
    cyl1.rotation.z = Math.PI / 2;
    cyl1.position.set(0, 2.6, -2.5);
    cyl1.castShadow = true;
    const cyl2 = cyl1.clone();
    cyl2.position.z = 2.5;

    group.add(pad, cyl1, cyl2);
    this.group.add(group);

    const obj = {
      group, x, z, w: 12, h: 5, d: 11, radius: 6.8,
      hp: 65, isFuelDepot: true, destroyed: false,
    };
    this.destructibles.push(obj);
    this.fuelDepots.push(obj);
    this.addBoxObstacle(x, z, 13.5, 12.5, obj);
    return obj;
  },


  pickBuildingStyle(seed = 0) {
    const pal = this.activeBiome?.buildingPalette || ['ochre', 'terracotta', 'dakar'];
    return pal[Math.abs(Math.round(seed)) % pal.length];
  },


  /**
   * Bâtiment destructible multi-styles (3 façades Jour + toits rouges/terrasses, seulement 4 draw calls !)
   */
  addDestructibleBuilding(x, z, w = 14, h = 9, d = 12, withCourtyard = false, style = null) {
    const st = style || this.pickBuildingStyle(x + z);
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const wallMat =
      st === 'dakar' ? this.matWallDakar : st === 'terracotta' ? this.matWallTerracotta : this.matWallOchre;
    const roofMat = st === 'terracotta' ? this.matRoofTile : this.matRoofTerrace;
    const parapetMat =
      st === 'dakar' ? this.matParapetDakar : st === 'terracotta' ? this.matParapetTerracotta : this.matParapetOchre;

    const bodyGeo = new THREE.BoxGeometry(w, h, d);
    scaleBoxUvToWorld(bodyGeo, w, h, d);
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const isPitchedRoof =
      st !== 'dakar' &&
      h <= 11.2 &&
      w <= 22 &&
      d <= 22 &&
      (st === 'terracotta' || Math.abs(Math.round(x * 0.37 + z * 0.53)) % 3 !== 0);

    if (isPitchedRoof) {
      const maxSpan = Math.max(w, d);
      const pitchH = Math.min(4.6, Math.max(2.2, h * 0.42));
      const pitchedGeo = new THREE.ConeGeometry(maxSpan * 0.75, pitchH, 4);
      pitchedGeo.rotateY(Math.PI / 4);
      const pitchedRoof = new THREE.Mesh(pitchedGeo, st === 'terracotta' ? this.matRoofTile : this.matRoofTerrace);
      pitchedRoof.scale.set((w + 1.2) / maxSpan, 1, (d + 1.2) / maxSpan);
      pitchedRoof.position.y = h + pitchH / 2 - 0.08;
      pitchedRoof.castShadow = true;
      pitchedRoof.receiveShadow = true;
      group.add(pitchedRoof);
    } else {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.8, 0.5, d - 0.8), roofMat);
      roof.position.y = h + 0.12;
      roof.receiveShadow = true;
      group.add(roof);
    }

    const masonryBoxes = isPitchedRoof
      ? [
          // Cheminée / souche maçonnée visible sur les toits en pente (style village MW2 Death From Above)
          [-w * 0.24, h + Math.min(4.2, Math.max(2.0, h * 0.36)), d * 0.14, 1.45, 2.8, 1.45],
        ]
      : [
          [0, h + 0.55, -d / 2, w + 0.4, 1.15, 0.8],
          [0, h + 0.55, d / 2, w + 0.4, 1.15, 0.8],
          [w / 2, h + 0.55, 0, 0.8, 1.15, d + 0.4],
          [-w / 2, h + 0.55, 0, 0.8, 1.15, d + 0.4],
          [-w * 0.22, h + 1.15, d * 0.18, w * 0.28, 2.3, d * 0.28],
        ];
    // Balcons sur les immeubles hauts (style Dakar)
    if (h >= 13) {
      masonryBoxes.push(
        [0, h * 0.52, d / 2 + 0.65, w * 0.72, 0.9, 1.3],
        [0, h * 0.78, d / 2 + 0.65, w * 0.72, 0.9, 1.3]
      );
    }
    if (withCourtyard) {
      const cw = w + 10;
      const cd = d + 10;
      const wallH = 2.6;
      masonryBoxes.push(
        [0, wallH / 2, -cd / 2, cw, wallH, 0.95],
        [-cw / 2, wallH / 2, 0, 0.95, wallH, cd],
        [cw / 2, wallH / 2, 0, 0.95, wallH, cd],
        [-cw * 0.33, wallH / 2, cd / 2, cw * 0.34, wallH, 0.95],
        [cw * 0.33, wallH / 2, cd / 2, cw * 0.34, wallH, 0.95],
        // Piliers d'entrée de cour d'enceinte
        [-cw * 0.15, wallH * 0.64, cd / 2, 1.35, wallH * 1.28, 1.35],
        [cw * 0.15, wallH * 0.64, cd / 2, 1.35, wallH * 1.28, 1.35]
      );
    }
    const masonry = new THREE.Mesh(buildMergedBoxesGeometry(masonryBoxes), parapetMat);
    masonry.castShadow = true;
    masonry.receiveShadow = true;
    group.add(masonry);

    // Climatiseur + citerne d'eau + antenne + rez-de-chaussée fusionnés en 1 seul mesh !
    const gearBoxes = isPitchedRoof
      ? [
          // Antenne / parabole rurale + caisse utilitaire dans la cour
          [w * 0.22, h + 1.8, -d * 0.18, 0.4, 2.8, 0.4],
          ...(withCourtyard ? [[w * 0.5 + 2.4, 0.9, -d * 0.25, 2.6, 1.8, 2.2]] : []),
        ]
      : [
          [w * 0.24, h + 0.9, -d * 0.18, 2.5, 1.4, 2.5],
          [w * 0.26, h + 1.15, d * 0.22, 2.1, 1.9, 2.1],
          [-w * 0.25, h + 1.35, -d * 0.22, 1.8, 1.1, 1.8],
        ];

    // --- Rez-de-chaussée : soubassement, auvents, portes, escalier d'entrée ---
    // Les façades texturées répètent le même motif de fenêtres du sol au toit ;
    // ce soubassement sombre + ces auvents marquent une vraie assise au bâtiment.
    gearBoxes.push([0, 0.42, 0, w + 0.55, 0.84, d + 0.55]);
    if (w >= 11) {
      gearBoxes.push(
        [0, 3.35, d / 2 + 0.72, w * 0.9, 0.3, 1.45],
        [0, 3.35, -d / 2 - 0.72, w * 0.9, 0.3, 1.45]
      );
    }
    if (d >= 11) {
      gearBoxes.push(
        [w / 2 + 0.72, 3.35, 0, 1.45, 0.3, d * 0.9],
        [-w / 2 - 0.72, 3.35, 0, 1.45, 0.3, d * 0.9]
      );
    }
    // Portes cochères (décalées pour éviter la symétrie parfaite)
    gearBoxes.push([-w * 0.16, 1.55, d / 2 + 0.14, Math.min(3.0, w * 0.2), 2.3, 0.4]);
    if (d >= 11) gearBoxes.push([w / 2 + 0.14, 1.5, d * 0.2, 0.4, 2.2, Math.min(2.6, d * 0.18)]);
    // Perron
    gearBoxes.push([-w * 0.16, 0.16, d / 2 + 0.95, Math.min(4.2, w * 0.3), 0.32, 1.4]);

    const gear = new THREE.Mesh(buildMergedBoxesGeometry(gearBoxes), this.matRoofGear);
    gear.castShadow = true;
    gear.receiveShadow = true;
    group.add(gear);

    this.group.add(group);
    const obj = {
      group, x, z, w, h, d,
      radius: Math.max(w, d) * 0.65,
      hp: 200, isFuelDepot: false, destroyed: false,
    };
    this.destructibles.push(obj);

    const obsW = withCourtyard ? w + 10.6 : w + 1.2;
    const obsD = withCourtyard ? d + 10.6 : d + 1.2;
    this.addBoxObstacle(x, z, obsW, obsD, obj);
    return obj;
  },


  addDownedAircraftWreck(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = 0.65;
    const hullMat = this.makeDualMaterial(0.48, 0x545d54);
    const hotCore = this.makeDualMaterial(0.94, 0xff7818, {}, 0xff4800);

    const wreck = new THREE.Mesh(
      buildMergedBoxesGeometry([[0, 1.8, 0, 20, 3.2, 3.4], [-1.5, 1.3, 2.8, 21, 0.5, 4.4]]),
      hullMat
    );
    wreck.castShadow = true;
    const fire = new THREE.Mesh(this.geoSphere, hotCore);
    fire.scale.set(3.0, 2.5, 3.0);
    fire.position.set(2.5, 2.5, 0);
    g.add(wreck, fire);
    this.fireBarrels.push({ flame: fire, phase: 0.7, baseScale: [3.0, 2.5, 3.0] });
    this.smokeSources.push({ x: x + 2.0, y: 4.5, z, scale: 6.5, heat: 0.66, rate: 0.45 });
    this.group.add(g);
    this.addCircleObstacle(x, z, 11);
  },


  /**
   * Poste Avancé / QG Fortifié sénégalais central réutilisable (Kédougou, Ferlo, Dakar EMGA)
   */
  addFortifiedSenegalFOB(label = 'POSTE', style = 'ochre') {
    this.radarFeatures.basePos = { x: 0, z: 0 };
    this.radarFeatures.labels.push({ x: 0, z: -44, text: label });

    const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(76, 76), this.matConcrete);
    tarmac.rotation.x = -Math.PI / 2;
    tarmac.position.y = 0.032;
    tarmac.receiveShadow = true;
    this.group.add(tarmac);

    const wallMat = this.makeDualMaterial(0.42, style === 'dakar' ? 0xd0cec6 : 0xc4aa82);
    const wallSize = 36;
    const fobWallBoxes = [
      [-21, 2.2, -wallSize, 26, 4.4, 3.0], [21, 2.2, -wallSize, 26, 4.4, 3.0],
      [-21, 2.2, wallSize, 26, 4.4, 3.0], [21, 2.2, wallSize, 26, 4.4, 3.0],
      [-wallSize, 2.2, -21, 3.0, 4.4, 26], [-wallSize, 2.2, 21, 3.0, 4.4, 26],
      [wallSize, 2.2, -21, 3.0, 4.4, 26], [wallSize, 2.2, 21, 3.0, 4.4, 26],
      // 4 miradors fusionnés directement dans le mesh du rempart !
      [-35, 5.7, -35, 5.0, 11.4, 5.0], [35, 5.7, -35, 5.0, 11.4, 5.0],
      [-35, 5.7, 35, 5.0, 11.4, 5.0], [35, 5.7, 35, 5.0, 11.4, 5.0],
    ];
    const fobWallMesh = new THREE.Mesh(buildMergedBoxesGeometry(fobWallBoxes), wallMat);
    fobWallMesh.castShadow = true;
    fobWallMesh.receiveShadow = true;
    this.group.add(fobWallMesh);
    for (let i = 0; i < 8; i++) {
      const [wx, , wz, ww, , wd] = fobWallBoxes[i];
      this.addBoxObstacle(wx, wz, ww + 1, wd + 1);
    }

    const beamMat = new THREE.MeshBasicMaterial({
      map: this.lampPoolTexture,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const corners = [[-35, -35], [35, -35], [-35, 35], [35, 35]];
    corners.forEach(([tx, tz], idx) => {
      this.addFriendlyStrobe(tx, 13.0, tz);
      if (idx === 0 || idx === 3) {
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), beamMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(tx * 1.65, 0.08, tz * 1.65);
        this.group.add(pool);
        this.searchlights.push({
          mesh: pool, originX: tx, originZ: tz,
          baseAngle: Math.atan2(tz, tx), radius: 38, phase: idx * 2.1,
        });
      }
    });

    const hq = new THREE.Mesh(
      new THREE.BoxGeometry(21, style === 'dakar' ? 13.5 : 10.2, 14),
      style === 'dakar' ? this.matWallDakar : this.matWallOchre
    );
    hq.position.set(-12, style === 'dakar' ? 6.75 : 5.1, -12);
    hq.castShadow = true;
    hq.receiveShadow = true;
    this.group.add(hq);
    this.addBoxObstacle(-12, -12, 22, 15);

    const radarDish = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.3, 1.0), makeHotMaterial(0.90));
    radarDish.position.set(-12, style === 'dakar' ? 16.8 : 13.6, -12);
    this.group.add(radarDish);
    this.radarDishes.push(radarDish);

    this.addSenegalFlagpole(2, -18, 17);
    this.addCommsTower(-25, -23, 30);
    this.addMilitaryTent(-18, 17, 0, true);
    this.addMilitaryTent(-7, 17, 0, false);
    this.addShippingContainers(21, -21, 0, 4);
    this.addParkedVehicle(11, -18, 0.2, true);
    this.addParkedVehicle(18, -10, -0.3, true);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 0.3, 22), this.matConcrete);
    pad.position.set(15, 0.16, 15);
    pad.receiveShadow = true;
    const hMark = new THREE.Mesh(
      buildMergedBoxesGeometry([
        [12.2, 0.34, 15, 1.7, 0.05, 8.5],
        [17.8, 0.34, 15, 1.7, 0.05, 8.5],
        [15, 0.34, 15, 6.8, 0.05, 1.7],
      ]),
      this.makeDualMaterial(0.70, 0xf2d248)
    );
    this.group.add(pad, hMark);
    this.addWindSock(3, 25);
  },

  /**
   * Vérifie qu'un point (x, z) est libre pour un décor de champ de bataille (loin des routes,
   * pistes, voies ferrées, cours d'eau, obstacles existants et trajectoires de convois).
   */
  isClearForBattlefieldProp(x, z, clearance = 16) {
    if (Math.hypot(x, z) < 54) return false;
    if (this.isPointBlocked(x, z, clearance)) return false;

    const roads = this.radarFeatures?.roads || [];
    for (const r of roads) {
      if (r.x1 !== undefined && r.z1 !== undefined) {
        const dx = r.x2 - r.x1;
        const dz = r.z2 - r.z1;
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - r.x1) * dx + (z - r.z1) * dz) / len2));
        const px = r.x1 + dx * t;
        const pz = r.z1 + dz * t;
        if (Math.hypot(x - px, z - pz) < (r.width || 16) * 0.5 + clearance) return false;
      }
    }

    const railX = this.radarFeatures?.railX;
    if (typeof railX === 'number' && Math.abs(x - railX) < 16 + clearance * 0.5) return false;

    const rw = this.radarFeatures?.runway;
    if (rw) {
      const halfW = (rw.w || 34) * 0.5 + clearance;
      const halfL = (rw.l || 220) * 0.5 + clearance;
      if (Math.abs(x - rw.x) < halfW && Math.abs(z - rw.z) < halfL) return false;
    }

    // Garde une marge propre autour de tous les axes de routes tactiques (convois & ennemis)
    for (const dir of ['N', 'S', 'E', 'W']) {
      const routes = this.roadRoutes?.[dir] || [];
      for (const pts of routes) {
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const x1 = Array.isArray(p1) ? p1[0] : p1.x;
          const z1 = Array.isArray(p1) ? p1[1] : p1.z;
          const x2 = Array.isArray(p2) ? p2[0] : p2.x;
          const z2 = Array.isArray(p2) ? p2[1] : p2.z;
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / len2));
          const px = x1 + dx * t;
          const pz = z1 + dz * t;
          if (Math.hypot(x - px, z - pz) < 15 + clearance * 0.6) return false;
        }
      }
    }
    return true;
  },

  /**
   * Ajoute une épave de véhicule calciné en feu (panache de fumée thermique + braises chaudes),
   * directement inspiré de l'ambiance zone de guerre "Death From Above" (MW2).
   */
  addBurningBattlefieldWreck(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const hullMat = this.makeDualMaterial(0.32, 0x262422, { roughness: 0.92, metalness: 0.35 });
    const emberMat = this.makeDualMaterial(0.95, 0xe85a18, { roughness: 0.45 }, 0xa82e06);

    const wreckBoxes = [
      [0, 0.95, 0, 3.4, 1.45, 7.2],
      [0, 1.95, -0.8, 2.9, 1.15, 2.8],
      [-1.75, 0.62, 2.1, 0.55, 1.15, 1.15],
      [1.75, 0.62, 2.1, 0.55, 1.15, 1.15],
      [-1.75, 0.62, -2.1, 0.55, 1.15, 1.15],
      [1.75, 0.62, -2.1, 0.55, 1.15, 1.15],
    ];
    const hull = new THREE.Mesh(buildMergedBoxesGeometry(wreckBoxes), hullMat);
    hull.rotation.z = 0.09;
    hull.castShadow = true;
    hull.receiveShadow = true;

    // Bloc moteur et habitacle incandescents (très lumineux en FLIR WHOT !)
    const embers = new THREE.Mesh(
      buildMergedBoxesGeometry([
        [0, 1.35, 1.85, 2.2, 0.95, 1.9],
        [0.15, 1.55, -0.6, 1.7, 0.7, 1.5],
      ]),
      emberMat
    );
    const flame = new THREE.Mesh(this.geoSphere, this.makeDualMaterial(0.99, 0xff8a24, {}, 0xff5208));
    flame.scale.set(1.5, 2.1, 1.5);
    flame.position.set(0, 2.4, 1.7);

    // Halo de suie au sol autour de l'épave
    const scorch = new THREE.Mesh(
      new THREE.CircleGeometry(6.4, 12),
      this.makeDualMaterial(0.18, 0x1c1917, { transparent: true, opacity: 0.72, depthWrite: false })
    );
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.04;

    g.add(scorch, hull, embers, flame);
    this.group.add(g);

    this.fireBarrels.push({ flame, phase: (x + z) * 0.13, baseScale: [1.5, 2.1, 1.5] });
    this.smokeSources.push({ x, y: 2.8, z, scale: 5.4, heat: 0.76, rate: 0.58 });
    this.addCircleObstacle(x, z, 4.6);
  },

  /**
   * Couche tactique & atmosphérique "Death From Above" (Call of Duty MW2) appliquée aux 5 cartes :
   * - Murets en pierre sèche & haies bocagères découpant les parcelles rurales
   * - 3 à 4 épaves blindées/pickups en feu avec panaches de fumée thermique actifs
   * - Postes défensifs en sacs de sable & barrières Jersey en bordure de couloirs routiers
   * - Poteaux électriques/télégraphiques alignés sur les bas-côtés (ombres portées rasantes)
   */
  addDeathFromAboveBattlefieldProps(biomeId = 'sahel') {
    const rng = createRng(`dfa_mw2_${biomeId}`);

    // 1. Murets de champs en pierre / latérite + haies bocagères (2 draw calls au total !)
    const wallBoxes = [];
    const hedgePositions = [];
    const targetWalls = biomeId === 'dakar' ? 16 : 30;
    let placedWalls = 0;

    for (let attempt = 0; attempt < 260 && placedWalls < targetWalls; attempt++) {
      const ang = rng() * Math.PI * 2;
      const dist = 105 + rng() * 290;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const horiz = rng() > 0.5;
      const len = 18 + rng() * 22;
      const h = 1.65 + rng() * 0.75;

      // Vérifie les deux extrémités + le centre pour ne jamais couper une route ni un bâtiment
      const ex1 = horiz ? cx - len * 0.45 : cx;
      const ez1 = horiz ? cz : cz - len * 0.45;
      const ex2 = horiz ? cx + len * 0.45 : cx;
      const ez2 = horiz ? cz : cz + len * 0.45;
      if (
        !this.isClearForBattlefieldProp(cx, cz, 14) ||
        !this.isClearForBattlefieldProp(ex1, ez1, 12) ||
        !this.isClearForBattlefieldProp(ex2, ez2, 12)
      ) {
        continue;
      }

      const groundY = this.getTerrainHeight(cx, cz);
      if (groundY > 2.2) continue;

      if (horiz) {
        wallBoxes.push([cx, h * 0.5, cz, len, h, 1.05]);
      } else {
        wallBoxes.push([cx, h * 0.5, cz, 1.05, h, len]);
      }

      // 45% des murets forment un angle en L (enclos rural réaliste vu du ciel)
      if (rng() < 0.45) {
        const subLen = 10 + rng() * 12;
        const sx = horiz ? cx + len * 0.5 - 0.5 : cx + subLen * 0.5;
        const sz = horiz ? cz + subLen * 0.5 : cz + len * 0.5 - 0.5;
        if (this.isClearForBattlefieldProp(sx, sz, 11)) {
          if (horiz) wallBoxes.push([sx, h * 0.5, sz, 1.05, h, subLen]);
          else wallBoxes.push([sx, h * 0.5, sz, subLen, h, 1.05]);
        }
      }

      // Haies & buissons longeant les murets ruraux
      const bushCount = Math.floor(len / 7);
      for (let b = 0; b < bushCount; b++) {
        const frac = -0.45 + (b / Math.max(1, bushCount - 1)) * 0.9;
        const bx = horiz ? cx + frac * len : cx + (rng() > 0.5 ? 1.5 : -1.5);
        const bz = horiz ? cz + (rng() > 0.5 ? 1.5 : -1.5) : cz + frac * len;
        hedgePositions.push({ x: bx, z: bz, s: 1.5 + rng() * 1.4 });
      }
      placedWalls++;
    }

    if (wallBoxes.length > 0) {
      const wallDayColor =
        biomeId === 'casamance' ? 0x8e7c64 : biomeId === 'ferlo' ? 0xb8966e : 0x9c8c76;
      const wallMesh = new THREE.Mesh(
        buildMergedBoxesGeometry(wallBoxes),
        this.makeDualMaterial(0.36, wallDayColor, { roughness: 0.9, metalness: 0.04 })
      );
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      this.group.add(wallMesh);
    }

    if (hedgePositions.length > 0) {
      const hedgeColor =
        biomeId === 'casamance' ? 0x2d5a28 : biomeId === 'ferlo' ? 0x626c38 : 0x3e6232;
      const hedgeMat = this.makeDualMaterial(0.27, hedgeColor, { roughness: 0.92, metalness: 0.02 });
      const hedgeInst = new THREE.InstancedMesh(this.geoDodec, hedgeMat, hedgePositions.length);
      const dummy = this._dummy;
      for (let i = 0; i < hedgePositions.length; i++) {
        const hp = hedgePositions[i];
        dummy.position.set(hp.x, hp.s * 0.65, hp.z);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.set(hp.s * 1.15, hp.s * 0.85, hp.s * 1.15);
        dummy.updateMatrix();
        hedgeInst.setMatrixAt(i, dummy.matrix);
      }
      hedgeInst.instanceMatrix.needsUpdate = true;
      hedgeInst.castShadow = true;
      hedgeInst.receiveShadow = true;
      this.group.add(hedgeInst);
    }

    // 2. Postes défensifs en sacs de sable & barrières Jersey hors chaussée (1 draw call !)
    const sandbagBoxes = [];
    const bunkerAngles = [0.42, 1.98, 3.55, 5.12];
    for (const ang of bunkerAngles) {
      const dist = 56 + rng() * 14;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      if (!this.isClearForBattlefieldProp(bx, bz, 8)) continue;
      // U-shape de sacs de sable (retranchement de tir)
      sandbagBoxes.push(
        [bx, 0.72, bz - 2.2, 6.2, 1.45, 1.15],
        [bx - 2.6, 0.72, bz, 1.15, 1.45, 4.4],
        [bx + 2.6, 0.72, bz, 1.15, 1.45, 4.4]
      );
    }

    // Barrières Jersey de contrôle en bordure (hors voie de roulement)
    const roads = this.radarFeatures?.roads || [];
    const poleBoxes = [];
    for (const r of roads) {
      if (r.x1 === undefined || r.z1 === undefined) continue;
      const dx = r.x2 - r.x1;
      const dz = r.z2 - r.z1;
      const len = Math.hypot(dx, dz);
      if (len < 90) continue;
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;
      const shoulder = (r.width || 16) * 0.5 + 4.8;

      // Poteaux électriques espacés de 56u le long du bas-côté
      for (let d = 58; d < len - 58; d += 56) {
        const px = r.x1 + ux * d + nx * shoulder;
        const pz = r.z1 + uz * d + nz * shoulder;
        if (Math.hypot(px, pz) < 58 || Math.hypot(px, pz) > 440) continue;
        if (this.isPointBlocked(px, pz, 5.5)) continue;
        // Ne pas poser sur un pont ou près d'un autre axe routier perpendiculaire
        let tooCloseToOtherRoad = false;
        for (const r2 of roads) {
          if (r2 === r || r2.x1 === undefined) continue;
          const d2x = r2.x2 - r2.x1;
          const d2z = r2.z2 - r2.z1;
          const l2 = d2x * d2x + d2z * d2z || 1;
          const t2 = Math.max(0, Math.min(1, ((px - r2.x1) * d2x + (pz - r2.z1) * d2z) / l2));
          if (Math.hypot(px - (r2.x1 + d2x * t2), pz - (r2.z1 + d2z * t2)) < (r2.width || 16) * 0.5 + 5) {
            tooCloseToOtherRoad = true;
            break;
          }
        }
        if (tooCloseToOtherRoad) continue;
        poleBoxes.push(
          [px, 5.2, pz, 0.45, 10.4, 0.45],
          [px, 9.6, pz, Math.abs(nx) > 0.5 ? 2.8 : 0.45, 0.35, Math.abs(nz) > 0.5 ? 2.8 : 0.45]
        );
      }

      // Paire de barrières béton Jersey sur l'accotement (poste de contrôle)
      for (const frac of [0.32, 0.68]) {
        const jx = r.x1 + ux * (len * frac) - nx * (shoulder + 1.2);
        const jz = r.z1 + uz * (len * frac) - nz * (shoulder + 1.2);
        if (Math.hypot(jx, jz) > 65 && !this.isPointBlocked(jx, jz, 5.0)) {
          sandbagBoxes.push([jx, 0.62, jz, Math.abs(ux) > 0.5 ? 4.8 : 1.1, 1.24, Math.abs(uz) > 0.5 ? 4.8 : 1.1]);
        }
      }
    }

    if (sandbagBoxes.length > 0) {
      const sbMesh = new THREE.Mesh(
        buildMergedBoxesGeometry(sandbagBoxes),
        this.makeDualMaterial(0.42, 0xbca986, { roughness: 0.88, metalness: 0.04 })
      );
      sbMesh.castShadow = true;
      sbMesh.receiveShadow = true;
      this.group.add(sbMesh);
    }

    if (poleBoxes.length > 0) {
      const poleMesh = new THREE.Mesh(
        buildMergedBoxesGeometry(poleBoxes),
        this.makeDualMaterial(0.38, 0x5c4a3a, { roughness: 0.82, metalness: 0.16 })
      );
      poleMesh.castShadow = true;
      this.group.add(poleMesh);
    }

    // 3. 3 à 4 épaves calcinées en feu sur la zone de combat (fumée thermique active dès T=0)
    let wrecksPlaced = 0;
    for (let attempt = 0; attempt < 90 && wrecksPlaced < 4; attempt++) {
      const ang = (wrecksPlaced * Math.PI * 0.5) + 0.35 + (rng() - 0.5) * 0.7;
      const dist = 95 + rng() * 175;
      const wx = Math.cos(ang) * dist;
      const wz = Math.sin(ang) * dist;
      if (!this.isClearForBattlefieldProp(wx, wz, 16)) continue;
      if (this.getTerrainHeight(wx, wz) > 1.8) continue;
      this.addBurningBattlefieldWreck(wx, wz, rng() * Math.PI * 2);
      wrecksPlaced++;
    }
  },
};
