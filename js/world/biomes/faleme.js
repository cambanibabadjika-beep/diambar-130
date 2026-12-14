// SPECTRE-130 — Carte du biome faleme (OP-01 : Vallée Minière & Fluviale de la Falémé)
import * as THREE from '../../../assets/vendor/three.module.js';

export const falemeBiome = {
  buildFalemeMap() {
    const bMidX = this.getRiverCenterX(-14, 158);
    const bSouthX = this.getRiverCenterX(185, 158);

    this.convoyWaypoints = [
      new THREE.Vector3(-385, 0, 130),
      new THREE.Vector3(-270, 0, 88),
      new THREE.Vector3(-150, 0, 32),
      new THREE.Vector3(-35, 0, -45),
      new THREE.Vector3(82, 0, -45),
      new THREE.Vector3(bMidX - 36, 0, -14),
      new THREE.Vector3(bMidX + 36, 0, -14),
      new THREE.Vector3(268, 0, 12),
      new THREE.Vector3(350, 0, -34),
    ];
    this.radarFeatures.lzPos = { x: 350, z: -34 };
    this.radarFeatures.labels.push({ x: 350, z: -64, text: 'EXTR.' });

    for (let i = 0; i < this.convoyWaypoints.length - 1; i++) {
      const a = this.convoyWaypoints[i];
      const b = this.convoyWaypoints[i + 1];
      this.addRoadSegment(a.x, a.z, b.x, b.z, 15, 0.34, i % 2 === 0);
    }

    // Axes d'embuscade asphaltés 100 % dégagés de tout bâtiment
    this.addRoadSegment(-212, -360, -212, -52, 10.5, 0.29, false);
    this.addRoadSegment(-212, -52, -150, 32, 10.5, 0.29, false);
    this.addRoadSegment(68, 360, 82, -45, 10.5, 0.29, false);
    this.addRoadSegment(268, -350, 268, 12, 10.5, 0.29, false);
    this.addRoadSegment(20, 185, 310, 185, 10, 0.28, false);

    this.roadRoutes = {
      N: [
        [{ x: -212, z: -340 }, { x: -212, z: -150 }, { x: -212, z: -52 }, { x: -150, z: 32 }, { x: -35, z: -45 }],
        [{ x: 268, z: -330 }, { x: 268, z: -160 }, { x: 268, z: 12 }, { x: bMidX + 36, z: -14 }, { x: bMidX - 36, z: -14 }, { x: 82, z: -45 }],
      ],
      S: [
        [{ x: 69, z: 340 }, { x: 74, z: 185 }, { x: 78, z: 45 }, { x: 82, z: -45 }, { x: -35, z: -45 }],
        [{ x: 295, z: 185 }, { x: bSouthX + 34, z: 185 }, { x: bSouthX - 34, z: 185 }, { x: 74, z: 185 }, { x: 82, z: -45 }],
      ],
      E: [
        [{ x: 345, z: -34 }, { x: 268, z: 12 }, { x: bMidX + 36, z: -14 }, { x: bMidX - 36, z: -14 }, { x: 82, z: -45 }, { x: -35, z: -45 }],
      ],
      W: [
        [{ x: -380, z: 128 }, { x: -270, z: 88 }, { x: -150, z: 32 }, { x: -35, z: -45 }, { x: 82, z: -45 }],
      ],
    };

    this.addMeanderingRiver(158, [-14, 185, -190]);
    this.addRailwayYardWithTrain(-298, -88);
    this.addRailwayCrossing(-298, 98, 15);
    this.addAirbaseComplex(385, -24);
    this.addUrbanQuarter(-82, -182, { label: 'SARAYA' });
    this.addOilRefinery(145, 270);
    this.addRadomeListeningStation(196, -248);
    this.addQuarryTerrace(-28, 260);
    this.addPowerlineCorridor(-410, -245, 360, -220, 9);
    this.addWindFarm([[-215, 475], [-135, 495], [-55, 505], [65, 490]]);
    this.addFarmsteadHamlet(-135, 235);
    this.addFarmsteadHamlet(292, 128);
    this.addCenterPivotField(-348, 235, 32);
    this.addCenterPivotField(295, 255, 32);
    this.addHilltopRelayOutpost(-415, -430);

    const zone = new THREE.Mesh(new THREE.RingGeometry(15, 18.5, 24), this.makeDualMaterial(0.86, 0x38d876));
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(350, 0.12, -34);
    this.group.add(zone);
    this.addFriendlyStrobe(338, 4.8, -46);
    this.addFriendlyStrobe(362, 4.8, -22);
    this.addSenegalFlagpole(354, -56, 16);
    this.addMilitaryTent(346, -72, Math.PI / 2, true);
    this.addMilitaryTent(346, -88, Math.PI / 2, false);

    // Checkpoints orientés parallèlement à la chaussée (guérite bien en dehors de l'asphalte !)
    this.addCheckpoint(-208, 60, Math.PI / 2 + 0.35);
    this.addCheckpoint(26, -45, Math.PI / 2);
    this.addCheckpoint(302, -8, Math.PI / 2 - 0.45);
    this.addFireBarrel(-42, -68);
    this.addFireBarrel(118, -32);

    const ambushHouses = [
      [-328, 162, 15, 9, 12, true], [-238, 16, 16, 9, 12, true], [-186, 134, 15, 9, 11, true],
      [-32, 46, 15, 8, 12, false], [32, 36, 15, 8, 12, true], [114, -124, 16, 9, 12, true],
      [210, 74, 16, 9, 12, true], [208, -94, 15, 9, 12, false], [312, 76, 16, 9, 12, true],
      [308, -102, 15, 8, 11, false], [-345, 32, 15, 8, 12, false], [14, 142, 15, 8, 12, true],
    ];
    ambushHouses.forEach(([bx, bz, bw, bh, bd, court], i) => {
      this.addDestructibleBuilding(bx, bz, bw, bh, bd, court, this.pickBuildingStyle(i));
    });

    this.addFuelDepot(-58, -76);
    this.addFuelDepot(48, 8);
    this.addFuelDepot(222, -48);
    this.addFuelDepot(-212, 108);

    return {
      trafficLoops: [
        [{ x: -212, z: -310 }, { x: -212, z: -52 }, { x: -150, z: 32 }, { x: -35, z: -45 }, { x: 82, z: -45 }, { x: 74, z: 185 }, { x: 69, z: 310 }],
        [{ x: 268, z: -310 }, { x: 268, z: 12 }, { x: bMidX + 34, z: -14 }, { x: bMidX - 34, z: -14 }, { x: 82, z: -45 }],
      ],
      herdSpots: [[-135, 275], [292, 165], [-348, 200], [295, 215]],
      civSpots: [[-56, -208], [-108, -208], [-82, -182]],
    };
  },
};
