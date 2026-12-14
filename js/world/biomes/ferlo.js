// SPECTRE-130 — Carte du biome ferlo (OP-04 : Désert Sahélien, Dunes Dorées & Oasis du Ferlo)
export const ferloBiome = {
  buildFerloMap() {
    this.addRoadSegment(-620, 0, 620, 0, 15, 0.34, true);
    this.addRoadSegment(0, -620, 0, 620, 15, 0.34, true);
    this.addRoadSegment(-380, 175, 390, 175, 10.5, 0.29, false);
    this.addRoadSegment(-350, -175, 300, -175, 10.5, 0.29, false);
    this.addRoadSegment(-172, -370, -172, 175, 10.5, 0.29, false);
    this.addRoadSegment(275, 0, 275, 355, 10, 0.29, false);

    this.addRoundabout(0, -175, 14);
    this.addRoundabout(0, 175, 14);
    this.addRoundabout(-172, 0, 13);

    this.roadRoutes = {
      N: [
        [{ x: 0, z: -365 }, { x: 0, z: -196 }, { x: 14, z: -175 }, { x: 0, z: -154 }, { x: 0, z: -56 }],
        [{ x: -172, z: -355 }, { x: -172, z: -175 }, { x: -172, z: -65 }, { x: -158, z: 0 }, { x: -56, z: 0 }],
      ],
      S: [
        [{ x: 0, z: 365 }, { x: 0, z: 196 }, { x: -14, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
        [{ x: 275, z: 345 }, { x: 275, z: 175 }, { x: 16, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
      E: [
        [{ x: 375, z: 0 }, { x: 195, z: 0 }, { x: 56, z: 0 }],
        [{ x: 290, z: -175 }, { x: 15, z: -175 }, { x: 0, z: -154 }, { x: 0, z: -56 }],
        [{ x: 355, z: 175 }, { x: 15, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
      W: [
        [{ x: -365, z: 0 }, { x: -192, z: 0 }, { x: -172, z: 14 }, { x: -152, z: 0 }, { x: -56, z: 0 }],
        [{ x: -355, z: 175 }, { x: -16, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
    };

    // Deux superbes Oasis bleues bordées de palmiers + campement nomade dans les dunes du Ferlo !
    this.addOasis(212, -92, 36);
    this.addOasisCamp(162, -48);
    this.addOasis(-205, 258, 24);

    // Base aérienne au Nord-Est (complètement dégagée de z=0) & Raffinerie au Sud
    this.addAirbaseComplex(332, -205);
    this.addOilRefinery(145, 298);
    this.addRailwayYardWithTrain(-285, 72);
    this.addRailwayCrossing(-285, 0, 15);
    this.addRailwayCrossing(-285, 175, 11);
    this.addRailwayCrossing(-285, -175, 11);

    this.addUrbanQuarter(-172, -175, { label: 'LINGUÈRE' });
    this.addRadomeListeningStation(205, -295);
    this.addSolarFarm(86, -245);
    this.addSolarFarm(-86, 255);
    this.addPowerlineCorridor(-420, -320, 340, -305, 10);
    this.addWindFarm([[-185, 475], [-95, 495], [45, 505], [145, 490], [245, 475]]);
    this.addFarmsteadHamlet(342, 265);
    this.addHilltopRelayOutpost(-420, -445);

    this.addCheckpoint(0, -68, 0);
    this.addCheckpoint(0, 68, Math.PI);
    this.addCheckpoint(-68, 0, Math.PI / 2);
    this.addCheckpoint(68, 0, -Math.PI / 2);

    this.addFortifiedSenegalFOB('PC FERLO', 'ochre');

    const desertBlocks = [
      [78, -68, 16, 9, 12, true], [74, 86, 15, 9, 12, true],
      [-94, 78, 17, 9, 13, true], [-68, 114, 14, 8, 11, false],
      [-136, 112, 16, 9, 12, true], [-136, 56, 18, 9, 14, true],
      [212, 74, 16, 9, 13, true], [218, 118, 15, 8, 12, false],
      [-338, -38, 18, 9, 14, true], [-52, -298, 16, 9, 13, true], [52, 298, 16, 9, 13, true],
    ];
    desertBlocks.forEach(([bx, bz, bw, bh, bd, court]) => {
      this.addDestructibleBuilding(bx, bz, bw, bh, bd, court, 'ochre');
    });

    this.addFuelDepot(-102, -22);
    this.addFuelDepot(82, -22);
    this.addFuelDepot(-24, 108);
    this.addFuelDepot(24, -112);

    return {
      trafficLoops: [
        [{ x: -340, z: 175 }, { x: -16, z: 175 }, { x: 16, z: 175 }, { x: 345, z: 175 }],
        [{ x: -320, z: -175 }, { x: -16, z: -175 }, { x: 16, z: -175 }, { x: 280, z: -175 }],
      ],
      herdSpots: [[212, -32], [160, -96], [-205, 212], [342, 300]],
      civSpots: [[-146, -201], [-198, -201], [162, -34]],
    };
  },
};
