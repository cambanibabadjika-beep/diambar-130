// SPECTRE-130 (DIAMBAR-130 · Forces Armées Sénégalaises) — Configuration globale v2.3
// Armements + Encyclopédie d'Armurerie, Systèmes, Ennemis, 8 Opérations longues scénarisées (Sénégal) & Médailles

/**
 * Échelle unique du théâtre — source de vérité pour le HUD, le GPS et la balistique.
 * 1 unité monde = 6,8 m. L'avion orbite à 385 u (2 618 m) et vole à 268 u (1 822 m ≈ 5 980 ft) :
 * la portée oblique de référence (visée au centre) vaut ~469 u, soit ~3 189 m.
 */
export const WORLD_SCALE = {
  metersPerUnit: 6.8,
  feetPerMeter: 3.28084,
  referenceSlantUnits: 469,
};

/** Portée oblique de référence en mètres (sert à afficher un temps de vol représentatif) */
export const REFERENCE_SLANT_M = WORLD_SCALE.referenceSlantUnits * WORLD_SCALE.metersPerUnit;

export const WEAPONS = {
  '25mm': {
    id: '25mm',
    key: '1',
    name: 'GAU-12/U Equalizer 25 mm',
    shortName: '25 MM',
    role: 'Mitrailleuse Gatling 5 tubes — Infanterie, RPG & Véhicules légers',
    fireRate: 13.5,
    damage: 30,
    splashRadius: 5.8,
    // Vitesse initiale réelle de l'obus HEI 25×137 mm (~1 030 m/s)
    muzzleVelocity: 1030,
    spread: 1.15,
    armorPen: 0.35,
    usesHeat: true,
    heatPerShot: 3.1,
    coolRate: 29,
    overheatCoolRate: 22,
    shakeFire: 0.16,
    shakeImpact: 0.11,
    tracerWidth: 0.38,
    reticleType: '25mm',
    friendlyFireExempt: true,
  },
  '30mm': {
    id: '30mm',
    key: '2',
    name: 'Canon Chaîne GAU-23/A Bushmaster II 30 mm',
    shortName: '30 MM',
    role: 'Canon perforant APHEI — Pick-ups, VCI, Batteries SAM & Infanterie groupée',
    fireRate: 3.8,
    damage: 76,
    splashRadius: 9.4,
    // Bushmaster II 30×173 mm APHEI : ~1 080 m/s en sortie de tube (très tendu !)
    muzzleVelocity: 1080,
    spread: 0.72,
    armorPen: 0.74,
    usesHeat: false,
    magazineSize: 24,
    reloadTime: 2.1,
    shakeFire: 0.34,
    shakeImpact: 0.42,
    tracerWidth: 0.62,
    reticleType: '30mm',
  },
  '40mm': {
    id: '40mm',
    key: '3',
    name: 'Canon Auto Bofors L/60 40 mm',
    shortName: '40 MM',
    role: 'Canon automatique — Blindés VCI, SAM, Grad & Petits groupes',
    fireRate: 2.35,
    damage: 115,
    splashRadius: 14.5,
    // Bofors L/60 40 mm : ~880 m/s en sortie de tube
    muzzleVelocity: 880,
    spread: 0.75,
    armorPen: 0.78,
    usesHeat: false,
    magazineSize: 5,
    reloadTime: 2.2,
    shakeFire: 0.52,
    shakeImpact: 0.72,
    tracerWidth: 0.82,
    reticleType: '40mm',
  },
  '105mm': {
    id: '105mm',
    key: '4',
    name: 'Obusier Lourd M102 105 mm',
    shortName: '105 MM',
    role: 'Artillerie lourde — Chars MBT, Bunkers & Colonnes compactes',
    fireRate: 0.5,
    damage: 420,
    splashRadius: 32.0,
    // M102 105 mm, charge max M1 HE : 494 m/s
    muzzleVelocity: 494,
    spread: 0.85,
    armorPen: 1.0,
    usesHeat: false,
    magazineSize: 1,
    reloadTime: 3.8,
    shakeFire: 1.35,
    shakeImpact: 2.65,
    tracerWidth: 1.48,
    reticleType: '105mm',
  },
  gbu39: {
    id: 'gbu39',
    key: '5',
    name: 'Bombe Planante Guidée GBU-39 SDB',
    shortName: 'GBU-39',
    role: 'Frappe stratégique AC-130J — Sous-munitions & onde thermobarique géante (46 m)',
    fireRate: 0.25,
    damage: 640,
    splashRadius: 46.0,
    // Largage guidé à ailes déployables : vol plané long avec sifflement distinctif
    muzzleVelocity: 415,
    spread: 0.55,
    armorPen: 1.0,
    usesHeat: false,
    magazineSize: 1,
    reloadTime: 8.5,
    shakeFire: 0.62,
    shakeImpact: 3.35,
    tracerWidth: 1.72,
    reticleType: 'gbu39',
  },
};

export const WEAPON_ORDER = ['25mm', '30mm', '40mm', '105mm', 'gbu39'];

/**
 * Manuel technique complet affiché dans l'Armurerie de l'Armée de l'Air du Sénégal
 */
export const WEAPON_ENCYCLOPEDIA = [
  {
    id: '25mm',
    keyHint: 'TOUCHE [1]',
    category: 'APPUI RAPPROCHÉ · HAUTE CADENCE',
    title: 'GAU-12/U Equalizer 25 mm (Gatling 5 tubes)',
    audioTest: '25mm',
    summary:
      'Canon rotatif à 5 tubes conçu pour le balayage chirurgical de l\'infanterie et des véhicules non blindés. Fonctionne sans chargeur mais chauffe rapidement : surveillez la jauge thermique pour éviter le blocage en surchauffe.',
    mechanics:
      'Vitesse initiale réelle de 1 030 m/s : l\'obus met ~3,1 s pour parcourir la portée type de 3 200 m (1,8 s au plus près de l\'avion, 5,4 s aux bords du théâtre). À 11,5 coups/s, un flux d\'obus arrive en continu : balayez la trajectoire de la cible et laissez le flux la rattraper. Faible rayon d\'éclats (3,4 m) : c\'est la SEULE arme sûre lorsque les ennemis approchent à moins de 25 m des troupes sénégalaises.',
    bestTargets:
      'Groupes d\'infanterie, tireurs RPG dissimulés, pick-ups armés rapides, camions de transport de troupes avant débarquement.',
    zoneDoctrine:
      'Quartier urbain Al-Qasr, ruelles, périmètre immédiat du Convoi Diambar et abords de la zone d\'extraction (LZ).',
    proTip:
      'Seule arme SANS TIR AMI : utilisez impérativement le 25 mm quand des ennemis collent nos soldats ou le convoi Diambar ! Tirez par rafales de 1 à 2 secondes pour éviter la surchauffe.',
  },
  {
    id: '30mm',
    keyHint: 'TOUCHE [2]',
    category: 'CANON CHAÎNE AC-130J · PERFORANT APHEI',
    title: 'GAU-23/A Bushmaster II 30 mm',
    audioTest: '30mm',
    summary:
      'Canon-chaîne de nouvelle génération embarqué sur l\'AC-130J Ghostrider. Tire des obus perforants-explosifs APHEI de 30×173 mm à très haute vitesse (1 080 m/s) avec un chargeur généreux de 24 coups.',
    mechanics:
      'Trajectoire ultra-tendue (temps de vol très court) et excellente pénétration blindage (74 %) : pulvérise pick-ups, VCI et batteries SAM en quelques coups précis. ATTENTION : ses éclats APHEI infligent des dégâts de tir ami — ne tirez pas sur les balises IR alliées !',
    bestTargets:
      'Pick-ups rapides, blindés légers VCI, camions de transport, batteries SAM mobiles et sections d\'infanterie à découvert.',
    zoneDoctrine:
      'Axes routiers rapides, ponts et poursuites de véhicules ennemis où le 40 mm est trop lent en cadence.',
    proTip:
      'Le 30 mm est le roi de la précision contre les cibles rapides. Maintenez la gâchette pour une rafale lourde rythmée, mais passez au 25 mm dès que l\'ennemi approche nos alliés !',
  },
  {
    id: '40mm',
    keyHint: 'TOUCHE [3]',
    category: 'POLYVALENT · ANTI-BLINDÉ LÉGER',
    title: 'Canon Automatique Bofors L/60 40 mm',
    audioTest: '40mm',
    summary:
      'L\'arme maîtresse de l\'interdiction de zone. Tire des obus explosifs à fragmentation par salves de 4 à 10 coups (selon chargeur) avec un excellent compromis entre pénétration blindage, zone d\'effet et cadence.',
    mechanics:
      'Vitesse initiale de 880 m/s : ~3,6 s de vol sur la portée type (2,1 à 6,3 s selon la distance) — l\'anticipation est indispensable sur cible mobile. Son onde d\'éclats (~11,5 m+) détruit en 2 à 3 coups les blindés légers VCI, batteries antiaériennes SAM et camions lance-roquettes Grad.',
    bestTargets:
      'Blindés légers VCI, batteries SAM, camions Grad MLRS, groupes d\'infanterie/RPG sur les ponts et pick-ups en colonne.',
    zoneDoctrine:
      'Ponts métalliques sur la rivière, routes principales de la vallée, carrefours giratoires et abords de la gare ferroviaire.',
    proTip:
      'Sur cible en mouvement, placez le cercle de visée exactement sur le repère vert d\'anticipation LEAD. Pensez à recharger manuellement avec [R] entre deux vagues.',
  },
  {
    id: '105mm',
    keyHint: 'TOUCHE [4]',
    category: 'ARTILLERIE LOURDE · DESTRUCTION DE ZONE',
    title: 'Obusier Lourd M102 105 mm',
    audioTest: '105mm',
    summary:
      'Pièce d\'artillerie de campagne de 105 mm montée sur affût stabilisé bâbord : la plus puissante arme jamais embarquée sur un aéronef. Chaque obus déclenche une onde de choc thermobarique dévastatrice et un flash FLIR AGC.',
    mechanics:
      'Tir coup par coup (rechargement 3,8 s de base) et temps de vol long : 494 m/s, soit ~6,5 s jusqu\'au centre du théâtre (3,7 s au plus près, 11,3 s aux bords). Un obus de 105 mm se pilote comme une frappe planifiée : visez là où la cible sera. Pénétration blindage maximale (100 %) et souffle géant (27 m+) capable d\'anéantir un char lourd, d\'effondrer des bunkers en béton et de déclencher des explosions secondaires en chaîne.',
    bestTargets:
      'Chars lourds MBT, Char de Commandement T-90M, bunkers fortifiés, dépôts de carburant [CARB.] et colonnes blindées regroupées.',
    zoneDoctrine:
      'Raffinerie, barrages routiers, positions de bunkers autour de la LZ et grands axes d\'approche loin de nos soldats.',
    proTip:
      'Anticipez toujours 1,2 seconde devant un char en marche ! N\'utilisez JAMAIS le 105 mm si l\'alerte « DANGER TIR AMI » s\'affiche : le souffle inflige des dégâts lourds aux forces sénégalaises.',
  },
  {
    id: 'gbu39',
    keyHint: 'TOUCHE [5]',
    category: 'FRAPPE STRATÉGIQUE AC-130J · BOMBE PLANANTE',
    title: 'Bombe Planante Guidée GBU-39 SDB (Cluster)',
    audioTest: 'gbu39',
    summary:
      'Munition guidée de précision de 113 kg larguée depuis les pylônes d\'aile de l\'AC-130J. Déclenche une détonation thermobarique géante suivie d\'une pluie de sous-munitions secondaires sur 46 mètres de rayon.',
    mechanics:
      'Temps de vol plané long avec sifflement aérodynamique caractéristique, rechargement 8,5 s, pénétration blindage 100 % et 640 dégâts de base + 4 explosions secondaires en grappe. DÉGÂTS AMI MAJEURS : à proscrire près des forces alliées !',
    bestTargets:
      'Colonnes blindées entières, Char Boss T-90M, complexes de bunkers, dépôts de carburant et vagues massives en approche.',
    zoneDoctrine:
      'Carrefours encombrés, ponts saturés d\'ennemis et points d\'apparition lointains avant que l\'ennemi n\'atteigne le périmètre allié.',
    proTip:
      'Larguez la GBU-39 sur un goulot d\'étranglement où convergent chars et VCI : le souffle géant + la pluie de sous-munitions nettoient tout le secteur d\'un seul coup !',
  },
  {
    id: 'laser',
    keyHint: 'TOUCHE [G]',
    category: 'FRAPPE CHIRURGICALE · GUIDAGE LASER ACTIF',
    title: 'Missile Air-Sol Guidé Laser AGM-114',
    audioTest: 'laser',
    summary:
      'Missile antichar supersonique à charge creuse tandem (920 dégâts directs, pénétration 100 %). Une fois tiré, son autodirecteur suit votre pointeur laser en temps réel jusqu\'à l\'impact.',
    mechanics:
      'Temps de rechargement indépendant des canons (18 s → 10 s avec le Calculateur FCC). Idéal pour corriger la trajectoire en vol contre un blindé qui bifurque ou pour frapper chirurgicalement une batterie SAM à l\'autre bout de la vallée.',
    bestTargets:
      'Char de Commandement T-90M (Boss), batteries SAM dangereuses, lance-roquettes Grad MLRS et bunkers lourds.',
    zoneDoctrine:
      'Secteur Ouest (Gare), abords de la base aérienne ou crêtes : parfait pour neutraliser une menace prioritaire longue portée.',
    proTip:
      'Combo d\'élite : verrouillez la cible avec l\'Autotrack [C], tirez le missile [G] et laissez le capteur guider le laser plein centre jusqu\'à l\'explosion !',
  },
  {
    id: 'flares',
    keyHint: 'TOUCHE [F]',
    category: 'AUTODÉFENSE ANTI-SAM · CONTRE-MESURES IR',
    title: 'Système de Leurres IR « Ange de la Mort » (AN/ALE-47)',
    audioTest: 'flares',
    summary:
      'Éjecte instantanément un rideau pyrotechnique de 14 leurres magnésium à très haute signature thermique sous le fuselage pour tromper les autodirecteurs infrarouges des missiles sol-air SAM.',
    mechanics:
      'Déclenche un rechargement de 12 s (réductible jusqu\'à 5,5 s via l\'amélioration Lance-Leurres Rapide IR). Dévier un missile SAM protège la coque de l\'avion et rapporte un bonus tactique de +300 PTS et +40 CR.',
    bestTargets:
      'Missiles sol-air tirés par les batteries SAM mobiles et le lanceur antiaérien du Boss T-90M.',
    zoneDoctrine:
      'Sur toute la carte dès que le récepteur d\'alerte radar (RWR) retentit et que le bandeau rouge « MISSILE SAM VERROUILLÉ » clignote.',
    proTip:
      'Ne larguez pas vos leurres trop tôt sans alerte : gardez-les prêts pour le signal RWR. En OP-04 et OP-05, améliorez le rechargement des leurres au niveau 2 ou 3 !',
  },
];

