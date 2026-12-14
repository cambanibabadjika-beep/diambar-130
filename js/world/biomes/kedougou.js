// SPECTRE-130 — Carte du biome kedougou (OP-02 & Survie : Contreforts Rocheux de Kédougou / Pays Bassari)
export const kedougouBiome = {
  buildKedougouMap() {
    this.addRoadSegment(-620, 0, 620, 0, 15, 0.34, true);
    this.addRoadSegment(0, -620, 0, 620, 15, 0.34, true);
    this.addRoadSegment(-380, 175, 390, 175, 10.5, 0.29, false);
    this.addRoadSegment(-350, -168, 295, -168, 10.5, 0.29, false);
    this.addRoadSegment(-172, -370, -172, 175, 10.5, 0.29, false);
    this.addRoadSegment(270, 0, 270, 355, 10, 0.29, false);

    this.addRoundabout(0, -168, 14);
    this.addRoundabout(0, 175, 14);
    this.addRoundabout(-172, 0, 13);

    const b0 = this.getRiverCenterX(0, 162);
    const bN = this.getRiverCenterX(-168, 162);
    const bS = this.getRiverCenterX(175, 162);

    this.roadRoutes = {
      N: [
        [{ x: 0, z: -360 }, { x: 0, z: -235 }, { x: 0, z: -189 }, { x: 14, z: -168 }, { x: 0, z: -147 }, { x: 0, z: -56 }],
        [{ x: -172, z: -355 }, { x: -172, z: -168 }, { x: -172, z: -65 }, { x: -158, z: 0 }, { x: -56, z: 0 }],
      ],
      S: [
        [{ x: 0, z: 360 }, { x: 0, z: 245 }, { x: 0, z: 196 }, { x: -14, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
        [{ x: 270, z: 345 }, { x: 270, z: 175 }, { x: bS + 34, z: 175 }, { x: bS - 34, z: 175 }, { x: 16, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
      E: [
        [{ x: 375, z: 0 }, { x: b0 + 36, z: 0 }, { x: b0 - 36, z: 0 }, { x: 56, z: 0 }],
        [{ x: 285, z: -168 }, { x: bN + 36, z: -168 }, { x: bN - 36, z: -168 }, { x: 15, z: -168 }, { x: 0, z: -147 }, { x: 0, z: -56 }],
        [{ x: 360, z: 175 }, { x: bS + 36, z: 175 }, { x: bS - 36, z: 175 }, { x: 15, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
      W: [
        [{ x: -365, z: 0 }, { x: -218, z: 0 }, { x: -192, z: 0 }, { x: -172, z: 14 }, { x: -152, z: 0 }, { x: -56, z: 0 }],
        [{ x: -365, z: 175 }, { x: -160, z: 175 }, { x: -16, z: 175 }, { x: 0, z: 154 }, { x: 0, z: 56 }],
      ],
    };

    this.addMeanderingRiver(162, [0, 175, -168]);
    // Base aérienne au Nord-Est (complètement dégagée de la route Est z=0 !)
    this.addAirbaseComplex(328, -205);
    this.addOilRefinery(145, 298);
    // Gare ferroviaire entre z=0 et z=175 + 3 passages à niveau réalistes !
    this.addRailwayYardWithTrain(-278, 72);
    this.addRailwayCrossing(-278, 0, 15);
    this.addRailwayCrossing(-278, 175, 11);
    this.addRailwayCrossing(-278, -168, 11);

    this.addUrbanQuarter(-172, -168, { label: 'KÉDOUGOU' });
    this.addRadomeListeningStation(210, -295);
    this.addIndustrialSiloComplex(68, -285);
    this.addPowerlineCorridor(-440, -320, 340, -305, 10);
    this.addWindFarm([[-165, 485], [-95, 505], [65, 510], [135, 495], [235, 485]]);

    this.addFarmsteadHamlet(-155, 255);
    this.addFarmsteadHamlet(335, 265);
    this.addFarmsteadHamlet(-355, -102);
    this.addCenterPivotField(-355, 248, 34);
    this.addCenterPivotField(365, 102, 32);
    this.addHilltopRelayOutpost(-420, -445);

    this.addCheckpoint(0, -68, 0);
    this.addCheckpoint(0, 68, Math.PI);
    this.addCheckpoint(-68, 0, Math.PI / 2);
    this.addCheckpoint(68, 0, -Math.PI / 2);

    this.addFortifiedSenegalFOB('POSTE', 'ochre');

    this.addShippingContainers(-232, 118, 0.15, 6);
    this.addShippingContainers(-212, 136, 1.57, 6);

    const extraBuildings = [
      [74, -84, 16, 10, 12, true], [98, -62, 13, 8, 11, false], [66, -128, 15, 9, 12, true],
      [-94, 78, 17, 9, 13, true], [-68, 104, 14, 8, 11, false], [-132, 116, 16, 9, 12, true],
      [-136, 56, 18, 10, 14, true], [-132, 232, 17, 9, 13, true],
      [74, 86, 15, 9, 12, true], [98, 108, 13, 8, 11, false], [68, 224, 16, 10, 13, true],
      [212, 62, 16, 9, 13, true], [218, 108, 15, 8, 12, false],
      [-335, -38, 18, 10, 14, true], [-48, -298, 16, 9, 13, true], [52, 298, 16, 9, 13, true],
    ];
    extraBuildings.forEach(([bx, bz, bw, bh, bd, court], i) => {
      this.addDestructibleBuilding(bx, bz, bw, bh, bd, court, this.pickBuildingStyle(i));
    });

    this.addFuelDepot(-102, -22);
    this.addFuelDepot(82, -22);
    this.addFuelDepot(-24, 108);
    this.addFuelDepot(24, -112);
    this.addFuelDepot(-132, -222);

    return {
      trafficLoops: [
        [{ x: -340, z: 175 }, { x: -16, z: 175 }, { x: 16, z: 175 }, { x: bS - 32, z: 175 }, { x: bS + 32, z: 175 }, { x: 345, z: 175 }],
        [{ x: -320, z: -168 }, { x: -16, z: -168 }, { x: 16, z: -168 }, { x: bN - 32, z: -168 }, { x: bN + 32, z: -168 }, { x: 280, z: -168 }],
      ],
      herdSpots: [[-155, 290], [335, 300], [-355, 210], [365, 62]],
      civSpots: [[-146, -194], [-198, -194], [-172, -168], [-108, -102]],
    };
  },
};
