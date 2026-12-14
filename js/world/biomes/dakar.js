// SPECTRE-130 — Carte du biome dakar (OP-05 : Côte Atlantique, Port Maritime & Métropole Dakar)
export const dakarBiome = {
  buildDakarMap() {
    // 1. Océan Atlantique animé à l'Ouest + Plage + Parasols + Phare + Port Maritime & Navire Cargo !
    this.addAtlanticOcean(-242);
    this.addMaritimePort(-242, 115);
    this.addBeachCabanas(-242);

    // 2. Boulevard de la Corniche Atlantique + grands axes urbains 100 % dégagés
    this.addRoadSegment(-194, -560, -194, 560, 15, 0.35, true);
    this.addRoadSegment(-194, 0, 560, 0, 15, 0.34, true);
    this.addRoadSegment(0, -560, 0, 560, 15, 0.34, true);
    this.addRoadSegment(-194, -175, 295, -175, 11, 0.31, false);
    this.addRoadSegment(-194, 175, 360, 175, 11, 0.31, false);
    this.addRoadSegment(172, 0, 172, 360, 10.5, 0.30, false);

    this.addRoundabout(0, -175, 14);
    this.addRoundabout(0, 175, 14);
    this.addRoundabout(-194, 0, 14);
    this.addRoundabout(-194, -175, 12);
    this.addRoundabout(-194, 175, 12);
    this.radarFeatures.labels.push({ x: -194, z: -86, text: 'CORNICHE' });

    // Routes d'approche 100% terre ferme (contournent proprement chaque rond-point de la Corniche !)
    this.roadRoutes = {
      N: [
        [{ x: 0, z: -365 }, { x: 0, z: -196 }, { x: 14, z: -175 }, { x: 0, z: -154 }, { x: 0, z: -56 }],
        [{ x: -194, z: -355 }, { x: -194, z: -194 }, { x: -180, z: -175 }, { x: -16, z: -175 }, { x: 0, z: -154 }, { x: 0, z: -56 }],
      ],
      S: [
        [{ x: 0, z: 365 }, { x: 0, z: 196 }, { x: -14, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
        [{ x: 172, z: 350 }, { x: 172, z: 175 }, { x: 16, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
      E: [
        [{ x: 375, z: 0 }, { x: 190, z: 0 }, { x: 56, z: 0 }],
        [{ x: 285, z: -175 }, { x: 16, z: -175 }, { x: 0, z: -154 }, { x: 0, z: -56 }],
        [{ x: 345, z: 175 }, { x: 16, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
      W: [
        [{ x: -194, z: -340 }, { x: -194, z: -194 }, { x: -180, z: -175 }, { x: -194, z: -156 }, { x: -194, z: -18 }, { x: -176, z: 0 }, { x: -56, z: 0 }],
        [{ x: -194, z: 340 }, { x: -194, z: 194 }, { x: -180, z: 175 }, { x: -194, z: 156 }, { x: -194, z: 18 }, { x: -176, z: 0 }, { x: -56, z: 0 }],
      ],
    };

    // 3. Infrastructures côtières & métropolitaines de Dakar (piste aérienne au NE, raffinerie au SE)
    this.addAirbaseComplex(328, -205);
    this.addOilRefinery(282, 295);
    this.addUrbanQuarter(-95, -285, { label: 'DAKAR', dakarStyle: true });
    this.addRadomeListeningStation(205, -295);
    this.addIndustrialSiloComplex(108, -278);
    this.addPowerlineCorridor(-170, -395, 360, -355, 9);
    this.addWindFarm([[55, 495], [145, 490], [235, 480], [315, 470]]);
    this.addFootballPitch(-96, 268);
    this.addSchoolDispensary(96, 268);

    this.addCheckpoint(0, -68, 0);
    this.addCheckpoint(0, 68, Math.PI);
    this.addCheckpoint(-68, 0, Math.PI / 2);
    this.addCheckpoint(68, 0, -Math.PI / 2);

    // 4. QG Interarmées EMGA Dakar au centre (0, 0)
    this.addFortifiedSenegalFOB('QG EMGA', 'dakar');

    // 5. Skyline Dakar (tours modernes blanches & ocres dégagées des routes et des 4 bunkers OP-05)
    const dakarTowers = [
      [-156, -42, 18, 22, 15, false], [-156, -82, 16, 17, 14, false],
      [-156, 44, 18, 20, 15, false], [-156, 86, 16, 15, 14, false],
      [-86, -68, 16, 18, 14, false], [-82, 72, 16, 16, 14, false],
      [78, -68, 17, 19, 14, false], [82, 74, 17, 17, 14, false],
      [216, -82, 18, 15, 14, false], [216, 86, 16, 14, 13, false],
      [-74, 136, 16, 13, 13, false], [74, -134, 16, 14, 13, false],
      [-152, 232, 18, 18, 14, false], [-152, -228, 18, 20, 14, false],
      [68, 224, 16, 14, 13, false], [218, -132, 16, 13, 13, false],
    ];
    dakarTowers.forEach(([bx, bz, bw, bh, bd, court], i) => {
      this.addDestructibleBuilding(bx, bz, bw, bh, bd, court, i % 3 === 2 ? 'terracotta' : 'dakar');
    });

    this.addFuelDepot(-102, -22);
    this.addFuelDepot(82, -22);
    this.addFuelDepot(-24, 108);
    this.addFuelDepot(24, -112);

    return {
      trafficLoops: [
        [{ x: -194, z: -340 }, { x: -194, z: -194 }, { x: -180, z: -175 }, { x: -194, z: -156 }, { x: -194, z: -18 }, { x: -180, z: 0 }, { x: -194, z: 18 }, { x: -194, z: 156 }, { x: -180, z: 175 }, { x: -194, z: 194 }, { x: -194, z: 340 }],
        [{ x: -176, z: -175 }, { x: -16, z: -175 }, { x: 16, z: -175 }, { x: 280, z: -175 }],
        [{ x: -176, z: 175 }, { x: -16, z: 175 }, { x: 16, z: 175 }, { x: 320, z: 175 }],
      ],
      herdSpots: [[180, 340]],
      civSpots: [[-180, -40], [-180, 40], [-69, -311], [-121, -311], [-96, 255]],
    };
  },
};