export const ZOOM_LEVELS = [
  { label: '1X', factor: 1, fov: 50, sensMult: 1.0 },
  { label: '2X', factor: 2, fov: 26, sensMult: 0.55 },
  { label: '4X', factor: 4, fov: 13.5, sensMult: 0.28 },
];

export const DIFFICULTIES = {
  standard: {
    id: 'standard',
    label: 'STANDARD',
    desc: 'Équilibré · Calculateur LEAD actif',
    enemyHpMult: 1.0,
    enemyDmgMult: 1.0,
    scoreMult: 1.0,
    creditMult: 1.0,
    showLead: true,
  },
  veteran: {
    id: 'veteran',
    label: 'VÉTÉRAN',
    desc: 'Ennemis +25% · Primes +35%',
    enemyHpMult: 1.25,
    enemyDmgMult: 1.25,
    scoreMult: 1.35,
    creditMult: 1.35,
    showLead: true,
  },
  realistic: {
    id: 'realistic',
    label: 'RÉALISTE',
    desc: 'Sans aide LEAD · Menace létale · Primes +75%',
    enemyHpMult: 1.35,
    enemyDmgMult: 1.5,
    scoreMult: 1.75,
    creditMult: 1.75,
    showLead: false,
  },
};

export const DEFAULT_SETTINGS = {
  masterVolume: 0.9,
  weaponsVolume: 1.0,
  engineVolume: 0.85,
  voiceEnabled: true,
  shakeLevel: 1.0,
  sensitivity: 1.0,
  showRadar: true,
  quality: 'high',
  flirPalette: 'classic',
  visualMode: 'DAY',
  survivalBiome: 'dakar',
  difficulty: 'standard',
};

export const UPGRADE_CATALOG = [
  // 25mm
  {
    key: 'w25_cooling',
    weapon: '25mm',
    name: 'Refroidissement Cryo',
    desc: '-16% surchauffe et +22% vitesse de refroidissement par niveau (rafales bien plus longues).',
    costs: [350, 750, 1400],
    maxLevel: 3,
  },
  {
    key: 'w25_damage',
    weapon: '25mm',
    name: 'Obus Perforants API',
    desc: '+20% dégâts & pénétration blindage par niveau (perce mieux les pick-ups et VCI).',
    costs: [400, 850, 1500],
    maxLevel: 3,
  },
  {
    key: 'w25_firerate',
    weapon: '25mm',
    name: 'Moteur Gatling Survolté',
    desc: '+14% cadence de tir et précision accrue par niveau.',
    costs: [400, 900, 1600],
    maxLevel: 3,
  },
  // 30mm Bushmaster II
  {
    key: 'w30_power',
    weapon: '30mm',
    name: 'Obus APHEI Uranium Appauvri',
    desc: '+20% dégâts, +10% rayon d\'éclats et pénétration blindage renforcée par niveau.',
    costs: [420, 900, 1650],
    maxLevel: 3,
  },
  {
    key: 'w30_magazine',
    weapon: '30mm',
    name: 'Bande Alimentation 30 mm',
    desc: '+8 obus par bande (24 → 32 → 40 → 48) et -14% temps de rechargement par niveau.',
    costs: [400, 850, 1550],
    maxLevel: 3,
  },
  // 40mm
  {
    key: 'w40_magazine',
    weapon: '40mm',
    name: 'Chargeur Étendu',
    desc: '+2 obus par salve (4 → 6 → 8 → 10 obus sans recharger).',
    costs: [450, 950, 1700],
    maxLevel: 3,
  },
  {
    key: 'w40_reload',
    weapon: '40mm',
    name: 'Alimentation Rapide',
    desc: '-17% temps de rechargement entre salves par niveau.',
    costs: [400, 850, 1550],
    maxLevel: 3,
  },
  {
    key: 'w40_splash',
    weapon: '40mm',
    name: 'Ogives Fragmentation HE',
    desc: '+16% rayon d\'impact et +15% dégâts par niveau (idéal sur les ponts et groupes).',
    costs: [500, 1050, 1850],
    maxLevel: 3,
  },
  // 105mm
  {
    key: 'w105_reload',
    weapon: '105mm',
    name: 'Chargeur Automatique',
    desc: '-16% temps de rechargement de l\'obusier par niveau.',
    costs: [550, 1150, 2100],
    maxLevel: 3,
  },
  {
    key: 'w105_power',
    weapon: '105mm',
    name: 'Charge Thermobarique',
    desc: '+18% rayon d\'onde de choc et +22% dégâts par niveau (pulvérise chars et bunkers).',
    costs: [600, 1300, 2300],
    maxLevel: 3,
  },
  {
    key: 'w105_velocity',
    weapon: '105mm',
    name: 'Propulsion Haute Vélocité',
    desc: '+16% de vitesse initiale par niveau : l\'obus de 105 mm arrive plus vite (-14% de temps de vol).',
    costs: [500, 1050, 1900],
    maxLevel: 3,
  },
  // GBU-39 SDB
  {
    key: 'wgbu_yield',
    weapon: 'gbu39',
    name: 'Ogive Cluster Thermobarique',
    desc: '+18% dégâts et +14% rayon de frappe géant par niveau (+ sous-munitions renforcées).',
    costs: [650, 1400, 2500],
    maxLevel: 3,
  },
  {
    key: 'wgbu_reload',
    weapon: 'gbu39',
    name: 'Racks Rapides BRU-61/A',
    desc: '-16% temps de rechargement des bombes planantes GBU-39 par niveau.',
    costs: [550, 1200, 2200],
    maxLevel: 3,
  },
  // Systèmes AC-130
  {
    key: 'sys_flares',
    weapon: 'systems',
    name: 'Lance-Leurres Rapide IR',
    desc: 'Réduit le rechargement des leurres anti-SAM (12s → 9.5s → 7.5s → 5.5s).',
    costs: [450, 950, 1650],
    maxLevel: 3,
  },
  {
    key: 'sys_optics',
    weapon: 'systems',
    name: 'Calculateur FCC & Missile AGM',
    desc: 'Recharge Missile AGM-114 accélérée (18s → 10s), portée LEAD accrue et -20% dispersion.',
    costs: [400, 850, 1500],
    maxLevel: 3,
  },
  {
    key: 'sys_hull',
    weapon: 'systems',
    name: 'Renforts & Blindage FAS',
    desc: '+18% santé des forces sénégalaises au sol (poste/convoi) et blindage coque avion.',
    costs: [500, 1100, 1900],
    maxLevel: 3,
  },
];

export const DEFAULT_UPGRADES = {
  w25_cooling: 0,
  w25_damage: 0,
  w25_firerate: 0,
  w30_power: 0,
  w30_magazine: 0,
  w40_magazine: 0,
  w40_reload: 0,
  w40_splash: 0,
  w105_reload: 0,
  w105_power: 0,
  w105_velocity: 0,
  wgbu_yield: 0,
  wgbu_reload: 0,
  sys_flares: 0,
  sys_optics: 0,
  sys_hull: 0,
};

export function getUpgradedWeaponStats(weaponId, upgrades = DEFAULT_UPGRADES) {
  const base = WEAPONS[weaponId];
  const u = { ...DEFAULT_UPGRADES, ...upgrades };
  const s = { ...base };
  const opticsDispMult = Math.pow(0.86, u.sys_optics || 0);

  if (weaponId === '25mm') {
    s.heatPerShot = base.heatPerShot * Math.pow(0.84, u.w25_cooling);
    s.coolRate = base.coolRate * (1 + 0.22 * u.w25_cooling);
    s.overheatCoolRate = base.overheatCoolRate * (1 + 0.22 * u.w25_cooling);
    s.damage = base.damage * (1 + 0.20 * u.w25_damage);
    s.armorPen = Math.min(0.75, base.armorPen + 0.08 * u.w25_damage);
    s.fireRate = base.fireRate * (1 + 0.14 * u.w25_firerate);
    s.spread = Math.max(0.5, base.spread * Math.pow(0.86, u.w25_firerate) * opticsDispMult);
  } else if (weaponId === '30mm') {
    s.damage = base.damage * (1 + 0.20 * (u.w30_power || 0));
    s.splashRadius = base.splashRadius * (1 + 0.10 * (u.w30_power || 0));
    s.armorPen = Math.min(0.95, base.armorPen + 0.06 * (u.w30_power || 0));
    s.magazineSize = base.magazineSize + 8 * (u.w30_magazine || 0);
    s.reloadTime = base.reloadTime * Math.pow(0.86, u.w30_magazine || 0);
    s.spread = base.spread * opticsDispMult;
  } else if (weaponId === '40mm') {
    s.magazineSize = base.magazineSize + 2 * u.w40_magazine;
    s.reloadTime = base.reloadTime * Math.pow(0.83, u.w40_reload);
    s.splashRadius = base.splashRadius * (1 + 0.16 * u.w40_splash);
    s.damage = base.damage * (1 + 0.15 * u.w40_splash);
    s.spread = base.spread * opticsDispMult;
  } else if (weaponId === '105mm') {
    s.reloadTime = base.reloadTime * Math.pow(0.84, u.w105_reload);
    s.splashRadius = base.splashRadius * (1 + 0.18 * u.w105_power);
    s.damage = base.damage * (1 + 0.22 * u.w105_power);
    // Propulsion Haute Vélocité : +16,3 % de vitesse initiale par niveau, soit -14 % de temps de vol
    s.muzzleVelocity = base.muzzleVelocity * Math.pow(1 / 0.86, u.w105_velocity);
    s.spread = base.spread * opticsDispMult;
  } else if (weaponId === 'gbu39') {
    s.damage = base.damage * (1 + 0.18 * (u.wgbu_yield || 0));
    s.splashRadius = base.splashRadius * (1 + 0.14 * (u.wgbu_yield || 0));
    s.reloadTime = base.reloadTime * Math.pow(0.84, u.wgbu_reload || 0);
    s.spread = base.spread * opticsDispMult;
  }
  // Temps de vol de référence (portée oblique type ~3 189 m), dérivé de la vitesse initiale réelle.
  // Les tirs en jeu utilisent computeFlightTime(vitesse, cible) : ce champ ne sert qu'à l'affichage.
  s.flightTime = REFERENCE_SLANT_M / s.muzzleVelocity;
  return s;
}

export function getSystemStats(upgrades = DEFAULT_UPGRADES) {
  const u = { ...DEFAULT_UPGRADES, ...upgrades };
  const flareTimes = [12.0, 9.5, 7.5, 5.5];
  const missileTimes = [18.0, 15.0, 12.5, 10.0];
  return {
    flareCooldown: flareTimes[Math.min(3, u.sys_flares || 0)],
    missileCooldown: missileTimes[Math.min(3, u.sys_optics || 0)],
    leadTrackRadius: 34 + (u.sys_optics || 0) * 14,
    allyHpMultiplier: 1 + (u.sys_hull || 0) * 0.18,
    gunshipMaxHp: 100 + (u.sys_hull || 0) * 25,
  };
}

