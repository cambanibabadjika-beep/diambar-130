// SPECTRE-130 — Carte du biome casamance (OP-03 : Forêt Tropicale Verte, Palmiers, Mangroves & LZ Bignona)
import * as THREE from '../../../assets/vendor/three.module.js';
import { buildMergedBoxesGeometry } from '../materials.js';

export const casamanceBiome = {
  buildCasamanceMap() {
    this.radarFeatures.lzPos = { x: 0, z: 0 };
    this.radarFeatures.labels.push({ x: 0, z: -34, text: 'LZ' });

    // Réseau routier tropical 100 % dégagé (axes propres sans couper ni la gare ni les maisons !)
    this.addRoadSegment(-540, 0, 540, 0, 14, 0.32, true);
    this.addRoadSegment(0, -540, 0, 540, 14, 0.32, false);
    this.addRoadSegment(-178, -365, -178, 195, 10.5, 0.29, false);
    this.addRoadSegment(-340, -185, 360, -185, 10, 0.28, false);
    this.addRoadSegment(-240, 195, 360, 195, 10, 0.28, false);
    this.addRoadSegment(145, 0, 145, 355, 10, 0.28, false);

    const b0X = this.getRiverCenterX(0, 248);
    const bNX = this.getRiverCenterX(-185, 248);
    const bSX = this.getRiverCenterX(195, 248);

    this.roadRoutes = {
      N: [
        [{ x: 0, z: -355 }, { x: 0, z: -185 }, { x: 0, z: -44 }],
        [{ x: -178, z: -355 }, { x: -178, z: -185 }, { x: -178, z: 0 }, { x: -44, z: 0 }],
      ],
      S: [
        [{ x: 0, z: 355 }, { x: 0, z: 195 }, { x: 0, z: 44 }],
        [{ x: 145, z: 345 }, { x: 145, z: 195 }, { x: 145, z: 0 }, { x: 44, z: 0 }],
      ],
      E: [
        [{ x: 365, z: 0 }, { x: b0X + 42, z: 0 }, { x: b0X - 42, z: 0 }, { x: 44, z: 0 }],
        [{ x: 350, z: -185 }, { x: bNX + 42, z: -185 }, { x: bNX - 42, z: -185 }, { x: 0, z: -185 }, { x: 0, z: -44 }],
        [{ x: 350, z: 195 }, { x: bSX + 42, z: 195 }, { x: bSX - 42, z: 195 }, { x: 0, z: 195 }, { x: 0, z: 44 }],
      ],
      W: [
        [{ x: -365, z: 0 }, { x: -178, z: 0 }, { x: -44, z: 0 }],
        [{ x: -330, z: -185 }, { x: -178, z: -185 }, { x: -178, z: 0 }, { x: -44, z: 0 }],
      ],
    };

    // Large fleuve Casamance tropical avec îlots de mangroves & pirogues colorées !
    this.addMeanderingRiver(248, [0, 195, -185], { tropical: true, withDam: true });

    // Gare ferroviaire décalée au Sud (z = 110, totalement dégagée de la route Ouest z = 0 !) + passages à niveau
    this.addRailwayYardWithTrain(-285, 110);
    this.addRailwayCrossing(-285, 0, 14);
    this.addRailwayCrossing(-285, -185, 10);

    this.addUrbanQuarter(-178, -185, { label: 'BIGNONA' });
    this.addOilRefinery(68, 318);
    this.addRadomeListeningStation(165, -268);
    this.addIndustrialSiloComplex(-175, 295);
    this.addPowerlineCorridor(-390, 325, 340, 315, 9);
    this.addFarmsteadHamlet(-72, 265);
    this.addFarmsteadHamlet(75, -262);
    this.addCenterPivotField(-365, 240, 32);
    this.addCenterPivotField(345, 115, 32);

    // Clairière LZ des Parachutistes Sénégalais
    const lzPad = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.25, 28), this.matConcrete);
    lzPad.position.set(0, 0.12, 0);
    lzPad.receiveShadow = true;
    const lzRing = new THREE.Mesh(new THREE.RingGeometry(19.5, 22, 28), this.makeDualMaterial(0.84, 0xf2d248));
    lzRing.rotation.x = -Math.PI / 2;
    lzRing.position.set(0, 0.3, 0);
    this.group.add(lzPad, lzRing);
    this.addWindSock(27, -14);
    this.addSenegalFlagpole(-22, -20, 14);

    for (const [sx, sz] of [[-17, -17], [17, -17], [-17, 17], [17, 17]]) {
      this.addFriendlyStrobe(sx, 2.5, sz);
      this.addFireBarrel(sx * 1.55, sz * 1.55);
    }

    const lzWallBoxes = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.35;
      lzWallBoxes.push([Math.cos(ang) * 18.0, 1.15, Math.sin(ang) * 18.0, 6.0, 2.3, 2.2]);
    }
    const lzWalls = new THREE.Mesh(buildMergedBoxesGeometry(lzWallBoxes), this.matConcrete);
    lzWalls.castShadow = true;
    this.group.add(lzWalls);

    this.addDownedAircraftWreck(-48, 34);

    const village = [
      [-132, -38, 16, 9, 13, true], [110, -38, 16, 9, 13, true],
      [-42, -138, 15, 8, 12, true], [46, 142, 15, 8, 12, true],
      [-132, 132, 15, 9, 12, true], [108, -132, 15, 9, 12, false],
      [-225, 42, 16, 9, 13, true], [182, 52, 16, 9, 13, true],
      [-58, -268, 16, 9, 12, false], [58, 252, 16, 9, 12, true],
    ];
    village.forEach(([bx, bz, bw, bh, bd, court]) => {
      this.addDestructibleBuilding(bx, bz, bw, bh, bd, court, 'terracotta');
    });
    this.addShippingContainers(-42, -96, 0.4, 4);
    this.addShippingContainers(46, 98, -0.3, 4);
    this.addFuelDepot(-72, -52);
    this.addFuelDepot(74, 58);
    this.addFuelDepot(-142, 34);

    return {
      trafficLoops: [
        [{ x: -330, z: 0 }, { x: -178, z: 0 }, { x: -178, z: -185 }, { x: 0, z: -185 }, { x: bNX - 32, z: -185 }],
        [{ x: -178, z: 195 }, { x: 0, z: 195 }, { x: 145, z: 195 }, { x: 145, z: 0 }],
      ],
      herdSpots: [[-72, 295], [75, -295], [-365, 200], [345, 155]],
      civSpots: [[-152, -211], [-204, -211], [-178, -185]],
    };
  },
};