export const ENEMY_TYPES = {
  infantry: {
    id: 'infantry',
    label: 'Infanterie',
    hp: 26,
    armor: 0.0,
    speed: 6.2,
    range: 46,
    dps: 5.5,
    fireInterval: 1.4,
    score: 100,
    credits: 14,
    hitRadius: 2.2,
    heat: 0.90,
  },
  rpg: {
    id: 'rpg',
    label: 'Lance-Roquettes RPG',
    hp: 34,
    armor: 0.05,
    speed: 5.0,
    range: 82,
    dps: 22,
    fireInterval: 4.0,
    firesRocket: true,
    score: 240,
    credits: 32,
    hitRadius: 2.5,
    heat: 0.96,
  },
  technical: {
    id: 'technical',
    label: 'Pick-up Armé',
    hp: 82,
    armor: 0.20,
    speed: 15.5,
    range: 64,
    dps: 12,
    fireInterval: 1.1,
    score: 280,
    credits: 36,
    hitRadius: 4.2,
    heat: 0.92,
  },
  apc: {
    id: 'apc',
    label: 'Blindé Léger VCI',
    hp: 210,
    armor: 0.52,
    speed: 10.2,
    range: 76,
    dps: 19,
    fireInterval: 1.7,
    score: 480,
    credits: 62,
    hitRadius: 5.4,
    heat: 0.93,
  },
  sam: {
    id: 'sam',
    label: 'Batterie Sol-Air SAM',
    hp: 155,
    armor: 0.35,
    speed: 7.5,
    range: 130,
    dps: 25,
    fireInterval: 11.5,
    firesSam: true,
    score: 650,
    credits: 85,
    hitRadius: 5.0,
    heat: 0.98,
  },
  artillery: {
    id: 'artillery',
    label: 'Camion Grad MLRS',
    hp: 190,
    armor: 0.38,
    speed: 7.2,
    range: 122,
    dps: 32,
    fireInterval: 6.5,
    firesSalvo: true,
    score: 720,
    credits: 92,
    hitRadius: 5.6,
    heat: 0.96,
  },
  tank: {
    id: 'tank',
    label: 'Char Lourd MBT',
    hp: 460,
    armor: 0.80,
    speed: 6.4,
    range: 92,
    dps: 38,
    fireInterval: 3.4,
    firesShell: true,
    score: 900,
    credits: 115,
    hitRadius: 6.5,
    heat: 0.96,
  },
  troop_truck: {
    id: 'troop_truck',
    label: 'Transport de Troupes',
    hp: 135,
    armor: 0.28,
    speed: 13.8,
    range: 56,
    dps: 8,
    fireInterval: 2.2,
    deploysSquad: true,
    score: 520,
    credits: 68,
    hitRadius: 5.0,
    heat: 0.93,
  },
  boss_tank: {
    id: 'boss_tank',
    label: 'Char de Commandement T-90M',
    hp: 1550,
    armor: 0.84,
    speed: 5.2,
    range: 105,
    dps: 54,
    fireInterval: 3.0,
    firesShell: true,
    firesSam: true,
    isBoss: true,
    score: 2600,
    credits: 320,
    hitRadius: 8.2,
    heat: 1.0,
  },
  bunker: {
    id: 'bunker',
    label: 'Bunker Fortifié',
    hp: 520,
    armor: 0.72,
    speed: 0,
    range: 105,
    dps: 24,
    fireInterval: 3.2,
    firesRocket: true,
    score: 750,
    credits: 95,
    hitRadius: 8.2,
    heat: 0.82,
  },
};

export const MEDALS_CATALOG = [
  { id: 'first_sortie', name: 'Baptême du Feu (AAS)', desc: 'Accomplir votre première sortie opérationnelle avec l\'Armée de l\'Air du Sénégal.', reward: 150, icon: '★' },
  { id: 'lead_rain', name: 'Pluie de Plomb', desc: 'Éliminer 100 cibles hostiles au total.', reward: 250, icon: '✦' },
  { id: 'tank_buster', name: 'Briseur de Blindés', desc: 'Détruire 10 chars lourds MBT en carrière.', reward: 350, icon: '◈' },
  { id: 'angel_of_death', name: 'Bouclier du Ciel', desc: 'Dévier 3 missiles sol-air SAM avec vos leurres [F].', reward: 300, icon: '❖' },
  { id: 'surgical_strike', name: 'Frappe Chirurgicale', desc: 'Terminer une sortie avec au moins 78% de précision.', reward: 250, icon: '◎' },
  { id: 'fuel_domino', name: 'Domino Thermobarique', desc: 'Faire exploser un dépôt de carburant ennemi.', reward: 200, icon: '✹' },
  { id: 'survival_vet', name: 'Sentinelle du Sahel', desc: 'Atteindre la vague 6 en Mode Survie.', reward: 350, icon: '⬡' },
  { id: 'howitzer_ace', name: 'As de l\'Obusier 105', desc: 'Éliminer 4 cibles ou plus d\'un seul tir de 105 mm.', reward: 300, icon: '◉' },
  { id: 'guardian_shield', name: 'Honneur des Jambaar', desc: 'Réussir une mission Campagne avec ≥ 90% de santé des forces sénégalaises.', reward: 300, icon: '⛨' },
  { id: 'max_arsenal', name: 'Arsenal de Pointe', desc: 'Monter une amélioration d\'arme au niveau 3 maximum.', reward: 250, icon: '▲' },
  { id: 'teranga_blade', name: 'Épée de la Téranga', desc: 'Accomplir la dernière opération de la campagne (OP-08).', reward: 500, icon: '⚔' },
];

// ==================== 8 OPÉRATIONS LONGUES & SCÉNARISÉES — FORCES ARMÉES SÉNÉGALAISES ====================

export const CAMPAIGN_MISSIONS = [
  {
    id: 1,
    code: 'OP-01',
    name: 'Convoi de la Falémé',
    theater: 'Zone Militaire n°4 · Axe Kédougou–Saraya (Est du Sénégal)',
    unit: 'Bataillon du Train & Commandos · Convoi « DIAMBAR »',
    estimatedDuration: '~4 min · 6 phases',
    gpsBase: { latDeg: 12, latMin: 33, latSec: 18, latHem: 'N', lonDeg: 12, lonMin: 10, lonSec: 42, lonHem: 'W' },
    type: 'convoy',
    difficulty: 'STANDARD',
    mapLayout: 'faleme',
    biomeLabel: 'Vallée Minière & Rivière Falémé',
    allyLabel: 'CONVOI SÉNÉGALAIS DIAMBAR',
    allyHp: 880,
    briefing:
      'Escortez le convoi logistique sénégalais DIAMBAR sur 812 mètres à travers la vallée de la Falémé jusqu\'à la base aérienne Est. Six vagues d\'embuscades coordonnées guettent à chaque franchissement.',
    story:
      '03h15 GMT — Suite à l\'infiltration de colonnes armées mobiles le long de la rivière Falémé près de Saraya, le poste avancé frontalier manque cruellement de munitions et de matériel médical. L\'État-Major Général des Armées (EMGA) à Dakar a dépêché le convoi blindé « DIAMBAR » du Bataillon du Train, escorté par une section commando.\n\nNotre appareil d\'appui feu DIAMBAR-130 est en orbite haute au-dessus de la vallée. Votre mission : ouvrir la route sur plus de 800 mètres depuis la voie ferrée Ouest, neutraliser les embuscades dans le quartier urbain et sur le pont central, puis sécuriser l\'arrivée du convoi sur la zone d\'extraction Est.',
    zoneTactics: [
      {
        zone: 'OUEST · Voie Ferrée & Hameaux',
        threat: 'Infanterie embusquée & pick-ups rapides',
        method: 'Tirez par rafales courtes au 25 mm devant les véhicules hostiles qui débouchent de la gare. Protégez le flanc du convoi sans tirer trop près des camions amis.',
        weapon: '25 MM GATLING',
      },
      {
        zone: 'NORD-OUEST · Quartier Urbain & Ruelles',
        threat: 'Tireurs RPG cachés entre les maisons murées',
        method: 'Passez en Zoom 2X [E] pour repérer les signatures chaudes des tireurs RPG. Utilisez le 25 mm précis ou un obus de 40 mm sur les intersections avant qu\'ils ne lancent leurs roquettes.',
        weapon: '25 MM / 40 MM',
      },
      {
        zone: 'CENTRE-EST · Pont Métallique & Rivière',
        threat: 'Blindés légers VCI & camions de troupes',
        method: 'Le pont crée un goulot d\'étranglement parfait ! Frappez les camions de troupes AVANT qu\'ils ne s\'arrêtent pour débarquer (prime d\'interception +600 PTS) et bloquez les VCI au 40 mm.',
        weapon: '40 MM BOFORS',
      },
      {
        zone: 'SUD & EST · Dépôts Carburant & Extraction',
        threat: 'Contre-attaque motorisée & blindés vers la base',
        method: 'Exploitez les citernes blanches brillantes [CARB.] près des carrefours : un seul tir de 40 mm ou 105 mm dessus déclenche une boule de feu qui nettoie toute la zone autour !',
        weapon: '40 MM / 105 MM',
      },
    ],
    engagementRules: [
      'Surveillez les balises stroboscopiques blanches sur le toit des 3 véhicules sénégalais DIAMBAR.',
      'Ne tirez jamais au 105 mm à proximité immédiate du convoi (utilisez le 25 mm en Danger Proche).',
      'Intercepter un camion de transport avant débarquement évite l\'apparition de toute son escouade.',
    ],
    radioIntro:
      'EMGA Dakar à DIAMBAR-130 : Convoi sénégalais engagé dans la vallée de la Falémé. Ouvrez-leur la route jusqu\'à la piste Est. Honneur et fidélité !',
    waves: [
      {
        delay: 2,
        phase: 'PHASE 1 · FRANCHISSEMENT DE LA GARE OUEST',
        tacticHint: 'ZONE OUEST : BALAYEZ LES PICK-UPS AU 25 MM',
        radio: 'Convoi DIAMBAR : nous quittons la voie ferrée ! Éclaireurs et pick-ups hostiles repérés au Nord et au Sud. Engagez au 25 mm !',
        groups: [{ type: 'infantry', count: 6, side: 'N' }, { type: 'technical', count: 2, side: 'S' }],
      },
      {
        delay: 28,
        phase: 'PHASE 2 · EMBUSCADE AU QUARTIER URBAIN',
        tacticHint: 'QUARTIER URBAIN : TRAQUEZ LES RPG EN ZOOM 2X',
        radio: 'Attention DIAMBAR-130 ! Équipes RPG embusquées aux abords du village Nord et pick-ups en flanc-garde Ouest ! Zoomez [E] et éliminez les tireurs RPG !',
        groups: [{ type: 'rpg', count: 3, side: 'N' }, { type: 'infantry', count: 6, side: 'N' }, { type: 'technical', count: 2, side: 'W' }],
      },
      {
        delay: 56,
        phase: 'PHASE 3 · CONVOI DE RENFORTS SUR LE PONT',
        tacticHint: 'PONT EST : INTERCEPTEZ LE CAMION DE TROUPES AU 40 MM !',
        radio: 'Officier Tir : camion transport de troupes et blindés VCI en approche par l\'Est ! Frappez le camion au 40 mm avant qu\'il ne débarque son escouade !',
        groups: [{ type: 'troop_truck', count: 1, side: 'E' }, { type: 'apc', count: 2, side: 'E' }, { type: 'infantry', count: 5, side: 'S' }],
      },
      {
        delay: 86,
        phase: 'PHASE 4 · ASSAUT SUR LE FLANC DE LA RAFFINERIE',
        tacticHint: 'SECTEUR SUD : VISEZ LES DÉPÔTS [CARB.] POUR EXPLOSION EN CHAÎNE',
        radio: 'Convoi DIAMBAR : nous approchons du pont de la Falémé ! Colonne de VCI et RPG débouchant du secteur raffinerie Sud ! Utilisez le 40 mm et les dépôts carburant !',
        groups: [{ type: 'apc', count: 2, side: 'S' }, { type: 'rpg', count: 3, side: 'S' }, { type: 'technical', count: 3, side: 'N' }],
      },
      {
        delay: 116,
        phase: 'PHASE 5 · BARRAGE BLINDÉ AVANT L\'AÉRODROME',
        tacticHint: 'AXE EST : CHAR LOURD REPÉRÉ — PASSEZ AU 105 MM OU AGM [G] !',
        radio: 'ALERTE ! Un char lourd MBT barre la route vers la base aérienne Est avec des VCI ! Passez au 105 mm [3] ou guidez un Missile Laser [G] !',
        groups: [{ type: 'tank', count: 1, side: 'E' }, { type: 'apc', count: 2, side: 'E' }, { type: 'rpg', count: 3, side: 'N' }],
      },
      {
        delay: 144,
        phase: 'PHASE 6 · SÉCURISATION DE LA ZONE D\'EXTRACTION',
        tacticHint: 'EXTRACTION EST : NETTOYEZ LES DERNIERS POURSUIVANTS !',
        radio: 'Convoi DIAMBAR en vue du périmètre allié Est ! Dernière vague d\'interception par le Sud et l\'Est — tenez la ligne jusqu\'à notre entrée sur base !',
        groups: [{ type: 'technical', count: 3, side: 'E' }, { type: 'troop_truck', count: 1, side: 'S' }, { type: 'apc', count: 2, side: 'N' }, { type: 'infantry', count: 6, side: 'E' }],
      },
    ],
    rewardCredits: 650,
  },
  {
    id: 2,
    code: 'OP-02',
    name: 'Bastion de Kédougou',
    theater: 'Zone Militaire n°4 · Poste Opérationnel Avancé « Diambar » (Kédougou)',
    unit: '4e Bataillon d\'Infanterie & Génie Militaire · Garnison Kédougou',
    estimatedDuration: '~5 min · 6 phases',
    gpsBase: { latDeg: 12, latMin: 36, latSec: 12, latHem: 'N', lonDeg: 12, lonMin: 4, lonSec: 25, lonHem: 'W' },
    type: 'defense',
    difficulty: 'INTERMÉDIAIRE',
    mapLayout: 'kedougou',
    biomeLabel: 'Contreforts Rocheux · Pays Bassari',
    allyLabel: 'POSTE AVANCÉ DIAMBAR',
    allyHp: 980,
    briefing:
      'Le Poste Avancé sénégalais de Kédougou est assiégé sur ses 4 axes routiers. Repoussez 6 vagues incluant batteries antiaériennes SAM, artillerie et blindés lourds en exploitant le relief et les carrefours.',
    story:
      '22h40 GMT — Le Poste Opérationnel Avancé « Diambar », verrou stratégique protégeant l\'axe minier et la frontière orientale de Kédougou, subit un encerclement nocturne coordonné. Nos soldats du 4e Bataillon tiennent les remparts HESCO et les quatre miradors, mais l\'ennemi déploie pour la première fois des batteries sol-air SAM pour nous chasser du ciel.\n\nEn tant que canonnier du DIAMBAR-130, vous devez briser chaque assaut sur les quatre axes autoroutiers, détruire les radars SAM en priorité et protéger les infrastructures vitales de la garnison jusqu\'à l\'arrivée des renforts de Tambacounda.',
    zoneTactics: [
      {
        zone: 'NORD & SUD · Autoroute & Carrefours Giratoires',
        threat: 'Colonnes d\'infanterie, pick-ups & camions de troupes',
        method: 'Attendez que les véhicules ralentissent près des ronds-points Nord et Sud pour frapper au centre du regroupement avec un seul obus de 40 mm ou 105 mm.',
        weapon: '40 MM / 105 MM',
      },
      {
        zone: 'OUEST · Gare Ferroviaire & Quartier Al-Qasr',
        threat: 'Batteries SAM mobiles & blindés contournant la ville',
        method: 'Cliquez sur le secteur GARE du radar 360° dès qu\'un point rouge vif (SAM) apparaît. Neutralisez la batterie SAM au Missile Laser [G] ou au 40 mm avant qu\'elle ne tire !',
        weapon: 'MISSILE AGM [G] / 40 MM',
      },
      {
        zone: 'EST · Ponts sur la Rivière & Base Aérienne',
        threat: 'Chars lourds MBT traversant les ponts métalliques',
        method: 'Les chars s\'engagent obligatoirement sur le pont Est : placez un obus de 105 mm juste devant la proue du char (repère LEAD) pendant qu\'il est ralenti sur le tablier.',
        weapon: '105 MM M102',
      },
      {
        zone: 'CENTRE · Périmètre Immédiat du Poste Diambar',
        threat: 'Tireurs RPG & fantassins au pied des remparts',
        method: 'Basculez impérativement sur la Gatling 25 mm pour éliminer tout ennemi collé aux murs du poste sans endommager la garnison sénégalaise.',
        weapon: '25 MM GATLING',
      },
    ],
    engagementRules: [
      'Dès que l\'alarme sonore RWR retentit (verrouillage SAM), larguez immédiatement vos leurres infrarouges [F] !',
      'Utilisez le clic direct sur le Radar Tactique 360° (bas-droite) pour pivoter instantanément vers un secteur attaqué.',
      'Le Génie Militaire effectue des réparations d\'urgence sur le poste après la phase 3 si vous tenez bon.',
    ],
    radioIntro:
      'Poste Avancé Diambar à DIAMBAR-130 : nous sommes encerclés sur les quatre axes ! Radar antiaérien hostile détecté. Tenez vos leurres [F] parés et ouvrez le feu !',
    waves: [
      {
        delay: 2,
        phase: 'PHASE 1 · TEST DES PÉRIMÈTRES NORD & OUEST',
        tacticHint: 'AXES NORD/OUEST : ENGAGEZ AU 25 MM & 40 MM SUR LES CARREFOURS',
        radio: 'Poste Diambar : premiers éléments hostiles signalés au Nord et à l\'Ouest ! Pick-ups et fantassins approchent des checkpoints. Feu autorisé !',
        groups: [{ type: 'infantry', count: 8, side: 'N' }, { type: 'technical', count: 3, side: 'W' }],
      },
      {
        delay: 30,
        phase: 'PHASE 2 · PREMIÈRE MENACE SOL-AIR (SAM)',
        tacticHint: 'ALERTE SAM NORD : DÉTRUISEZ-LA AU 40 MM / AGM [G] · LEURRES [F] PRÊTS !',
        radio: 'Officier Capteurs : batterie sol-air SAM repérée au Nord ! Un camion de troupes fonce aussi depuis le Sud. Détruisez le SAM en priorité absolue !',
        groups: [{ type: 'sam', count: 1, side: 'N' }, { type: 'troop_truck', count: 1, side: 'S' }, { type: 'apc', count: 2, side: 'E' }],
      },
      {
        delay: 64,
        phase: 'PHASE 3 · PERCÉE BLINDÉE PAR L\'OUEST ET L\'EST',
        tacticHint: 'PONTS & GARE : FRAPPEZ LES CHARS LOURDS AU 105 MM EN ANTICIPANT',
        radio: 'Poste Diambar : un char lourd MBT débouche de la gare Ouest avec des VCI au Nord et des RPG à l\'Est ! Frappez le blindé lourd au 105 mm !',
        groups: [{ type: 'tank', count: 1, side: 'W' }, { type: 'apc', count: 2, side: 'N' }, { type: 'rpg', count: 4, side: 'E' }, { type: 'technical', count: 2, side: 'S' }],
      },
      {
        delay: 100,
        phase: 'PHASE 4 · BOMBARDEMENT GRAD DEPUIS LA RAFFINERIE',
        tacticHint: 'SUD-EST : CAMION GRAD MLRS ! UTILISEZ LE MISSILE LASER [G] !',
        radio: 'Alerte artillerie ! Camion lance-roquettes Grad MLRS mis en batterie au Sud près de la raffinerie ! Neutralisez-le vite au Missile Laser [G] ou au 105 mm !',
        groups: [{ type: 'artillery', count: 1, side: 'S' }, { type: 'sam', count: 1, side: 'W' }, { type: 'apc', count: 2, side: 'E' }, { type: 'infantry', count: 8, side: 'N' }],
      },
      {
        delay: 138,
        phase: 'PHASE 5 · ASSAUT COMBINÉ SUR LES 4 AXES',
        tacticHint: 'ENCERCLEMENT 360° : SURVEILLEZ LE RADAR ET ENCHAÎNEZ 105 MM + 40 MM',
        radio: 'Poste Diambar : l\'ennemi engage sa réserve blindée sur tous les fronts ! Deux chars lourds par l\'Est et l\'Ouest. Le Génie renforce nos murs — tenez bon !',
        groups: [{ type: 'tank', count: 2, side: 'E' }, { type: 'tank', count: 1, side: 'W' }, { type: 'troop_truck', count: 1, side: 'N' }, { type: 'rpg', count: 4, side: 'S' }],
      },
      {
        delay: 178,
        phase: 'PHASE 6 · DERNIER ASSAUT AVANT LA RELÈVE DE TAMBACOUNDA',
        tacticHint: 'PHASE FINALE : DÉTRUISEZ LES 2 SAM PUIS ÉCRASEZ LA COLONNE LOURDE',
        radio: 'EMGA Dakar : la colonne de renforts de Tambacounda est à 2 minutes ! Brisez cette dernière vague antiaérienne et blindée pour sauver Kédougou !',
        groups: [{ type: 'tank', count: 2, side: 'N' }, { type: 'sam', count: 2, side: 'W' }, { type: 'artillery', count: 1, side: 'E' }, { type: 'apc', count: 2, side: 'S' }, { type: 'infantry', count: 8, side: 'S' }],
      },
    ],
    rewardCredits: 950,
  },
  {
    id: 3,
    code: 'OP-03',
    name: 'Extraction Casamance',
    theater: 'Zone Militaire n°5 · Secteur Bignona / Vallée du Fleuve (Casamance)',
    unit: 'Bataillon des Parachutistes Sénégalais · Commando « LION-2 »',
    estimatedDuration: '~5-6 min · 6 phases',
    gpsBase: { latDeg: 12, latMin: 48, latSec: 34, latHem: 'N', lonDeg: 16, lonMin: 13, lonSec: 19, lonHem: 'W' },
    type: 'extraction',
    difficulty: 'AVANCÉ',
    mapLayout: 'casamance',
    biomeLabel: 'Forêt Tropicale, Palmiers & Mangroves',
    allyLabel: 'COMMANDOS LION-2 / LZ',
    allyHp: 900,
    briefing:
      'Une section du Bataillon des Parachutistes sénégalais est encerclée près d\'un appareil abattu. Rasez les 4 bunkers antichars autour de la LZ et protégez l\'atterrissage de l\'hélicoptère Puma Sénégal-2.',
    story:
      '01h50 GMT — En mission de reconnaissance dans le secteur boisé de Bignona (Zone Militaire n°5), l\'appareil de liaison transportant le détachement « LION-2 » du Bataillon des Parachutistes a été contraint à un atterrissage d\'urgence au centre de la clairière. Nos commandos ont établi un périmètre circulaire autour de la zone d\'atterrissage (LZ), signalé par 4 balises infrarouges.\n\nQuatre bunkers fortifiés ennemis ceinturent la zone et empêchent l\'hélicoptère d\'évacuation Puma « VAUTOUR-SÉNÉGAL 2 » de se poser. Vous devez démolir chaque bunker au 105 mm, contenir 6 vagues d\'assaut venant du village et de la rivière, et couvrir l\'embarquement final.',
    zoneTactics: [
      {
        zone: 'COURONNE INTERNE · 4 Bunkers Fortifiés (NO / NE / SO / SE)',
        threat: 'Casemates bétonnées tirant des roquettes antichars sur la LZ',
        method: 'PRIORITÉ N°1 dès les premières secondes ! Deux obus directs de 105 mm (ou un Missile Laser AGM-114 [G]) détruisent un bunker. Éliminez-les un par un entre les vagues.',
        weapon: '105 MM / AGM-114 [G]',
      },
      {
        zone: 'NORD-OUEST · Village Al-Qasr & Conteneurs',
        threat: 'Groupes d\'infanterie, RPG et pick-ups rapides',
        method: 'Surveillez les ruelles au Nord-Ouest : utilisez le 25 mm en rafales contrôlées ou le 40 mm sur les places pour briser les infiltrations avant qu\'elles n\'atteignent les murets de la LZ.',
        weapon: '25 MM / 40 MM',
      },
      {
        zone: 'OUEST · Gare & Voie Ferrée',
        threat: 'Camions Grad MLRS & batteries SAM longue portée',
        method: 'Les pièces d\'artillerie et SAM s\'arrêtent à longue distance près de la gare Ouest : cliquez sur GARE dans le radar, verrouillez [C] et frappez chirurgicalement au Missile Laser [G].',
        weapon: 'MISSILE AGM [G] / 105 MM',
      },
      {
        zone: 'EST & SUD · Ponts, Raffinerie & Approche Hélicoptère',
        threat: 'Chars lourds & VCI menaçant l\'hélicoptère Puma au sol',
        method: 'Dès la phase 4, l\'hélicoptère VAUTOUR-SÉNÉGAL 2 descend sur la LZ : gardez la zone centrale propre au 25 mm et interceptez les chars au loin au 105 mm avant qu\'ils ne tirent !',
        weapon: '105 MM (LOIN) / 25 MM (PROCHE)',
      },
    ],
    engagementRules: [
      'Tous les 4 bunkers fortifiés DOIVENT être détruits pour valider la sécurisation de la LZ.',
      'L\'hélicoptère d\'extraction sénégalais arrive en Phase 4 : maintenez une bulle de protection autour du centre.',
      'Les 3 dépôts de carburant proches des villages peuvent pulvériser des colonnes entières en un seul tir.',
    ],
    radioIntro:
      'Commando LION-2 au sol : nous tenons le périmètre de la LZ près de l\'épave ! Quatre bunkers ennemis nous pilonnent. Rasez ces casemates pour permettre l\'arrivée du Puma !',
    bunkers: [
      { x: -94, z: -82 },
      { x: 98, z: -76 },
      { x: -88, z: 92 },
      { x: 96, z: 88 },
    ],
    waves: [
      {
        delay: 3,
        phase: 'PHASE 1 · NEUTRALISATION DES BUNKERS & ÉCLAIREURS',
        tacticHint: 'BUNKERS : ENGAGEZ LES 4 CASEMATES AU 105 MM ENTRE LES RAFALES',
        radio: 'LION-2 : fantassins et tireurs RPG avancent depuis le Nord et l\'Est sous couvert des bunkers ! Commencez à démolir les bunkers au 105 mm !',
        groups: [{ type: 'infantry', count: 8, side: 'N' }, { type: 'rpg', count: 3, side: 'E' }],
      },
      {
        delay: 32,
        phase: 'PHASE 2 · COLONNE RAPIDE & DÉFENSE ANTIAÉRIENNE',
        tacticHint: 'SAM NORD + VCI SUD : PRIORITÉ AU RADAR SOL-AIR !',
        radio: 'Officier Tir : une batterie SAM prend position au Nord pour interdire le ciel au Puma ! Pick-ups à l\'Ouest et VCI au Sud. Abattez le SAM !',
        groups: [{ type: 'sam', count: 1, side: 'N' }, { type: 'technical', count: 3, side: 'W' }, { type: 'apc', count: 2, side: 'S' }],
      },
      {
        delay: 66,
        phase: 'PHASE 3 · PILONNAGE D\'ARTILLERIE GRAD & CHARS',
        tacticHint: 'GARE OUEST : GRAD MLRS REPÉRÉ — FRAPPEZ AU MISSILE LASER [G] !',
        radio: 'LION-2 : tirs de roquettes Grad depuis le secteur de la gare Ouest et deux chars lourds au Nord ! Il nous faut du 105 mm immédiatement !',
        groups: [{ type: 'artillery', count: 1, side: 'W' }, { type: 'tank', count: 2, side: 'N' }, { type: 'infantry', count: 7, side: 'W' }],
      },
      {
        delay: 102,
        phase: 'PHASE 4 · APPROCHE FINALE DE L\'HÉLICOPTÈRE PUMA',
        tacticHint: 'HÉLICOPTÈRE EN APPROCHE : NETTOYEZ LE SECTEUR EST & SUD !',
        radio: 'Armée de l\'Air du Sénégal — VAUTOUR-2 : nous descendons vers la LZ ! DIAMBAR-130, couvrez notre approche contre les transports de troupes et VCI !',
        groups: [{ type: 'troop_truck', count: 2, side: 'E' }, { type: 'apc', count: 2, side: 'S' }, { type: 'rpg', count: 4, side: 'N' }],
      },
      {
        delay: 138,
        phase: 'PHASE 5 · EMBARQUEMENT SOUS LE FEU',
        tacticHint: 'PROTECTION LZ : 25 MM PROCHE DU CENTRE · 105 MM SUR LES CHARS AU LOIN',
        radio: 'LION-2 : blessés chargés à bord du Puma ! Blindés lourds et batterie SAM repérés au Sud et à l\'Ouest — empêchez-les d\'atteindre la clairière !',
        groups: [{ type: 'tank', count: 2, side: 'S' }, { type: 'sam', count: 1, side: 'W' }, { type: 'apc', count: 3, side: 'E' }],
      },
      {
        delay: 174,
        phase: 'PHASE 6 · DERNIER BARRAGE AVANT LE DÉCOLLAGE',
        tacticHint: 'ULTIME PHASE : ÉLIMINEZ LES DERNIERS HOSTILES & BUNKERS RESTANTS !',
        radio: 'VAUTOUR-2 : tous les commandos LION-2 sont à bord, moteurs à pleine puissance ! Nettoyez les derniers blindés et bunkers pour sécuriser notre décollage !',
        groups: [{ type: 'tank', count: 2, side: 'E' }, { type: 'artillery', count: 1, side: 'N' }, { type: 'sam', count: 1, side: 'S' }, { type: 'technical', count: 3, side: 'W' }, { type: 'infantry', count: 8, side: 'N' }],
      },
    ],
    rewardCredits: 1300,
  },
  {
    id: 4,
    code: 'OP-04',
    name: 'Tonnerre du Ferlo',
    theater: 'Zone Militaire n°2 / n°3 · Couloir du Ferlo (Axe Linguère–Matam)',
    unit: 'Régiment Blindé Sénégalais · PC Tactique Avancé « FERLO »',
    estimatedDuration: '~6 min · 7 phases',
    gpsBase: { latDeg: 15, latMin: 23, latSec: 10, latHem: 'N', lonDeg: 15, lonMin: 7, lonSec: 44, lonHem: 'W' },
    type: 'defense',
    difficulty: 'ÉLITE',
    mapLayout: 'ferlo',
    biomeLabel: 'Désert Sahélien, Dunes & Oasis Bleues',
    allyLabel: 'PC RÉGIMENT BLINDÉ FERLO',
    allyHp: 1120,
    briefing:
      'Une brigade mécanisée hostile appuyée par des lance-roquettes Grad MLRS, des batteries SAM et le Char de Commandement T-90M fonce sur le PC du Régiment Blindé sénégalais dans le Ferlo. Tenez 7 phases d\'intensité croissante.',
    story:
      '04h10 GMT — Dans l\'immensité semi-aride du Ferlo, entre Linguère et Matam, les renseignements militaires sénégalais ont intercepté une brigade lourde dotée d\'artillerie roquettes Grad et d\'un char super-lourd de commandement T-90M cherchant à percer notre dispositif de défense Nord-Est.\n\nLe PC Tactique du Régiment Blindé sénégalais coordonne la manœuvre d\'encerclement au sol, mais il doit tenir face à sept vagues coordonnées soutenues par trois bunkers d\'avant-garde. Détruisez les lance-roquettes Grad dès leur apparition, neutralisez la défense antiaérienne et abattez le T-90M.',
    zoneTactics: [
      {
        zone: 'AXE NORD & EST · Bunkers d\'Avant-Garde & Ponts',
        threat: '3 bunkers fortifiés + colonnes de VCI et chars MBT',
        method: 'Démolissez les 3 bunkers dès les phases 1-2 au 105 mm pour réduire le feu constant sur le PC. Ensuite, verrouillez les ponts Est au 105 mm.',
        weapon: '105 MM M102',
      },
      {
        zone: 'SUD-EST · Raffinerie & Zones de Batterie Grad',
        threat: 'Multiples camions lance-roquettes Grad MLRS',
        method: 'Les Grad tirent par salves dévastatrices à 120 m ! Dès le message radio d\'artillerie, cliquez sur le radar vers la zone signalée et détruisez-les au 40 mm ou AGM-114 [G].',
        weapon: 'AGM-114 [G] / 40 MM',
      },
      {
        zone: 'OUEST · Gare Ferroviaire & Poche SAM',
        threat: 'Batteries antiaériennes SAM en binôme',
        method: 'Deux SAM actifs simultanément peuvent saturer vos leurres : détruisez immédiatement le premier au Missile Laser [G] puis achevez le second au 40 mm en gardant [F] prêt.',
        weapon: 'AGM-114 [G] + LEURRES [F]',
      },
      {
        zone: 'NORD · Approche du Boss Char T-90M (Phase 7)',
        threat: 'Char de Commandement T-90M (blindage 84 % + lanceur SAM intégré !)',
        method: 'N\'utilisez PAS le 25 mm ! Verrouillez le T-90M avec Autotrack [C], frappez en alternance Missile Laser [G] + obus de 105 mm [3], et gardez [F] prêt contre son propre missile SAM !',
        weapon: '105 MM + AGM-114 [G] + [C]',
      },
    ],
    engagementRules: [
      'Le Char de Commandement T-90M dispose de son propre lanceur sol-air : soyez prêt à larguer [F] même si aucun camion SAM n\'est présent !',
      'Neutralisez les camions Grad MLRS avant qu\'ils ne tirent plus d\'une salve sur le PC sénégalais.',
      'Recommandation Armurerie : Chargeur Étendu 40 mm + Charge Thermobarique 105 mm + Lance-Leurres IR niv. 2.',
    ],
    radioIntro:
      'PC Régiment Blindé Ferlo à DIAMBAR-130 : alerte rouge ! Brigade mécanisée, bunkers avancés et batteries Grad en approche sur les 4 secteurs. Feu à volonté !',
    bunkers: [
      { x: -125, z: -102 },
      { x: 128, z: 98 },
      { x: 124, z: -108 },
    ],
    waves: [
      {
        delay: 2,
        phase: 'PHASE 1 · AVANT-GARDE MÉCANISÉE & GRAD EST',
        tacticHint: 'EST : NEUTRALISEZ LE GRAD MLRS ET LES BUNKERS AU 105 MM',
        radio: 'PC Ferlo : avant-garde VCI au Nord et premier camion Grad MLRS à l\'Est ! Détruisez l\'artillerie et entamez les bunkers fortifiés !',
        groups: [{ type: 'apc', count: 3, side: 'N' }, { type: 'artillery', count: 1, side: 'E' }, { type: 'rpg', count: 4, side: 'S' }],
      },
      {
        delay: 32,
        phase: 'PHASE 2 · PERCÉE BLINDÉE OUEST & COUVERTURE SAM',
        tacticHint: 'SUD/OUEST : ABATTEZ LE SAM PUIS FRAPPEZ LES 2 CHARS AU 105 MM',
        radio: 'Officier Capteurs : deux chars lourds déboulent depuis la gare Ouest, couverts par une batterie SAM au Sud ! Attention au verrouillage RWR !',
        groups: [{ type: 'tank', count: 2, side: 'W' }, { type: 'sam', count: 1, side: 'S' }, { type: 'apc', count: 2, side: 'S' }, { type: 'infantry', count: 8, side: 'N' }],
      },
      {
        delay: 68,
        phase: 'PHASE 3 · ASSAUT D\'INFANTERIE MOTORISÉE SUR AL-QASR',
        tacticHint: 'INTERCEPTEZ LES 2 CAMIONS DE TROUPES AU 40 MM AVANT DÉBARQUEMENT !',
        radio: 'PC Ferlo : deux camions de transport foncent sur le périmètre depuis l\'Ouest et le Nord avec des pick-ups rapides ! Interceptez-les avant débarquement !',
        groups: [{ type: 'troop_truck', count: 2, side: 'W' }, { type: 'technical', count: 4, side: 'N' }, { type: 'rpg', count: 4, side: 'E' }],
      },
      {
        delay: 104,
        phase: 'PHASE 4 · DUEL D\'ARTILLERIE LOURDE',
        tacticHint: 'OUEST : 2 CAMIONS GRAD + 3 CHARS EST — UTILISEZ RADAR + 105 MM',
        radio: 'Alerte saturation ! Deux batteries Grad MLRS s\'installent à l\'Ouest pendant que trois chars lourds franchissent les ponts Est !',
        groups: [{ type: 'artillery', count: 2, side: 'W' }, { type: 'tank', count: 3, side: 'E' }, { type: 'sam', count: 1, side: 'N' }],
      },
      {
        delay: 144,
        phase: 'PHASE 5 · ÉTAU ANTIAÉRIEN ET BLINDÉ',
        tacticHint: '2 SAM ACTIFS : GARDEZ VOS LEURRES [F] ET FRAPPEZ AU MISSILE [G]',
        radio: 'Officier Tir : double menace SAM à l\'Est et à l\'Ouest ! Neutralisez les lanceurs sol-air avant de traiter la colonne VCI du Sud !',
        groups: [{ type: 'sam', count: 2, side: 'E' }, { type: 'apc', count: 4, side: 'S' }, { type: 'tank', count: 2, side: 'W' }, { type: 'infantry', count: 10, side: 'N' }],
      },
      {
        delay: 184,
        phase: 'PHASE 6 · BARRAGE DE PRÉPARATION AVANT LE BOSS',
        tacticHint: 'PRÉPAREZ 105 MM & AGM-114 : ÉCRASEZ LA GARDE AVANT LE T-90M !',
        radio: 'PC Ferlo : le Génie a consolidé nos défenses, mais les capteurs détectent une signature thermique colossale en approche au Nord ! Nettoyez la garde avancée !',
        groups: [{ type: 'artillery', count: 2, side: 'S' }, { type: 'tank', count: 2, side: 'N' }, { type: 'troop_truck', count: 1, side: 'E' }, { type: 'sam', count: 1, side: 'W' }],
      },
      {
        delay: 222,
        phase: 'PHASE 7 · CHAR DE COMMANDEMENT T-90M AU NORD !',
        tacticHint: 'BOSS T-90M : VERROUILLEZ [C], ENCHAÎNEZ 105 MM [3] + AGM [G] + LEURRES [F] !',
        radio: 'ALERTE MAXIMALE ! Le Char de Commandement T-90M s\'engage sur l\'autoroute Nord avec escorte lourde et SAM ! Concentrez vos 105 mm et Missiles Laser [G] dessus !',
        groups: [{ type: 'boss_tank', count: 1, side: 'N' }, { type: 'tank', count: 2, side: 'S' }, { type: 'sam', count: 2, side: 'E' }, { type: 'troop_truck', count: 1, side: 'W' }],
      },
    ],
    rewardCredits: 1850,
  },
  {
    id: 5,
    code: 'OP-05',
    name: 'Lion de la Téranga',
    theater: 'Zone Militaire n°1 · Côte Atlantique, Port Maritime & QG Interarmées (Dakar)',
    unit: 'État-Major Général des Armées Sénégalaises · Groupement Tactique Interarmées',
    estimatedDuration: '~7-8 min · 8 phases',
    gpsBase: { latDeg: 14, latMin: 41, latSec: 34, latHem: 'N', lonDeg: 17, lonMin: 26, lonSec: 48, lonHem: 'W' },
    type: 'defense',
    difficulty: 'CAUCHEMAR',
    mapLayout: 'dakar',
    biomeLabel: 'Côte Atlantique, Port Cargo & Dakar',
    allyLabel: 'QG INTERARMÉES SÉNÉGAL',
    allyHp: 1320,
    briefing:
      'Bataille nocturne décisive sur 8 phases épiques : l\'ennemi jette l\'intégralité de ses forces blindées, SAM, Grad MLRS et son Char de Commandement T-90M contre le QG Interarmées sénégalais.',
    story:
      '00h05 GMT — C\'est l\'heure de vérité pour la défense du territoire. Après leurs défaites à la Falémé, Kédougou, Bignona et dans le Ferlo, les forces hostiles ont rassemblé tous leurs bataillons blindés résiduels, leurs batteries antiaériennes et leur artillerie lourde pour un assaut nocturne désespéré sur le QG Interarmées commandant le corridor stratégique de Kidira.\n\n« On nous tue, on ne nous déshonore pas ! » — L\'Armée de l\'Air du Sénégal vous confie la supériorité aérienne absolue au-dessus de la vallée sur huit vagues d\'une intensité inédite. Maîtrisez le radar tactique 360°, vos leurres IR, le missile guidé laser et l\'obusier de 105 mm pour remporter la victoire finale.',
    zoneTactics: [
      {
        zone: 'PÉRIMÈTRE 360° · 4 Bunkers de Siège Ennemis',
        threat: 'Tir croisé permanent depuis 4 bunkers fortifiés aux angles',
        method: 'Profitez des fenêtres entre les salves de la phase 1 et 2 pour éliminer méthodiquement les 4 bunkers au 105 mm afin de préserver la santé du QG pour les phases 6 à 8.',
        weapon: '105 MM M102',
      },
      {
        zone: 'OUEST & EST · Saturation Sol-Air SAM (2 à 3 batteries)',
        threat: 'Tirs de missiles SAM rapprochés menaçant la coque du gunship',
        method: 'Gardez toujours un œil sur les points rouge vif du radar. Abattez immédiatement un SAM au Missile Laser [G] puis le suivant au 40 mm ; larguez [F] au moindre bip RWR.',
        weapon: 'AGM-114 [G] + 40 MM + [F]',
      },
      {
        zone: 'SUD & NORD · Batteries Grad MLRS & Colonnes de Chars',
        threat: 'Salves de roquettes + vagues de 3 à 4 chars lourds MBT',
        method: 'Frappez les Grad en priorité absolue puis utilisez les carrefours giratoires et dépôts [CARB.] pour toucher plusieurs chars simultanément avec la Charge Thermobarique 105 mm.',
        weapon: '105 MM THERMOBARIQUE',
      },
      {
        zone: 'ASSAUT FINAL (Phase 8) · T-90M + Garde Blindée & Artillerie',
        threat: 'Combinaison maximale : Boss T-90M + 3 MBT + 2 Grad + 2 SAM',
        method: 'Éliminez d\'abord les 2 SAM à l\'Est (pour libérer votre ciel), puis verrouillez le Boss T-90M au Tracking [C] et martelez-le au 105 mm + Missile AGM-114 [G] !',
        weapon: 'ARSENAL COMPLET + [C]',
      },
    ],
    engagementRules: [
      'Indispensable : améliorez au maximum vos leurres IR [F], le Calculateur FCC (Missile AGM) et l\'obusier 105 mm avant le décollage.',
      'Alternez en permanence entre le Radar 360° (clic rapide), le 105 mm (lourd), le 40 mm (SAM/Grad/VCI) et le 25 mm (nettoyage proche du QG).',
      'Le Génie Militaire sénégalais répare le QG et l\'appareil après les phases 3 et 6.',
    ],
    radioIntro:
      'Général EMGA à DIAMBAR-130 : toutes les unités sénégalaises comptent sur votre appui ce soir ! On nous tue, on ne nous déshonore pas — brisez cet assaut final !',
    bunkers: [
      { x: -128, z: -108 },
      { x: 132, z: -98 },
      { x: -122, z: 112 },
      { x: 126, z: 108 },
    ],
    waves: [
      {
        delay: 2,
        phase: 'PHASE 1 · OUVERTURE ANTIAÉRIENNE & RECONNAISSANCE BLINDÉE',
        tacticHint: '2 SAM OUEST : NEUTRALISEZ-LES VITE ET ENTAMEZ LES 4 BUNKERS !',
        radio: 'QG Interarmées : double batterie SAM détectée secteur Ouest avec deux chars lourds au Nord ! Sécurisez l\'espace aérien avant tout !',
        groups: [{ type: 'tank', count: 2, side: 'N' }, { type: 'sam', count: 2, side: 'W' }, { type: 'technical', count: 4, side: 'E' }],
      },
      {
        delay: 34,
        phase: 'PHASE 2 · ORAGE DE ROQUETTES GRAD & VCI',
        tacticHint: 'SUD : 2 CAMIONS GRAD MLRS ! FRAPPEZ AU 40 MM / MISSILE LASER [G]',
        radio: 'Alerte artillerie Sud ! Deux Grad MLRS ouvrent le feu pendant que quatre VCI et des équipes RPG attaquent le Nord et l\'Est !',
        groups: [{ type: 'artillery', count: 2, side: 'S' }, { type: 'apc', count: 4, side: 'N' }, { type: 'rpg', count: 5, side: 'E' }],
      },
      {
        delay: 70,
        phase: 'PHASE 3 · DÉBARQUEMENT DE COMMANDOS HOSTILES',
        tacticHint: 'OUEST/SUD : INTERCEPTEZ LES 3 TRANSPORTS DE TROUPES AU 40 MM !',
        radio: 'QG Interarmées : trois camions d\'assaut foncent vers nos portes avec un appui blindé ! Interceptez les transports avant le débarquement !',
        groups: [{ type: 'troop_truck', count: 3, side: 'W' }, { type: 'tank', count: 2, side: 'E' }, { type: 'sam', count: 1, side: 'S' }, { type: 'technical', count: 4, side: 'N' }],
      },
      {
        delay: 108,
        phase: 'PHASE 4 · MARÉE BLINDÉE SUR LES PONTS EST & OUEST',
        tacticHint: 'BLINDÉS LOURDS + SAM NORD : ENCHAÎNEZ 105 MM ET LEURRES [F]',
        radio: 'Officier Capteurs : trois chars lourds à l\'Ouest, deux batteries SAM au Nord et artillerie à l\'Est ! Le Génie répare nos défenses — tenez bon !',
        groups: [{ type: 'tank', count: 3, side: 'W' }, { type: 'sam', count: 2, side: 'N' }, { type: 'artillery', count: 2, side: 'E' }],
      },
      {
        delay: 148,
        phase: 'PHASE 5 · ENVELOPPEMENT PAR LA RAFFINERIE & AL-QASR',
        tacticHint: 'EXPLOITEZ LES DÉPÔTS [CARB.] POUR BRISER LA COLONNE SUD !',
        radio: 'QG Interarmées : assaut simultané depuis le quartier urbain et la raffinerie ! Quatre chars au Sud et deux SAM à l\'Est — feu nourri exigé !',
        groups: [{ type: 'tank', count: 4, side: 'S' }, { type: 'sam', count: 2, side: 'E' }, { type: 'apc', count: 4, side: 'W' }, { type: 'infantry', count: 10, side: 'N' }],
      },
      {
        delay: 190,
        phase: 'PHASE 6 · SATURATION ARTILLERIE & ANTI-AÉRIENNE',
        tacticHint: '3 GRAD MLRS + 2 SAM : UTILISEZ LE RADAR CLIQUABLE POUR BASCULER VITE !',
        radio: 'ALERTE ROUGE ! Trois batteries Grad et deux SAM cherchent à écraser le QG avant l\'assaut final ! Priorité absolue à l\'artillerie longue portée !',
        groups: [{ type: 'artillery', count: 3, side: 'W' }, { type: 'sam', count: 2, side: 'S' }, { type: 'tank', count: 2, side: 'N' }, { type: 'troop_truck', count: 2, side: 'E' }],
      },
      {
        delay: 232,
        phase: 'PHASE 7 · AVANT-GARDE DU BATAILLON DE COMMANDEMENT',
        tacticHint: 'NETTOYEZ LA GARDE BLINDÉE — BOSS T-90M IMMINENT AU NORD !',
        radio: 'EMGA Dakar : nous détectons le Char de Commandement T-90M en formation finale ! Le Génie parachève les réparations — écrasez sa garde rapprochée !',
        groups: [{ type: 'tank', count: 3, side: 'E' }, { type: 'apc', count: 4, side: 'N' }, { type: 'sam', count: 2, side: 'W' }, { type: 'rpg', count: 6, side: 'S' }],
      },
      {
        delay: 272,
        phase: 'PHASE 8 · ASSAUT FINAL — LION DE LA TÉRANGA !',
        tacticHint: 'BOSS T-90M AU NORD + 2 SAM EST : DÉTRUISEZ LES SAM PUIS PULVÉRISEZ LE T-90M !',
        radio: 'TOUTES UNITÉS SÉNÉGALAISES : le T-90M et l\'état-major ennemi s\'engagent pour l\'assaut ultime ! DIAMBAR-130, déchaînez l\'enfer de 105 mm et ramenez la victoire au Sénégal !',
        groups: [{ type: 'boss_tank', count: 1, side: 'N' }, { type: 'tank', count: 3, side: 'W' }, { type: 'artillery', count: 2, side: 'S' }, { type: 'sam', count: 2, side: 'E' }, { type: 'infantry', count: 8, side: 'N' }],
      },
    ],
    rewardCredits: 2800,
  },

  // ==================== ACTE II — LA CONTRE-OFFENSIVE (OP-06 à OP-08) ====================
  // Ces trois opérations prolongent la campagne après la victoire de Dakar :
  // les bataillons hostiles résiduels tentent une dernière manœuvre d'ensemble.
  {
    id: 6,
    code: 'OP-06',
    name: 'Tempête du Saloum',
    theater: 'Zone Militaire n°5 · Delta du Saloum, Bolongs & Îles (Fatick)',
    unit: 'Commandos Marine Sénégalais · Détachement « DELTA-4 »',
    estimatedDuration: '~6 min · 7 phases',
    gpsBase: { latDeg: 13, latMin: 47, latSec: 6, latHem: 'N', lonDeg: 16, lonMin: 30, lonSec: 42, lonHem: 'W' },
    type: 'extraction',
    difficulty: 'ÉLITE',
    mapLayout: 'casamance',
    biomeLabel: 'Mangroves, Bolongs & Forêt de Palmiers',
    allyLabel: 'COMMANDOS DELTA-4 / LZ SALOUM',
    allyHp: 1040,
    briefing:
      'Le détachement amphibie DELTA-4 est cloué dans les mangroves du Saloum après une infiltration nocturne. Rasez les 5 casemates qui verrouillent la clairière et couvrez l\'évacuation par hélicoptère avant que la marée ne ferme les bolongs.',
    story:
      '04h35 GMT — L\'opération « Tempête du Saloum » visait à démanteler un dépôt logistique hostile installé dans les bolongs du delta, au sud de Foundiougne. À l\'aube, la section du détachement DELTA-4 des Commandos Marine sénégalais a été repérée : cinq casemates bétonnées, montées sur les îlots de mangrove, interdisent désormais tout repli par eau et pilonnent la clairière où les nageurs de combat ont établi leur point de ralliement.\n\nLa marée descend : dans moins de sept phases, les bolongs seront impraticables et l\'extraction impossible. Votre appareil DIAMBAR-130 est seul en station au-dessus du delta. Démolissez les cinq bunkers, étouffez les vagues d\'assaut qui débouchent des villages de pêcheurs et des pirogues, puis couvrez l\'atterrissage du Puma « VAUTOUR-SÉNÉGAL 3 » sur la LZ.',
    zoneTactics: [
      {
        zone: 'COURONNE · 5 Casemates sur Îlots de Mangrove (NO / NE / SO / SE / SUD)',
        threat: 'Feu croisé de roquettes antichars sur la clairière de ralliement',
        method: 'Objectif n°1 : deux obus de 105 mm ou un AGM-114 [G] par casemate. Traitez-en une par phase, en profitant des silences entre les vagues, pour ne jamais laisser la LZ sous feu croisé.',
        weapon: '105 MM / AGM-114 [G]',
      },
      {
        zone: 'NORD & OUEST · Villages de Pêcheurs (Foundiougne, Toubacouta)',
        threat: 'Infanterie légère, RPG et pick-ups embarqués sur pistes de latérite',
        method: 'Les ruelles de pêcheurs sont étroites : le 25 mm en rafales de trois coups évite les ricochets sur les murs de banco. Le 40 mm est réservé aux regroupements sur les places.',
        weapon: '25 MM / 40 MM',
      },
      {
        zone: 'EST · Chenal, Embarcadères & Pirogues',
        threat: 'Vagues d\'assaut amphibie et camions de troupes sur la piste côtière',
        method: 'Frappez les embarcations AVANT qu\'elles n\'accostent (prime d\'interception) et coupez la piste côtière Est au 40 mm pour empêcher tout renfort d\'atteindre les bolongs.',
        weapon: '40 MM BOFORS',
      },
      {
        zone: 'SUD & CENTRE · Artillerie Côtière & Approche du Puma',
        threat: 'Grad MLRS démontés sur plates-formes + batteries SAM de couverture',
        method: 'Les Grad du Saloum tirent depuis des plateformes sur pilotis : un seul AGM-114 [G] suffit. Dès la phase 4, gardez le centre au 25 mm pendant que le Puma se pose.',
        weapon: 'AGM-114 [G] / 25 MM',
      },
    ],
    engagementRules: [
      'Les 5 casemates doivent être détruites : c\'est la condition de victoire, même après la dernière vague.',
      'Le Puma d\'extraction se présente en phase 4 : maintenez une bulle de 25 mm autour de la clairière jusqu\'à l\'embarquement.',
      'Les dépôts de carburant des villages peuvent nettoyer une vague entière d\'un seul obus de 40 mm.',
    ],
    radioIntro:
      'DELTA-4 au sol à DIAMBAR-130 : nous sommes accrochés dans les mangroves, cinq bunkers nous arrosent et la marée descend ! Ouvrez-nous la clairière, on ne peut plus sortir par les bolongs !',
    bunkers: [
      { x: -94, z: -82 },
      { x: 98, z: -76 },
      { x: -88, z: 92 },
      { x: 96, z: 88 },
      { x: -40, z: -120 },
    ],
    waves: [
      {
        delay: 3,
        phase: 'PHASE 1 · RÉVEIL DES CASEMATES & PATROUILLES DE PÊCHEURS',
        tacticHint: 'OUVREZ LE COMPTEUR BUNKERS AU 105 MM · 25 MM SUR LES PISTES',
        radio: 'DELTA-4 : ça tire de partout depuis les îlots ! Fantassins et pick-ups remontent les pistes de latérite au Nord. Commencez à casser du bunker !',
        groups: [{ type: 'infantry', count: 9, side: 'N' }, { type: 'technical', count: 3, side: 'W' }],
      },
      {
        delay: 34,
        phase: 'PHASE 2 · ASSAUT AMPHIBIE DEPUIS LE CHENAL EST',
        tacticHint: 'EST : INTERCEPTEZ LES EMBARCATIONS AVANT L\'ACCOSTAGE',
        radio: 'Officier Tir : mouvements suspects sur le chenal Est — embarcations chargées et VCI sur la piste côtière. Ne les laissez pas débarquer !',
        groups: [{ type: 'troop_truck', count: 2, side: 'E' }, { type: 'apc', count: 2, side: 'E' }, { type: 'rpg', count: 3, side: 'N' }],
      },
      {
        delay: 68,
        phase: 'PHASE 3 · COUVERTURE SOL-AIR SUR LES BOLONGS',
        tacticHint: 'SAM SUD : ABATTEZ-LA AU [G] AVANT L\'ARRIVÉE DU PUMA',
        radio: 'DELTA-4 : batterie sol-air qui s\'installe sur la plateforme Sud ! Elle veut fermer le ciel avant le Puma. Détruisez-la maintenant !',
        groups: [{ type: 'sam', count: 1, side: 'S' }, { type: 'tank', count: 1, side: 'W' }, { type: 'infantry', count: 8, side: 'S' }],
      },
      {
        delay: 104,
        phase: 'PHASE 4 · APPROCHE DU PUMA « VAUTOUR-SÉNÉGAL 3 »',
        tacticHint: 'LZ : NETTOYEZ LE CENTRE AU 25 MM · 105 MM SUR LES BLINDÉS AU LOIN',
        radio: 'Armée de l\'Air du Sénégal — VAUTOUR-3 : nous arrivons sur la clairière par le Sud, la mangrove nous masque. Dégagez le centre, on se pose !',
        groups: [{ type: 'apc', count: 3, side: 'S' }, { type: 'rpg', count: 4, side: 'E' }, { type: 'technical', count: 3, side: 'N' }],
      },
      {
        delay: 142,
        phase: 'PHASE 5 · ARTILLERIE SUR PILOTIS & CHARS DE RENFORT',
        tacticHint: 'SUD-EST : GRAD SUR PILOTIS — UN SEUL AGM [G] SUFFIT',
        radio: 'Officier Capteurs : deux pièces Grad démontées sur pilotis au Sud-Est et des chars lourds qui remontent la piste Ouest ! Priorité à l\'artillerie !',
        groups: [{ type: 'artillery', count: 2, side: 'E' }, { type: 'tank', count: 2, side: 'W' }, { type: 'sam', count: 1, side: 'N' }],
      },
      {
        delay: 182,
        phase: 'PHASE 6 · EMBARQUEMENT SOUS LE FEU',
        tacticHint: 'PROTÉGEZ LE PUMA : 25 MM PROCHE, 40 MM SUR LES CAMIONS',
        radio: 'DELTA-4 : blessés et matériel capturé à bord du Puma ! Les camions de troupes foncent sur la clairière par l\'Ouest — arrêtez-les au 40 mm !',
        groups: [{ type: 'troop_truck', count: 3, side: 'W' }, { type: 'apc', count: 3, side: 'S' }, { type: 'infantry', count: 10, side: 'N' }],
      },
      {
        delay: 222,
        phase: 'PHASE 7 · DÉCOLLAGE — DERNIER BARRAGE SUR LE DELTA',
        tacticHint: 'ULTIME PHASE : ACHEVEZ LES BUNKERS RESTANTS ET LES BLINDÉS DU CHENAL',
        radio: 'VAUTOUR-3 : DELTA-4 complet à bord, rotor à pleine puissance ! Nettoyez les derniers bunkers et blindés, on décolle dans trente secondes !',
        groups: [{ type: 'tank', count: 2, side: 'E' }, { type: 'artillery', count: 1, side: 'S' }, { type: 'sam', count: 1, side: 'W' }, { type: 'technical', count: 4, side: 'N' }, { type: 'infantry', count: 8, side: 'S' }],
      },
    ],
    rewardCredits: 2200,
  },
  {
    id: 7,
    code: 'OP-07',
    name: 'Colonne de Bakel',
    theater: 'Zone Militaire n°3 · Axe Kidira–Bakel (Vallée de la Falémé)',
    unit: 'Bataillon du Train & Escadron Blindé · Convoi « BAKEL-7 »',
    estimatedDuration: '~7 min · 7 phases',
    gpsBase: { latDeg: 14, latMin: 27, latSec: 21, latHem: 'N', lonDeg: 12, lonMin: 13, lonSec: 12, lonHem: 'W' },
    type: 'convoy',
    difficulty: 'VÉTÉRAN',
    mapLayout: 'faleme',
    biomeLabel: 'Vallée de la Falémé · Pistes de Latérite & Ponts',
    allyLabel: 'CONVOI SÉNÉGALAIS BAKEL-7',
    allyHp: 960,
    briefing:
      'Escortez le convoi BAKEL-7 — carburant, munitions et un groupe électrogène de campagne — sur toute la vallée jusqu\'au poste de Bakel. Sept embuscades échelonnées, dont deux barrages blindés et un nid de Grad, barrent la piste.',
    story:
      '05h50 GMT — La crue de la Falémé a coupé la piste secondaire : tout le ravitaillement du secteur Nord passe désormais par l\'axe unique Kidira–Bakel. Le convoi BAKEL-7, composé de trois camions sénégalais escortés par un escadron blindé, doit franchir 800 mètres de latérite exposée, entre la voie ferrée, les hameaux miniers et le vieux pont métallique.\n\nLes renseignements signalent sept dispositifs d\'embuscade préparés à l\'avance, dont un nid de lance-roquettes Grad et un double barrage de chars. Le convoi ne peut ni faire demi-tour ni attendre : l\'eau monte. Ouvrez la route, gardez les camions intacts et faites entrer BAKEL-7 dans l\'enceinte du poste.',
    zoneTactics: [
      {
        zone: 'OUEST · Voie Ferrée & Hameaux Miniers',
        threat: 'Infanterie embusquée dans les wagons, pick-ups rapides sur les talus',
        method: 'Balayez les talus au 25 mm devant la proue du convoi, par rafales de quatre coups. Les pick-ups qui déboulent des passages à niveau se traitent au 40 mm avant qu\'ils ne croisent la colonne.',
        weapon: '25 MM GATLING',
      },
      {
        zone: 'CENTRE · Pont Métallique sur la Falémé',
        threat: 'Chars lourds et VCI qui verrouillent le tablier + tireurs RPG sous les poutres',
        method: 'Le pont est un goulot : un obus de 105 mm posé devant la proue du char pendant qu\'il est ralenti sur le tablier suffit. Ne tirez jamais sur le tablier lui-même, le convoi doit passer.',
        weapon: '105 MM M102',
      },
      {
        zone: 'NORD-EST · Nid de Grad & Dépôts de Carburant',
        threat: 'Batteries Grad MLRS et colonnes de camions-citernes',
        method: 'Deux Grad actifs simultanément peuvent vider la santé du convoi en une salve : détruisez-en un au Missile Laser [G], l\'autre au 40 mm. Les citernes blanches en chaîne nettoient le reste.',
        weapon: 'AGM-114 [G] / 40 MM',
      },
      {
        zone: 'EST · Enceinte du Poste de Bakel',
        threat: 'Double barrage blindé et dernière vague d\'infanterie motorisée',
        method: 'Réservez deux obus de 105 mm pour les chars du barrage final et gardez le 25 mm pour les fantassins qui tentent de monter sur les camions à l\'arrêt.',
        weapon: '105 MM (LOIN) / 25 MM (PROCHE)',
      },
    ],
    engagementRules: [
      'Surveillez les balises stroboscopiques blanches des 3 camions BAKEL-7 : aucun tir lourd à moins de 40 m de la colonne.',
      'Intercepter un camion de troupes avant son débarquement supprime toute son escouade et sa prime est doublée.',
      'Deux Grad simultanés = largage de leurres [F] inutile : détruisez-les au sol, pas dans les airs.',
    ],
    radioIntro:
      'Convoi BAKEL-7 à DIAMBAR-130 : nous quittons Kidira, la piste est coupée derrière nous et l\'eau monte. Sept embuscades nous attendent jusqu\'au poste — ouvrez la route, on ne peut plus reculer !',
    waves: [
      {
        delay: 2,
        phase: 'PHASE 1 · SORTIE DE KIDIRA — TALUS DE LA VOIE FERRÉE',
        tacticHint: 'OUEST : BALAYEZ LES TALUS AU 25 MM DEVANT LA COLONNE',
        radio: 'BAKEL-7 : premiers pick-ups sur le talus de la voie ferrée et fantassins dans les wagons garés ! Le convoi accélère, dégagez devant !',
        groups: [{ type: 'infantry', count: 8, side: 'N' }, { type: 'technical', count: 3, side: 'W' }],
      },
      {
        delay: 30,
        phase: 'PHASE 2 · HAMEAUX MINIERS & TIREURS RPG',
        tacticHint: 'NORD : ZOOM 2X [E] POUR TRAQUER LES RPG ENTRE LES MURS',
        radio: 'Convoi BAKEL-7 : équipes RPG dans les hameaux miniers au Nord et camion de troupes qui descend du plateau Est ! Zoomez et frappez avant qu\'ils ne tirent !',
        groups: [{ type: 'rpg', count: 4, side: 'N' }, { type: 'troop_truck', count: 1, side: 'E' }, { type: 'infantry', count: 7, side: 'S' }],
      },
      {
        delay: 62,
        phase: 'PHASE 3 · BARRAGE BLINDÉ AVANT LE PONT',
        tacticHint: 'PONT : 105 MM DEVANT LA PROUE DES CHARS RALENTIS',
        radio: 'Officier Tir : deux chars lourds et des VCI tiennent l\'entrée du pont métallique ! 105 mm sur la proue, le convoi ne peut pas s\'arrêter !',
        groups: [{ type: 'tank', count: 2, side: 'E' }, { type: 'apc', count: 3, side: 'E' }, { type: 'rpg', count: 3, side: 'S' }],
      },
      {
        delay: 96,
        phase: 'PHASE 4 · NID DE GRAD SUR LA RIVE NORD',
        tacticHint: 'NORD-EST : DEUX GRAD — [G] SUR LE PREMIER, 40 MM SUR LE SECOND',
        radio: 'Alerte artillerie ! Deux Grad MLRS en batterie sur la rive Nord et citernes de carburant alignées à côté. Videz la zone avant la première salve !',
        groups: [{ type: 'artillery', count: 2, side: 'N' }, { type: 'sam', count: 1, side: 'E' }, { type: 'technical', count: 3, side: 'W' }],
      },
      {
        delay: 132,
        phase: 'PHASE 5 · GUET-APENS DANS LES GORGES DE LATÉRITE',
        tacticHint: 'SUD : CAMIONS DE TROUPES EN COLONNE — INTERCEPTEZ AU 40 MM',
        radio: 'BAKEL-7 : trois camions de troupes remontent la gorge Sud en colonne serrée ! Un seul obus de 40 mm bien placé au milieu peut tous les couper !',
        groups: [{ type: 'troop_truck', count: 3, side: 'S' }, { type: 'infantry', count: 9, side: 'S' }, { type: 'apc', count: 2, side: 'N' }],
      },
      {
        delay: 170,
        phase: 'PHASE 6 · DERNIER VERROU AVANT L\'ENCEINTE',
        tacticHint: 'EST : 2 CHARS + 2 SAM — LIBÉREZ LE CIEL PUIS MARTELEZ LES BLINDÉS',
        radio: 'PC Bakel : le convoi est à 200 mètres de nos portes ! Deux batteries SAM et deux chars barrent la piste Est. Abattez les SAM d\'abord, le convoi arrive !',
        groups: [{ type: 'sam', count: 2, side: 'E' }, { type: 'tank', count: 2, side: 'E' }, { type: 'rpg', count: 4, side: 'W' }],
      },
      {
        delay: 210,
        phase: 'PHASE 7 · ENTRÉE DU CONVOI DANS LE POSTE DE BAKEL',
        tacticHint: 'PHASE FINALE : PROTÉGEZ LES CAMIONS À L\'ARRÊT — 25 MM UNIQUEMENT AU CONTACT',
        radio: 'BAKEL-7 : nous franchissons la porte du poste ! Derniers assaillants au contact des camions — attention aux tirs amis, passez au 25 mm !',
        groups: [{ type: 'infantry', count: 10, side: 'N' }, { type: 'technical', count: 4, side: 'S' }, { type: 'tank', count: 1, side: 'E' }, { type: 'apc', count: 2, side: 'W' }],
      },
    ],
    rewardCredits: 2400,
  },
  {
    id: 8,
    code: 'OP-08',
    name: 'L\'Aube des Jambaar',
    theater: 'Zone Militaire n°2 · Couloir de Ranérou–Matam (Ferlo Oriental)',
    unit: 'Groupement Tactique Interarmées · PC Avancé « JAMBAAR »',
    estimatedDuration: '~8-9 min · 9 phases',
    gpsBase: { latDeg: 15, latMin: 18, latSec: 22, latHem: 'N', lonDeg: 13, lonMin: 58, lonSec: 4, lonHem: 'W' },
    type: 'defense',
    difficulty: 'CAUCHEMAR+',
    mapLayout: 'ferlo',
    biomeLabel: 'Désert Sahélien à l\'Aube · Dunes & Oasis',
    allyLabel: 'PC AVANCÉ JAMBAAR (FERLO)',
    allyHp: 1400,
    briefing:
      'La réserve stratégique ennemie — le « Bataillon Fantôme » — tente à l\'aube sa dernière percée sur le PC JAMBAAR. Neuf phases, quatre bunkers de siège, deux vagues de saturation Grad et le T-90M de commandement en clôture.',
    story:
      '05h20 GMT — Après leur défaite à Dakar, les états-majors hostiles ont rassemblé ce qui leur restait de blindés, d\'artillerie et de défense sol-air dans une ultime formation de rupture : le « Bataillon Fantôme ». Objectif : crever le dispositif sénégalais au point faible du Ferlo Oriental, entre Ranérou et Matam, et atteindre le fleuve avant le lever du soleil.\n\nLe PC Avancé « JAMBAAR » tient le carrefour avec deux compagnies d\'infanterie mécanisée et une batterie de 155 mm à court de munitions. Quatre bunkers de siège ont été montés pendant la nuit à 100 mètres des fils. Vous êtes le dernier appui feu disponible avant l\'aube. Neuf phases. Une seule ligne. Honneur et fidélité.',
    zoneTactics: [
      {
        zone: 'PÉRIMÈTRE 360° · 4 Bunkers de Siège Nocturnes',
        threat: 'Feu croisé permanent sur les remparts HESCO du PC',
        method: 'Traitez les 4 bunkers entre les phases 1 et 3 : deux obus de 105 mm chacun. Chaque bunker laissé debout coûte de la santé au PC pour les phases 7 à 9.',
        weapon: '105 MM M102',
      },
      {
        zone: 'EST & OUEST · Carrefours de Ranérou et Pistes de Dunes',
        threat: 'Colonnes mécanisées, transports de troupes et pick-ups',
        method: 'Laissez les colonnes s\'engager sur les carrefours avant de frapper au centre du regroupement : un obus de 105 mm thermobarique au milieu d\'un peloton de VCI vaut trois tirs séparés.',
        weapon: '105 MM THERMOBARIQUE',
      },
      {
        zone: 'NORD · Oasis & Poche Sol-Air',
        threat: 'Batteries SAM en binôme et artillerie Grad démontée',
        method: 'Deux SAM simultanés saturent vos leurres : abattez-en un au Missile Laser [G] immédiatement, achevez le second au 40 mm en gardant [F] armé.',
        weapon: 'AGM-114 [G] + 40 MM + [F]',
      },
      {
        zone: 'PHASE 9 · Autoroute du Ferlo — Char T-90M de Commandement',
        threat: 'Boss T-90M (blindage 84 %) escorté de 3 MBT et 2 SAM',
        method: 'Libérez d\'abord le ciel (2 SAM à l\'Est), verrouillez le T-90M au Tracking [C], puis alternez 105 mm [3] et AGM-114 [G]. Le 25 mm ne sert à rien contre lui.',
        weapon: 'ARSENAL COMPLET + [C]',
      },
    ],
    engagementRules: [
      'Neuf phases : gérez vos recharge de 105 mm. Un obus tiré sur un fantassin est un obus perdu pour la phase suivante.',
      'Le Génie sénégalais répare le PC après les phases 3 et 6 — ces deux fenêtres sont vos seules respirations.',
      'Le T-90M embarque son propre lanceur sol-air : gardez [F] prêt même sans camion SAM au radar.',
    ],
    radioIntro:
      'PC JAMBAAR à DIAMBAR-130 : c\'est la dernière nuit avant l\'aube et le Bataillon Fantôme arrive sur les quatre axes. Quatre bunkers nous étranglent déjà. On tient le carrefour, mais sans vous on ne voit pas le soleil se lever.',
    bunkers: [
      { x: -125, z: -102 },
      { x: 128, z: 98 },
      { x: 124, z: -108 },
      { x: -128, z: 104 },
    ],
    waves: [
      {
        delay: 2,
        phase: 'PHASE 1 · OUVERTURE — RECONNAISSANCE BLINDÉE ET BUNKERS',
        tacticHint: 'ENGAGEZ LES 4 BUNKERS AU 105 MM · 40 MM SUR LES VCI',
        radio: 'PC JAMBAAR : éclaireurs blindés au Nord et à l\'Ouest, et les quatre bunkers ouvrent le feu sur nos remparts ! Cassez ces casemates, on ne peut pas lever la tête !',
        groups: [{ type: 'apc', count: 3, side: 'N' }, { type: 'technical', count: 4, side: 'W' }, { type: 'infantry', count: 8, side: 'S' }],
      },
      {
        delay: 32,
        phase: 'PHASE 2 · DOUBLE POCHE SOL-AIR À L\'EST',
        tacticHint: '2 SAM EST : [G] SUR L\'UN, 40 MM SUR L\'AUTRE, [F] ARMÉ',
        radio: 'Officier Capteurs : deux batteries sol-air à l\'Est cherchent à nous chasser du ciel ! Ne les laissez pas tirer en binôme — traitez-en une tout de suite !',
        groups: [{ type: 'sam', count: 2, side: 'E' }, { type: 'tank', count: 2, side: 'W' }, { type: 'rpg', count: 4, side: 'N' }],
      },
      {
        delay: 66,
        phase: 'PHASE 3 · PREMIÈRE SATURATION GRAD SUR LE CARREFOUR',
        tacticHint: 'SUD : 2 GRAD MLRS — DÉTRUISEZ-LES AVANT LA DEUXIÈME SALVE',
        radio: 'Alerte artillerie ! Deux Grad en batterie au Sud et camions de troupes sur la piste Ouest ! Le Génie profite de l\'accalmie pour réparer — couvrez-le !',
        groups: [{ type: 'artillery', count: 2, side: 'S' }, { type: 'troop_truck', count: 2, side: 'W' }, { type: 'apc', count: 3, side: 'E' }],
      },
      {
        delay: 102,
        phase: 'PHASE 4 · MARÉE BLINDÉE SUR LES DEUX CARREFOURS',
        tacticHint: 'EST/OUEST : LAISSEZ LES COLONNES SE REGROUPER PUIS 105 MM THERMOBARIQUE',
        radio: 'PC JAMBAAR : trois chars lourds à l\'Ouest et une colonne de VCI à l\'Est ! Ils se regroupent aux carrefours — c\'est là qu\'il faut les frapper !',
        groups: [{ type: 'tank', count: 3, side: 'W' }, { type: 'apc', count: 4, side: 'E' }, { type: 'infantry', count: 9, side: 'N' }],
      },
      {
        delay: 140,
        phase: 'PHASE 5 · INFILTRATION DANS LES DUNES NORD',
        tacticHint: 'NORD : FANTASSINS ET RPG DANS LES DUNES — 25 MM EN RAFALES COURTES',
        radio: 'Sentinelle avancée : silhouettes nombreuses dans les dunes Nord, ils rampent vers nos fils ! Passez au 25 mm, mais attention aux tirs longs dans le sable.',
        groups: [{ type: 'infantry', count: 12, side: 'N' }, { type: 'rpg', count: 5, side: 'N' }, { type: 'technical', count: 4, side: 'S' }],
      },
      {
        delay: 180,
        phase: 'PHASE 6 · BOMBARDEMENT DE SATURATION SUR LE PC',
        tacticHint: '3 GRAD + 2 SAM : RADAR CLIQUABLE, PRIORITÉ ARTILLERIE',
        radio: 'ALERTE ROUGE ! Trois batteries Grad et deux SAM pilonnent le PC avant l\'assaut final ! Artillerie en priorité absolue, le Génie répare une dernière fois !',
        groups: [{ type: 'artillery', count: 3, side: 'E' }, { type: 'sam', count: 2, side: 'S' }, { type: 'tank', count: 2, side: 'W' }, { type: 'troop_truck', count: 2, side: 'N' }],
      },
      {
        delay: 222,
        phase: 'PHASE 7 · ASSAUT COMBINÉ SUR LES QUATRE AXES',
        tacticHint: '360° : ENCHAÎNEZ RADAR, 105 MM ET 40 MM SANS TEMPS MORT',
        radio: 'PC JAMBAAR : ils attaquent partout à la fois ! Quatre chars, quatre VCI, de l\'infanterie au Sud. On tient les fils, mais on a besoin de vous maintenant !',
        groups: [{ type: 'tank', count: 4, side: 'S' }, { type: 'apc', count: 4, side: 'W' }, { type: 'infantry', count: 10, side: 'E' }, { type: 'rpg', count: 5, side: 'N' }],
      },
      {
        delay: 266,
        phase: 'PHASE 8 · AVANT-GARDE DU BATAILLON FANTÔME',
        tacticHint: 'NETTOYEZ LA GARDE — LE T-90M ARRIVE PAR L\'AUTOROUTE NORD',
        radio: 'EMGA Dakar : signature thermique colossale sur l\'autoroute Nord — le T-90M de commandement du Bataillon Fantôme ! Brisez sa garde avant qu\'il ne se présente !',
        groups: [{ type: 'tank', count: 3, side: 'N' }, { type: 'sam', count: 2, side: 'E' }, { type: 'artillery', count: 1, side: 'W' }, { type: 'infantry', count: 9, side: 'S' }],
      },
      {
        delay: 312,
        phase: 'PHASE 9 · L\'AUBE DES JAMBAAR — T-90M DE COMMANDEMENT',
        tacticHint: 'BOSS FINAL : SAM D\'ABORD, PUIS [C] + 105 MM [3] + AGM [G] + LEURRES [F]',
        radio: 'TOUTES UNITÉS : le soleil se lève sur le Ferlo et le T-90M s\'engage avec sa dernière escorte ! DIAMBAR-130, c\'est l\'instant — pour le Sénégal, déchaînez tout !',
        groups: [{ type: 'boss_tank', count: 1, side: 'N' }, { type: 'tank', count: 3, side: 'E' }, { type: 'sam', count: 2, side: 'E' }, { type: 'artillery', count: 2, side: 'S' }, { type: 'infantry', count: 10, side: 'W' }],
      },
    ],
    rewardCredits: 3400,
  },
];

export const SURVIVAL_CONFIG = {
  id: 0,
  code: 'SURVIE',
  name: 'Veille du Sahel — Vagues Infinies',
  theater: 'Zone Militaire n°4 · Poste Avancé Diambar (Défense Continue)',
  unit: 'Forces Armées Sénégalaises · Garnison de Veille',
  gpsBase: { latDeg: 14, latMin: 41, latSec: 34, latHem: 'N', lonDeg: 17, lonMin: 26, lonSec: 48, lonHem: 'W' },
  type: 'survival',
  mapLayout: 'dakar',
  allyLabel: 'POSTE AVANCÉ SÉNÉGAL',
  allyHp: 1100,
  radioIntro:
    'Opération Veille du Sahel activée ! Défendez le Poste Avancé sénégalais le plus longtemps possible. Surveillez le radar 360° et préparez vos leurres [F] dès la vague 3 !',
};
