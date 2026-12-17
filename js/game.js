// SPECTRE-130 — Boucle de jeu 60 FPS v2 (Campagne 8 missions, Survie, SAM/Leurres, Hélico LZ, Médailles & Radar)

import * as THREE from '../assets/vendor/three.module.js';
import { CAMPAIGN_MISSIONS, SURVIVAL_CONFIG, MEDALS_CATALOG, DIFFICULTIES, getSystemStats } from './config.js';
import { FlirRenderer } from './flirRenderer.js';
import { OrbitalCamera } from './camera.js';
import { TacticalWorld } from './world.js';
import { EntityManager } from './entities.js';
import { WeaponSystem } from './weapons.js';
import { EngineOrchestrator } from '../src/ts/adapters.ts';

const RADIO_KILL_CALLOUTS = [
  'Impact direct ! Cible neutralisée.',
  'Cible détruite, beau tir SPECTRE-1 !',
  'Confirmation visuelle : hostile hors combat.',
  'Dans le mille ! Zone nettoyée.',
  'Élimination confirmée, poursuivez le soutien.',
];

const RADIO_MULTIKILL_CALLOUTS = [
  'Boom ! En plein dans le mille ! Multiples cibles pulvérisées !',
  'Superbe impact ! Ils n\'ont rien vu venir !',
  'Direct au but ! Colonne ennemie anéantie !',
  'Tir dévastateur ! Continuez le déluge de feu !',
];

export class GunshipGame {
  constructor({ canvas, hud, audio, controls, storage, onGameEnd, onPauseToggle }) {
    this.canvas = canvas;
    this.hud = hud;
    this.audio = audio;
    this.controls = controls;
    this.storage = storage;
    this.onGameEnd = onGameEnd;
    this.onPauseToggle = onPauseToggle;

    this.scene = new THREE.Scene();
    this.flir = new FlirRenderer(canvas);
    this.orbitalCamera = new OrbitalCamera(window.innerWidth / Math.max(1, window.innerHeight));
    this.world = new TacticalWorld(this.scene);
    this.entities = new EntityManager(this.scene);
    this.weapons = new WeaponSystem(
      this.scene,
      this.audio,
      this.orbitalCamera,
      this.flir,
      this.world,
      this.entities
    );

    // Orchestrateur TypeScript Strict v3.0 : pas fixe 120 Hz + DRS + Gamepad API + WebWorker/WASM Data Bridge
    const isMobileHost = Boolean(this.storage?.isNativeApp || this.controls?.isTouchDevice);
    this.isMobileHost = isMobileHost;
    this._qualityTier = isMobileHost ? 'balanced' : 'high';
    this._pauseIdleAccum = 0;
    this.engine = new EngineOrchestrator(this.entities, this.world, isMobileHost);
    this._gamepadFiring = false;
    this._gamepadConnected = false;

    // Callbacks Shadow Company AC-130 : recul visuel réticule + haptique manette + annonces équipage 105 mm
    this._crew105Cooldown = 0;
    this.weapons.onWeaponFired = (weaponId) => {
      this.hud.triggerWeaponKick?.(weaponId);
      if (this._gamepadConnected) {
        if (weaponId === 'gbu39') this.engine.gamepad.rumble(260, 0.85, 1.0);
        else if (weaponId === '105mm') this.engine.gamepad.rumble(220, 0.75, 1.0);
        else if (weaponId === '40mm') this.engine.gamepad.rumble(110, 0.4, 0.65);
        else if (weaponId === '30mm') this.engine.gamepad.rumble(70, 0.28, 0.45);
        else this.engine.gamepad.rumble(35, 0.16, 0.22);
      }
      if (weaponId === 'gbu39' && !this.spottedTarget) {
        this.emitRadio('Bombe planante GBU-39 larguée ! Impact thermobarique imminent !', 'info', true, { urgent: false });
      } else if (weaponId === '105mm' && this._crew105Cooldown <= 0 && !this.spottedTarget) {
        this._crew105Cooldown = 14;
        const lines = ['Obus 105 parti !', 'Tir 105 en vol, attention à l\'impact !'];
        this.emitRadio(lines[Math.floor(Math.random() * lines.length)], 'info', true, { urgent: false });
      }
    };
    this.weapons.onWeaponReloaded = (weaponId) => {
      if (weaponId === '105mm') {
        this.hud.flashBanner('OBUSIER 105 MM · PRÊT AU TIR');
        if (this._crew105Cooldown <= 6 && !this.spottedTarget) {
          this.emitRadio('105 prête, feu à volonté !', 'confirm', true, { urgent: false });
        }
      } else if (weaponId === 'gbu39') {
        this.hud.flashBanner('BOMBE GBU-39 SDB · PARÉE EN SOUTE');
      }
    };
    this.weapons.onWeaponSwitched = (weaponId) => {
      const labels = {
        '25mm': 'GAU-12 25 MM · SÛR PRÈS ALLIÉS',
        '30mm': 'GAU-23/A 30 MM BUSHMASTER · ARMÉ',
        '40mm': 'BOFORS L/60 40 MM · ARMÉ',
        '105mm': 'OBUSIER M102 105 MM · ARMÉ',
        gbu39: 'GBU-39 SDB CLUSTER · ARMÉE',
      };
      if (labels[weaponId]) this.hud.flashBanner(labels[weaponId]);
    };

    this.state = 'ATTRACT';
    this.mode = 'survival';
    this.mission = SURVIVAL_CONFIG;

    this.score = 0;
    this.creditsEarned = 0;
    this.kills = 0;
    this.tanksKilledRun = 0;
    this.missilesFlaredRun = 0;
    this.wave = 1;
    this.totalWaves = 0;
    this.elapsedMission = 0;
    this.waveTimer = 0;
    this.nextWaveIndex = 0;
    this.pendingSpawns = [];
    this.comboCount = 0;
    this.comboTimer = 0;
    this.radioCooldown = 0;
    this.rocketWarningCooldown = 0;
    this.friendlyWarnCooldown = 0;
    this.rwrBeepTimer = 0;
    this.gunshipHp = 100;
    this.gunshipMaxHp = 100;
    this.sysStats = getSystemStats(this.storage.profile.upgrades);
    this.difficulty = DIFFICULTIES.standard;
    this.trackedTarget = null;
    this.spottedTarget = null;
    this.spotterCooldown = 3.0;
    this._announcedEnemyIds = new Set();
    this.killsByWeapon = { '25mm': 0, '30mm': 0, '40mm': 0, '105mm': 0, gbu39: 0, other: 0 };
    this.ricochetWarnCooldown = 0;
    this.newMedalsRun = [];

    this.aimGroundPoint = new THREE.Vector3(0, 0, 0);
    this.lastFrameTime = performance.now();
    this.fpsSmoothed = 60;

    this.applySettings(this.storage.settings);
    this.setupAttractScene();
    this.handleResize();
    const onViewportChange = () => {
      this.handleResize();
      // Sur Android WebView, les nouvelles dimensions après rotation arrivent parfois avec ~120-200 ms de délai
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => this.handleResize(), 180);
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);

    this._raf = requestAnimationFrame((ts) => this.loop(ts));
  }

  applySettings(settings) {
    if (!settings) return;
    this.audio.applySettings(settings);
    this.flir.setPalette(settings.flirPalette || 'classic');
    const q = settings.quality || (this.isMobileHost ? 'balanced' : 'high');
    this._qualityTier = q;
    this.flir.setQuality(q);
    this.engine?.setQualityTier(q);
    this.world.setShadowQuality?.(q, this.isMobileHost);
    if (settings.visualMode) {
      this.setVisualMode(settings.visualMode, false);
    }
    this.orbitalCamera.setShakeMultiplier(settings.shakeLevel ?? 1.0);
    this.controls.setSensitivity(settings.sensitivity ?? 1.0);
    this.hud.setRadarVisible(settings.showRadar !== false);
    this.difficulty = DIFFICULTIES[settings.difficulty] || DIFFICULTIES.standard;
    this.weapons.aimAssistStrength =
      this.difficulty.id === 'realistic'
        ? 0
        : this.difficulty.id === 'veteran'
        ? 0.48
        : this.controls.isTouchDevice
        ? 0.85
        : 0.72;
  }

  setupAttractScene(biomeOverride = null) {
    this.state = 'ATTRACT';
    const biome = biomeOverride || this.storage.settings?.survivalBiome || 'dakar';
    this.world.build(biome);
    this.entities.clear();
    this.weapons.reset(this.storage.profile.upgrades);
    this.orbitalCamera.reset(0, 0);
    const savedMode = this.storage.settings?.visualMode || 'DAY';
    this.setVisualMode(savedMode, false);
    this.hud.setVisible(false);

    // Véhicules de démonstration placés sur routes valides du biome sélectionné !
    if (biome === 'faleme' && this.world.convoyWaypoints.length >= 2) {
      this.entities.spawnAlliedConvoy(this.world.convoyWaypoints, 1000);
      this.orbitalCamera.reset(-90, -10);
    } else {
      this.entities.spawnAlliedBaseObjective(0, 0, 1000, biome === 'dakar' ? 'QG EMGA DAKAR' : 'POSTE DIAMBAR');
    }
    const demoSpecs = [
      ['technical', 'N', true],
      ['apc', 'E', true],
      ['tank', 'S', true],
      ['infantry', 'W', false],
    ];
    for (const [type, side, isVeh] of demoSpecs) {
      const plan = this.world.getApproachPlan(side, isVeh);
      const mid = plan.route[Math.min(1, plan.route.length - 1)] || plan;
      this.entities.spawnEnemy(type, mid.x, mid.z, 1, plan.route);
    }
  }

  startCampaignMission(missionId) {
    const mission = CAMPAIGN_MISSIONS.find((m) => m.id === missionId) || CAMPAIGN_MISSIONS[0];
    this.mode = 'campaign';
    this.mission = mission;
    this.beginSortie();
  }

  startSurvival() {
    this.mode = 'survival';
    const selectedBiome = this.storage.settings?.survivalBiome || SURVIVAL_CONFIG.mapLayout || 'dakar';
    this.mission = {
      ...SURVIVAL_CONFIG,
      mapLayout: selectedBiome === 'faleme' ? 'kedougou' : selectedBiome,
    };
    this.beginSortie();
  }

  beginSortie() {
    this.audio.unlock();
    this.audio.startEngine();

    this.sysStats = getSystemStats(this.storage.profile.upgrades);
    this.difficulty = DIFFICULTIES[this.storage.settings?.difficulty] || DIFFICULTIES.standard;
    this.weapons.aimAssistStrength =
      this.difficulty.id === 'realistic'
        ? 0
        : this.difficulty.id === 'veteran'
        ? 0.48
        : this.controls.isTouchDevice
        ? 0.85
        : 0.72;
    this.gunshipMaxHp = this.sysStats.gunshipMaxHp;
    this.gunshipHp = this.gunshipMaxHp;

    this.state = 'PLAYING';
    this.score = 0;
    this.creditsEarned = 0;
    this.kills = 0;
    this.tanksKilledRun = 0;
    this.missilesFlaredRun = 0;
    this.killsByWeapon = { '25mm': 0, '30mm': 0, '40mm': 0, '105mm': 0, gbu39: 0, other: 0 };
    this.trackedTarget = null;
    this.spottedTarget = null;
    this.spotterCooldown = 3.2;
    this._announcedEnemyIds = new Set();
    this.ricochetWarnCooldown = 0;
    this.newMedalsRun = [];
    this.wave = 1;
    this.elapsedMission = 0;
    this.lastWaveStartTime = 0;
    this.waveTimer = 2.5;
    this.nextWaveIndex = 0;
    this.pendingSpawns = [];
    this.comboCount = 0;
    this.comboTimer = 0;
    this.radioCooldown = 0;
    this.rwrBeepTimer = 0;
    this.chopperTouchdownAnnounced = false;
    this.engine?.scheduler.reset();

    this.world.build(this.mission.mapLayout || 'fob');
    this.entities.clear();
    this.weapons.reset(this.storage.profile.upgrades);
    this.setVisualMode(this.storage.settings?.visualMode || 'DAY', false);
    if (this.mission.gpsBase) {
      this.orbitalCamera.setGpsBase?.(this.mission.gpsBase);
    }

    const scaledAllyHp = Math.round(this.mission.allyHp * this.sysStats.allyHpMultiplier);
    if (this.mission.type === 'convoy') {
      this.entities.spawnAlliedConvoy(this.world.convoyWaypoints, scaledAllyHp);
      this.orbitalCamera.reset(-335, 110);
    } else {
      this.entities.spawnAlliedBaseObjective(0, 0, scaledAllyHp, this.mission.allyLabel);
      this.orbitalCamera.reset(0, 0);
    }

    if (Array.isArray(this.mission.bunkers)) {
      for (const b of this.mission.bunkers) {
        this.entities.spawnEnemy('bunker', b.x, b.z, 1.0);
      }
    }

    // Les bunkers ne font partie d'aucune vague : ils sont l'objectif permanent
    // de la mission et conditionnent la victoire (voir evaluateMissionOutcome).
    this.bunkerTotal = Array.isArray(this.mission.bunkers) ? this.mission.bunkers.length : 0;
    this.bunkerObjectiveWarned = false;
    this.bunkerPromptCooldown = 0;
    this.hud.setObjective(0);

    if (this.mode === 'campaign') {
      this.totalWaves = this.mission.waves.length;
    } else {
      this.totalWaves = 0;
      this.scheduleSurvivalWave(1);
    }

    this.controls.reset();
    this.hud.setVisible(true);
    this.hud.resetFeed();
    this.hud.setMissionHeader(this.mission.name, this.mission.allyLabel, this.mode);
    this.hud.flashBanner(`AN/AAQ-26 FLIR EN LIGNE · ${this.difficulty.label}`);
    this.emitRadio(this.mission.radioIntro, 'briefing', true);
  }

  setPaused(paused) {
    if (this.state !== 'PLAYING' && this.state !== 'PAUSED') return;
    this.state = paused ? 'PAUSED' : 'PLAYING';
    this.controls.firing = false;
    this.audio.setEngineMuted(paused);
    if (this.onPauseToggle) this.onPauseToggle(paused);
  }

  setVisualMode(mode = 'DAY', announce = true) {
    const applied = this.flir.setMode(mode);
    this.world.setVisualMode?.(applied);
    this.entities.setVisualMode?.(applied);
    this.storage.saveSettings({ visualMode: applied });
    if (applied === 'WHOT' || applied === 'BHOT') {
      this.storage.profile.preferred_flir = applied;
      this.storage.saveLocalProfile(this.storage.profile);
    }
    if (announce) {
      this.audio.playFlirToggle();
      const label =
        applied === 'DAY'
          ? 'CAMÉRA OPTIQUE : EFFET JOUR (COULEUR EO)'
          : applied === 'WHOT'
          ? 'FLIR THERMIQUE : WHITE HOT'
          : 'FLIR THERMIQUE : BLACK HOT';
      this.hud.flashBanner(label);
    }
    return applied;
  }

  toggleFlir() {
    const next = this.flir.toggleMode();
    return this.setVisualMode(next, true);
  }

  toggleDayMode() {
    const next = this.flir.toggleDayMode();
    return this.setVisualMode(next, true);
  }

  cycleZoom(dir = 1) {
    const z = this.orbitalCamera.cycleZoom(dir);
    if (z.factor > 1) {
      this.orbitalCamera.focusOnWorldPoint(this.aimGroundPoint);
    }
    this.flir.triggerZoomPulse?.();
    this.audio.playZoom();
    return z;
  }

  toggleRadar() {
    const next = !this.hud.radarVisible;
    this.hud.setRadarVisible(next);
    this.storage.saveSettings({ showRadar: next });
    this.audio.playUiClick?.();
  }

  snapCameraToWorld(x, z) {
    if (this.state !== 'PLAYING') return;
    this.trackedTarget = null;
    this.orbitalCamera.focusOnWorldPoint(new THREE.Vector3(x, 0, z));
    this.audio.playUiClick?.();
  }

  /**
   * Oriente immédiatement la caméra vers l'ennemi actuellement désigné par la voix FCO
   */
  focusSpottedEnemy() {
    if (this.state !== 'PLAYING') return;
    const e = this.spottedTarget?.enemy;
    if (!e || !e.alive) return;
    this.trackedTarget = e;
    this.orbitalCamera.focusOnWorldPoint(new THREE.Vector3(e.x, 0, e.z));
    this.audio.playAutotrackLock?.(true);
    this.hud.flashBanner(`CAMÉRA SUR CIBLE FCO · ${this.spottedTarget.shortTag}`);
  }

  // ==================== OFFICIER DE CONTRÔLE DE TIR (VOIX + POINTEUR ENNEMI) ====================

  getEnemySpotMeta(enemy) {
    const map = {
      boss_tank: { spoken: 'char lourd de commandement T-90M', shortTag: 'BOSS T-90M', weapon: '105 MM / AGM', weaponSpoken: '105 mm ou missile laser', prio: 100, urgent: true },
      sam: { spoken: 'batterie antiaérienne SAM', shortTag: 'SAM AA', weapon: '40 MM / 105 MM', weaponSpoken: '40 mm en priorité', prio: 92, urgent: true },
      artillery: { spoken: 'lance-roquettes Grad', shortTag: 'GRAD MLRS', weapon: '40 MM / 105 MM', weaponSpoken: '40 mm ou 105 mm', prio: 86, urgent: true },
      tank: { spoken: 'char blindé', shortTag: 'CHAR T-72', weapon: '105 MM', weaponSpoken: '105 mm', prio: 78, urgent: false },
      troop_truck: { spoken: 'camion de troupes', shortTag: 'TRANSPORT', weapon: '40 MM', weaponSpoken: '40 mm avant débarquement', prio: 72, urgent: false },
      bunker: { spoken: 'bunker fortifié', shortTag: 'BUNKER', weapon: '105 MM', weaponSpoken: '105 mm', prio: 68, urgent: false },
      apc: { spoken: 'blindé VCI', shortTag: 'VCI BLINDÉ', weapon: '40 MM', weaponSpoken: '40 mm', prio: 62, urgent: false },
      technical: { spoken: 'pick-up armé', shortTag: 'PICK-UP', weapon: '25 MM / 40 MM', weaponSpoken: '25 mm ou 40 mm', prio: 46, urgent: false },
      rpg: { spoken: 'tireur RPG antichar', shortTag: 'RPG', weapon: '25 MM', weaponSpoken: '25 mm', prio: 42, urgent: false },
      infantry: { spoken: 'groupe d\'infanterie', shortTag: 'INFANTERIE', weapon: '25 MM', weaponSpoken: '25 mm', prio: 28, urgent: false },
    };
    return map[enemy.type] || { spoken: 'cible hostile', shortTag: 'HOSTILE', weapon: '40 MM', weaponSpoken: '40 mm', prio: 30, urgent: false };
  }

  getSectorText(x, z) {
    if (Math.hypot(x, z) < 42) return 'au centre';
    // Nord = -Z, Sud = +Z, Est = +X, Ouest = -X
    const deg = ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
    if (deg < 22.5 || deg >= 337.5) return 'au Nord';
    if (deg < 67.5) return 'au Nord-Est';
    if (deg < 112.5) return 'à l\'Est';
    if (deg < 157.5) return 'au Sud-Est';
    if (deg < 202.5) return 'au Sud';
    if (deg < 247.5) return 'au Sud-Ouest';
    if (deg < 292.5) return 'à l\'Ouest';
    return 'au Nord-Ouest';
  }

  getScreenCue(enemy) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const p = this.orbitalCamera.worldToScreen(new THREE.Vector3(enemy.x, 4, enemy.z), w, h);
    let dx = p.x - w * 0.5;
    let dy = p.y - h * 0.5;
    if (!p.visible) { dx = -dx; dy = -dy; }
    const dist = Math.hypot(dx, dy);
    if (p.visible && dist < Math.min(w, h) * 0.22) return '';
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx < 0 ? ', à gauche' : ', à droite';
    }
    return dy < 0 ? ', vers le haut' : ', vers le bas';
  }

  spotEnemyTarget(enemy, { forceUrgent = false, dangerNearAlly = false } = {}) {
    if (!enemy || !enemy.alive) return;
    const meta = this.getEnemySpotMeta(enemy);
    const sector = this.getSectorText(enemy.x, enemy.z);
    const cue = this.getScreenCue(enemy);
    const urgent = Boolean(forceUrgent || meta.urgent || dangerNearAlly);

    let msg;
    if (dangerNearAlly) {
      msg = `Attention ! ${meta.spoken.charAt(0).toUpperCase() + meta.spoken.slice(1)} au contact de nos forces ${sector}${cue} ! Feu au ${meta.weaponSpoken} !`;
    } else if (enemy.type === 'sam') {
      msg = `Alerte ! Batterie SAM repérée ${sector}${cue} ! Neutralisez au ${meta.weaponSpoken} !`;
    } else if (enemy.type === 'boss_tank') {
      msg = `Contact prioritaire ! Char lourd T-90M ${sector}${cue} ! Passez au ${meta.weaponSpoken} !`;
    } else if (enemy.type === 'artillery') {
      msg = `Lance-roquettes Grad repéré ${sector}${cue} ! Détruisez-le au ${meta.weaponSpoken} !`;
    } else {
      msg = `Contact ${meta.spoken} ${sector}${cue} — engagez au ${meta.weaponSpoken} !`;
    }

    const maxTimer = urgent ? 6.8 : 5.8;
    this.spottedTarget = {
      enemy,
      timer: maxTimer,
      maxTimer,
      shortTag: meta.shortTag,
      weaponHint: meta.weapon,
      sector,
      text: msg,
      urgent,
    };
    this._announcedEnemyIds.add(enemy.id);
    this.spotterCooldown = urgent ? 6.5 : 8.2;

    this.hud.showFcoCallout?.(msg, `${meta.shortTag} · ${meta.weapon}`, urgent);
    this.emitRadio(msg, urgent ? 'danger' : 'alert', true, { urgent, isSpotter: true });
  }

  updateFcoSpotter(dt) {
    if (this.spottedTarget) {
      this.spottedTarget.timer -= dt;
      if (!this.spottedTarget.enemy || !this.spottedTarget.enemy.alive || this.spottedTarget.timer <= 0) {
        this.spottedTarget = null;
        this.hud.hideFcoCallout?.();
      }
    }

    this.spotterCooldown = Math.max(0, this.spotterCooldown - dt);
    if (this.spotterCooldown > 0) return;

    const living = this.entities.enemies.filter((e) => e.alive);
    if (living.length === 0) return;

    const allyPos = this.entities.getPrimaryAllyPosition();

    // Score chaque ennemi vivant pour désigner la cible la plus utile à montrer au joueur
    let best = null;
    let bestScore = -1;
    let bestNearAlly = false;
    for (const e of living) {
      const meta = this.getEnemySpotMeta(e);
      const distAlly = Math.hypot(e.x - allyPos.x, e.z - allyPos.z);
      const distAim = Math.hypot(e.x - this.aimGroundPoint.x, e.z - this.aimGroundPoint.z);
      const isFresh = !this._announcedEnemyIds.has(e.id);
      const nearAlly = distAlly < 115 && e.type !== 'bunker';

      let s = meta.prio;
      const wasmPred = this.engine?.physicsBridge.getPrediction(e.id);
      if (wasmPred) {
        s = Math.max(s, wasmPred.threatScore);
      }
      if (isFresh && meta.prio >= 62) s += 26; // Nouveau blindé / SAM / Grad / Boss
      if (nearAlly) s += 32;                    // Menace imminente sur les alliés
      if (distAim > 70) s += 14;                // Hors du centre du viseur : la voix aide à le trouver !
      if (e.type === 'bunker' && living.some((x) => x.type !== 'bunker')) s -= 28;
      if (s > bestScore) {
        bestScore = s;
        best = e;
        bestNearAlly = nearAlly;
      }
    }

    if (best) {
      this.spotEnemyTarget(best, { dangerNearAlly: bestNearAlly });
    }
  }

  /**
   * Verrouillage automatique de cible FLIR Autotrack ([C])
   */
  toggleAutotrack() {
    if (this.state !== 'PLAYING') return;
    if (this.trackedTarget && this.trackedTarget.alive) {
      this.trackedTarget = null;
      this.audio.playAutotrackLock?.(false);
      this.hud.flashBanner('AUTOTRACK DÉSACTIVÉ');
      return;
    }

    let best = null;
    let bestDist = 75;
    for (const e of this.entities.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - this.aimGroundPoint.x, e.z - this.aimGroundPoint.z);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }

    if (best) {
      this.trackedTarget = best;
      this.audio.playAutotrackLock?.(true);
      this.hud.flashBanner(`AUTOTRACK VERROUILLÉ · ${best.spec.label.toUpperCase()}`);
    } else {
      this.audio.playAutotrackLock?.(false);
      this.hud.flashBanner('AUCUNE CIBLE PROCHE DU VISEUR');
    }
  }

  /**
   * Tir du Missile Guidé Laser AGM-114 ([G] ou [4])
   */
  fireLaserMissile() {
    if (this.state !== 'PLAYING') return;
    const fired = this.weapons.fireLaserMissile(this.aimGroundPoint, (res) => this.handleImpact(res));
    if (fired) {
      this.hud.flashBanner('MISSILE AGM-114 LANCÉ · MAINTENEZ LE VISEUR LASER !');
      this.emitRadio('Missile guidé laser parti ! Maintenez la cible dans votre réticule jusqu\'à l\'impact !', 'info');
    }
  }

  deployFlares() {
    if (this.state !== 'PLAYING') return;
    const { deployed, deflected } = this.weapons.deployFlares();
    if (!deployed) return;

    if (deflected > 0) {
      this.missilesFlaredRun += deflected;
      const bonus = deflected * 300;
      this.score += bonus;
      this.creditsEarned += deflected * 40;
      this.hud.addKillFeed('LEURRES IR', `MISSILE SAM DÉVIÉ${deflected > 1 ? ` x${deflected}` : ''}`, bonus, true);
      this.hud.flashBanner(`LEURRES DÉPLOYÉS — ${deflected} MISSILE(S) SAM DÉVIÉ(S) !`);
      this.emitRadio('Leurres efficaces ! Missile sol-air leurré et neutralisé en vol !', 'confirm', true);

      if ((this.storage.profile.missiles_flared || 0) + this.missilesFlaredRun >= 3) {
        this.tryUnlockMedal('angel_of_death');
      }
    } else {
      this.hud.flashBanner('LEURRES INFRAROUGES LARGUES');
    }
  }

  tryUnlockMedal(medalId) {
    const existing = this.storage.profile.medals || [];
    if (existing.includes(medalId) || this.newMedalsRun.includes(medalId)) return false;
    const medal = MEDALS_CATALOG.find((m) => m.id === medalId);
    if (!medal) return false;

    this.newMedalsRun.push(medalId);
    this.creditsEarned += medal.reward;
    this.audio.playMedalUnlocked?.();
    this.hud.showMedalToast(medal);
    return true;
  }

  // ==================== VAGUES ====================

  getSpawnCoords(side = 'N') {
    const edge = 350;
    const spread = (Math.random() - 0.5) * 290;
    switch (side) {
      case 'N': return { x: spread, z: -edge };
      case 'S': return { x: spread, z: edge };
      case 'E': return { x: edge, z: spread };
      case 'W': return { x: -edge, z: spread };
      default: {
        const ang = Math.random() * Math.PI * 2;
        return { x: Math.cos(ang) * edge, z: Math.sin(ang) * edge };
      }
    }
  }

  queueWaveGroups(groups, hpMult = 1.0, waveMeta = null) {
    const dirs = { N: 'Nord', S: 'Sud', E: 'Est', W: 'Ouest' };
    const sides = new Set();
    let hasArmor = false;
    let hasSam = false;
    let hasBoss = false;

    for (const g of groups) {
      sides.add(dirs[g.side] || 'périphérie');
      if (g.type === 'tank' || g.type === 'apc' || g.type === 'artillery') hasArmor = true;
      if (g.type === 'sam') hasSam = true;
      if (g.type === 'boss_tank') hasBoss = true;
      for (let i = 0; i < g.count; i++) {
        this.pendingSpawns.push({
          delay: i * (g.type === 'infantry' ? 0.65 : 1.8) + Math.random() * 0.5,
          type: g.type,
          side: g.side,
          hpMult: hpMult * this.difficulty.enemyHpMult,
        });
      }
    }

    const sectorTxt = Array.from(sides).join(' / ');
    if (hasBoss) {
      this.audio.playBossKlaxon?.();
    }

    // Message radio narratif scénarisé de la mission (Armée Sénégalaise) si défini
    if (waveMeta && waveMeta.radio) {
      const level = hasBoss || hasSam ? 'danger' : hasArmor ? 'alert' : 'info';
      this.emitRadio(waveMeta.radio, level, true);
      return;
    }

    if (hasBoss) {
      this.hud.flashBanner('⚠ ALERTE BOSS : CHAR DE COMMANDEMENT T-90M DÉTECTÉ !');
      this.emitRadio(`ALERTE PRIORITAIRE ! Char super-lourd de commandement T-90M détecté secteur ${sectorTxt} ! Engagez au 105 mm et Missile Laser !`, 'danger', true);
    } else if (hasSam) {
      this.emitRadio(`ALERTE ANTIAÉRIENNE ! Batterie SAM ennemie repérée secteur ${sectorTxt} ! Détruisez-la en priorité !`, 'danger', true);
    } else if (hasArmor) {
      this.emitRadio(`Alerte ! Blindés hostiles repérés secteur ${sectorTxt} ! Préparez le 40 mm et le 105 mm !`, 'alert', true);
    } else {
      this.emitRadio(`Nouveaux contacts ennemis en approche depuis le secteur ${sectorTxt}.`, 'info');
    }
  }

  scheduleSurvivalWave(waveNum) {
    this.wave = waveNum;
    const sides = ['N', 'E', 'S', 'W'];
    const pick = () => sides[Math.floor(Math.random() * sides.length)];
    const hpMult = 1 + (waveNum - 1) * 0.08;

    const groups = [
      { type: 'infantry', count: 5 + Math.min(12, waveNum * 2), side: pick() },
      { type: 'technical', count: 1 + Math.min(5, Math.floor((waveNum + 1) / 2)), side: pick() },
    ];
    if (waveNum >= 2) {
      groups.push({ type: 'rpg', count: 1 + Math.min(6, Math.floor(waveNum * 0.85)), side: pick() });
    }
    if (waveNum >= 3) {
      groups.push({ type: 'apc', count: 1 + Math.min(5, Math.floor((waveNum - 1) / 2)), side: pick() });
      groups.push({ type: 'troop_truck', count: 1, side: pick() });
      groups.push({ type: 'sam', count: Math.min(3, Math.floor((waveNum - 1) / 2)), side: pick() });
    }
    if (waveNum >= 4) {
      groups.push({ type: 'tank', count: Math.min(5, Math.floor((waveNum - 2) / 2)), side: pick() });
    }
    if (waveNum >= 5) {
      groups.push({ type: 'artillery', count: Math.min(3, Math.floor((waveNum - 3) / 2)), side: pick() });
    }
    if (waveNum % 5 === 0) {
      groups.push({ type: 'boss_tank', count: 1, side: pick() });
    }

    if (waveNum >= 6) {
      this.tryUnlockMedal('survival_vet');
    }

    this.hud.flashBanner(`VAGUE ${waveNum} — HOSTILES EN APPROCHE`);
    this.queueWaveGroups(groups, hpMult);
  }

  emitRadio(text, level = 'info', speak = false, options = {}) {
    this.hud.addRadioMessage(text, level);
    this.audio.playRadioTransmission(speak ? text : null, options);
  }

  // ==================== IMPACTS, SCORING & MÉDAILLES ====================

  handleImpact({ weaponId, impact, hits, killed, friendlyHit, friendlyDamage = 0, friendlyDestroyed = false, ricochet, collapsed, fuelExploded, isSecondary }) {
    if (hits > 0) {
      this.hud.triggerHitMarker(killed.length > 0);
    }

    if (ricochet && killed.length === 0 && weaponId === '25mm' && this.ricochetWarnCooldown <= 0) {
      this.ricochetWarnCooldown = 4.0;
      const screenPos = this.orbitalCamera.worldToScreen(
        new THREE.Vector3(impact.x, 4, impact.z),
        window.innerWidth,
        window.innerHeight
      );
      if (screenPos.visible) {
        this.hud.spawnFloatingText(screenPos.x, screenPos.y, 'BLINDAGE LOURD · PASSEZ AU 105 MM', true);
      }
    }

    if (fuelExploded) {
      this.score += 350;
      this.creditsEarned += 45;
      this.hud.addKillFeed('DÉPÔT CARB.', 'EXPLOSION THERMOBARIQUE', 350, true);
      this.emitRadio('Dépôt de carburant touché ! Détonation secondaire massive confirmée !', 'confirm', true);
      this.tryUnlockMedal('fuel_domino');
    }

    if (friendlyHit) {
      const dmgInt = Math.max(1, Math.round(friendlyDamage || 0));
      this.score = Math.max(0, this.score - 150);
      this.hud.addKillFeed('TIR AMI', `ALLIÉS TOUCHÉS (-${dmgInt} PV)`, -150, true);
      const ffPos = this.orbitalCamera.worldToScreen(
        new THREE.Vector3(impact.x, 5, impact.z),
        window.innerWidth,
        window.innerHeight
      );
      if (ffPos.visible) {
        this.hud.spawnFloatingText(ffPos.x, ffPos.y, `TIR AMI ! -${dmgInt} PV`, true);
      }
      if (friendlyDestroyed) {
        this.hud.flashBanner('⚠ UNITÉ ALLIÉE DÉTRUITE PAR TIR AMI !');
      } else {
        this.hud.flashBanner(`⚠ TIR AMI ! -${dmgInt} PV ALLIÉS (PASSEZ AU 25 MM)`);
      }
      if (this.friendlyWarnCooldown <= 0) {
        this.friendlyWarnCooldown = 2.6;
        this.audio.playAlertBeep?.();
        this.emitRadio(
          'CESSEZ LE FEU SPECTRE-1 ! Vous touchez nos forces alliées ! Seul le 25 millimètres est sans danger près des balises IR !',
          'danger',
          true,
          { urgent: true }
        );
      }
    }

    if (collapsed > 0) {
      this.score += collapsed * 150;
      this.creditsEarned += collapsed * 18;
    }

    if (killed.length > 0) {
      this.comboCount += killed.length;
      this.comboTimer = 4.2;
      const comboMult = 1 + Math.min(2.0, (this.comboCount - 1) * 0.15);

      const weaponTag = isSecondary
        ? 'COOK-OFF'
        : weaponId === 'laser'
        ? 'AGM-114'
        : weaponId === 'gbu39'
        ? 'GBU-39'
        : weaponId === '105mm'
        ? '105 MM'
        : weaponId === '40mm'
        ? '40 MM'
        : weaponId === '30mm'
        ? '30 MM'
        : '25 MM';

      const wKey = ['25mm', '30mm', '40mm', '105mm', 'gbu39'].includes(weaponId) ? weaponId : 'other';

      let wavePoints = 0;
      let killedSpotted = false;
      for (const e of killed) {
        this.kills++;
        if (this.spottedTarget?.enemy && this.spottedTarget.enemy.id === e.id) {
          killedSpotted = true;
          this.spottedTarget = null;
          this.hud.hideFcoCallout?.();
        }
        this.killsByWeapon[wKey] = (this.killsByWeapon[wKey] || 0) + 1;
        if (e.type === 'tank' || e.spec.isBoss) this.tanksKilledRun++;

        // Prime d'interception si camion transport détruit AVANT débarquement
        const interceptBonus = e.type === 'troop_truck' && !e.deployed ? 600 : 0;
        const pts = Math.round((e.spec.score + interceptBonus) * comboMult * this.difficulty.scoreMult);
        wavePoints += pts;
        this.creditsEarned += Math.round((e.spec.credits + (interceptBonus ? 55 : 0)) * this.difficulty.creditMult);

        if (interceptBonus > 0) {
          this.hud.addKillFeed(weaponTag, 'INTERCEPTION TRANSPORT !', pts, true);
          this.hud.flashBanner('INTERCEPTION TRANSPORT · +600 PTS !');
        } else if (e.spec.isBoss) {
          this.hud.addKillFeed(weaponTag, 'BOSS T-90M ANÉANTI !', pts, true);
          this.hud.flashBanner('BOSS BLINDÉ T-90M DÉTRUIT !');
          this.emitRadio('Confirmation ! Char de commandement ennemi pulvérisé ! Beau travail SPECTRE-1 !', 'confirm', true);
        } else if (e.type !== 'infantry' || killed.length === 1) {
          this.hud.addKillFeed(weaponTag, e.spec.label.toUpperCase(), pts, e.type === 'tank' || e.type === 'sam' || e.type === 'artillery' || e.type === 'bunker');
        }
      }
      if (killed.length >= 5) {
        this.hud.addKillFeed(weaponTag, `PLUIE D'ACIER x${killed.length} !`, wavePoints, true);
        this.hud.flashBanner(`PLUIE D'ACIER · ${killed.length} CIBLES ÉLIMINÉES !`);
      } else if (killed.length >= 3) {
        this.hud.addKillFeed(weaponTag, `FRAPPE DÉVASTATRICE x${killed.length}`, wavePoints, true);
      }

      this.score += wavePoints;

      // Vérifications de médailles en temps réel
      if (weaponId === '105mm' && killed.length >= 4) {
        this.tryUnlockMedal('howitzer_ace');
      }
      if ((this.storage.profile.total_kills || 0) + this.kills >= 100) {
        this.tryUnlockMedal('lead_rain');
      }
      if ((this.storage.profile.tanks_destroyed || 0) + this.tanksKilledRun >= 10) {
        this.tryUnlockMedal('tank_buster');
      }

      const screenPos = this.orbitalCamera.worldToScreen(
        new THREE.Vector3(impact.x, 4, impact.z),
        window.innerWidth,
        window.innerHeight
      );
      if (screenPos.visible) {
        const label = killed.length >= 3 ? `+${wavePoints}  MULTI x${killed.length}!` : `+${wavePoints}`;
        this.hud.spawnFloatingText(screenPos.x, screenPos.y, label, killed.length >= 3);
      }

      if (killedSpotted) {
        this.radioCooldown = 4.2;
        this.spotterCooldown = Math.max(this.spotterCooldown, 4.0);
        this.emitRadio('Coup au but ! Cible désignée neutralisée !', 'confirm', true, { urgent: false });
      } else if (this.radioCooldown <= 0) {
        this.radioCooldown = 4.8;
        const pool = killed.length >= 3 ? RADIO_MULTIKILL_CALLOUTS : RADIO_KILL_CALLOUTS;
        const msg = pool[Math.floor(Math.random() * pool.length)];
        this.emitRadio(msg, 'confirm', killed.length >= 3 || weaponId === '105mm');
      }
    }
  }

  handleGunshipSamHit() {
    this.gunshipHp = Math.max(0, this.gunshipHp - 28);
    this.audio.playGunshipHit?.();
    this.engine?.gamepad.rumble(320, 0.9, 1.0);
    this.flir.triggerDamageGlitch?.(1.0);
    this.orbitalCamera.addShake(3.2);
    this.orbitalCamera.addRecoilRoll?.(0.24);
    this.hud.flashBanner(`IMPACT SAM SUR L'AC-130 ! COQUE ${Math.round((this.gunshipHp / this.gunshipMaxHp) * 100)}%`);
    this.emitRadio('MAYDAY ! Impact missile sol-air sur le fuselage ! Larguez les leurres [F] au prochain verrouillage !', 'danger', true);

    if (this.gunshipHp <= 0) {
      this.finishSortie(false, 'APPAREIL AC-130 TROP ENDOMMAGÉ');
    }
  }

  finishSortie(victory, failReason = '') {
    if (this.state === 'ENDED') return;
    this.state = 'ENDED';
    this.controls.firing = false;
    this.audio.setEngineMuted(true);

    const allyStats = this.entities.getAllyHealthSummary();
    const acc = this.weapons.getAccuracy();

    // Médailles de fin de sortie
    this.tryUnlockMedal('first_sortie');
    if (acc >= 78 && this.kills >= 12) this.tryUnlockMedal('surgical_strike');
    if (victory && this.mode === 'campaign' && allyStats.ratio >= 0.9) this.tryUnlockMedal('guardian_shield');
    // Dernière opération de la campagne (id déduit du catalogue, jamais codé en dur)
    const finalMissionId = CAMPAIGN_MISSIONS[CAMPAIGN_MISSIONS.length - 1]?.id;
    if (victory && this.mode === 'campaign' && this.mission.id === finalMissionId) {
      this.tryUnlockMedal('teranga_blade');
    }

    const healthBonus = victory ? Math.round(allyStats.ratio * 2000) : 0;
    const missionBonus = victory && this.mode === 'campaign' ? (this.mission.rewardCredits || 400) : 0;

    this.score += healthBonus;
    this.creditsEarned += missionBonus + Math.round(healthBonus * 0.12);

    // Calcul de la note tactique (Rang S / A / B / C)
    let rankGrade = 'C';
    if (victory) {
      const gradePts = allyStats.ratio * 50 + Math.min(35, acc * 0.45) + (this.difficulty.id === 'realistic' ? 18 : this.difficulty.id === 'veteran' ? 10 : 0);
      rankGrade = gradePts >= 82 ? 'S' : gradePts >= 66 ? 'A' : gradePts >= 48 ? 'B' : 'C';
    } else if (this.mode === 'survival') {
      rankGrade = this.wave >= 8 ? 'S' : this.wave >= 5 ? 'A' : this.wave >= 3 ? 'B' : 'C';
    }

    const summary = {
      victory,
      failReason,
      rankGrade,
      difficultyLabel: this.difficulty.label,
      mode: this.mode,
      missionId: this.mission.id || 0,
      missionName: this.mission.name,
      score: this.score,
      creditsEarned: this.creditsEarned,
      kills: this.kills,
      killsByWeapon: { ...this.killsByWeapon },
      tanksKilled: this.tanksKilledRun,
      missilesFlared: this.missilesFlaredRun,
      newMedals: [...this.newMedalsRun],
      waveReached: this.wave,
      accuracy: acc,
      durationSec: Math.round(this.elapsedMission),
      allyHealthPct: Math.round(allyStats.ratio * 100),
    };

    if (victory) {
      this.emitRadio('Mission accomplie DIAMBAR-130 ! Honneur et fidélité — retour vers la base autorisé !', 'confirm', true);
    } else {
      this.emitRadio(failReason || 'Position alliée sénégalaise perdue ! Repli tactique immédiat !', 'danger', true);
    }

    if (this.onGameEnd) {
      this.onGameEnd(summary);
    }
  }

  /**
   * Compte les bunkers-objectifs et les hostiles hors bunkers.
   * Les bunkers ne sont rattachés à aucune vague : ils doivent être traités à part.
   */
  getBunkerStatus() {
    let remaining = 0;
    let hostiles = 0;
    for (const e of this.entities.enemies) {
      if (!e.alive) continue;
      if (e.type === 'bunker') remaining++;
      else hostiles++;
    }
    return { remaining, hostiles, total: this.bunkerTotal || 0 };
  }

  /**
   * Les vagues sont épuisées : décide de la victoire.
   * La victoire exige aussi la destruction des bunkers. La condition historique
   * testait `entities.enemies.length === 0` (bunkers inclus) alors que la
   * progression des vagues les ignorait : un bunker survivant à la dernière vague
   * bloquait la mission indéfiniment, sans aucun message au joueur.
   */
  evaluateMissionOutcome(bunkerStatus = null) {
    if (this.pendingSpawns.length > 0) return;

    const status = bunkerStatus || this.getBunkerStatus();
    if (status.hostiles > 0) return;

    if (status.remaining === 0) {
      this.finishSortie(true);
      return;
    }

    const n = status.remaining;
    const plural = n > 1 ? 's' : '';
    this.hud.setObjective(n);

    if (!this.bunkerObjectiveWarned) {
      this.bunkerObjectiveWarned = true;
      this.bunkerPromptCooldown = 12;
      this.hud.flashBanner(`OBJECTIF RESTANT · DÉTRUISEZ LES ${n} BUNKER${plural.toUpperCase()}`);
      this.emitRadio(
        `Vagues repoussées ! Mais ${n} bunker${plural} ennemi${plural} ${n > 1 ? 'tiennent' : 'tient'} encore la zone — engagez au 105 mm ou au missile AGM pour terminer la mission !`,
        'alert',
        true
      );
    } else if (this.bunkerPromptCooldown <= 0) {
      this.bunkerPromptCooldown = 12;
      this.hud.flashBanner(`OBJECTIF · ${n} BUNKER${plural.toUpperCase()} À DÉTRUIRE`);
    }
  }

  // ==================== BOUCLE PRINCIPALE 60 FPS ====================

  handleResize() {
    const w = Math.max(1, Math.round(window.visualViewport?.width || window.innerWidth));
    const h = Math.max(1, Math.round(window.visualViewport?.height || window.innerHeight));
    this.flir.resize(w, h);
    this.orbitalCamera.setAspect(w / Math.max(1, h));
    this.hud.resize(w, h);
    if (this.controls) {
      this.controls.reticleX = w * 0.5;
      this.controls.reticleY = h * 0.5;
    }
  }

  loop(now) {
    this._raf = requestAnimationFrame((ts) => this.loop(ts));

    // Zéro consommation GPU/CPU si l'application ou l'onglet est en arrière-plan
    if (typeof document !== 'undefined' && document.hidden) {
      this.lastFrameTime = now;
      return;
    }

    const rawMs = now - this.lastFrameTime;

    // Plafond FPS thermique intelligent sur mobile (évite de brûler la batterie à 90/120 Hz)
    if (this.state === 'PAUSED' || this.state === 'ENDED') {
      if (rawMs < 450) return; // ~2 FPS max en pause / fin de mission (zéro chauffe !)
    } else if (this.isMobileHost) {
      const targetMinMs =
        this.state === 'ATTRACT'
          ? 41.5 // 24 FPS sur l'écran titre / menus / armurerie
          : this._qualityTier === 'performance'
          ? 33.0 // 30 FPS ultra-frais (Éco Batterie)
          : this._qualityTier === 'balanced'
          ? 24.5 // 40 FPS fluide & anti-chauffe par défaut sur mobile
          : 21.8; // 45 FPS en mode Haute sur mobile
      if (rawMs < targetMinMs) return;
    }

    const rawDt = rawMs / 1000;
    this.lastFrameTime = now;
    const frameDt = Math.min(0.05, Math.max(0.001, rawDt));
    this.fpsSmoothed = this.fpsSmoothed * 0.92 + (1 / frameDt) * 0.08;

    // Résolution dynamique adaptative (DRS) : garantit 60 FPS PC / 30-60 FPS fluide mobile
    const drsSample = this.engine.drs.sample(frameDt);
    if (drsSample.changed) {
      this.flir.setDynamicScale(drsSample.scale);
    }

    // Lecture Manette Gamepad API (Xbox / PlayStation / Bluetooth Android)
    const pad = this.engine.gamepad.poll();
    this._gamepadConnected = pad.connected;
    if (pad.connected) {
      if (pad.pause && (this.state === 'PLAYING' || this.state === 'PAUSED')) {
        this.setPaused(this.state === 'PLAYING');
      }
    }

    if (this.state === 'ATTRACT') {
      this.orbitalCamera.update(frameDt * 0.7);
      const gim = this.orbitalCamera.desiredGimbal || this.orbitalCamera.gimbalTarget;
      if (gim) this.world.updateShadowFocus?.(gim.x, gim.z);
      this.world.update(frameDt);
      this.flir.render(this.scene, this.orbitalCamera.camera, frameDt, 1);
      return;
    }

    if (this.state === 'PAUSED' || this.state === 'ENDED') {
      this.flir.render(this.scene, this.orbitalCamera.camera, frameDt * 0.15, this.orbitalCamera.getZoomConfig().factor);
      return;
    }

    // Actions ponctuelles Manette en combat
    if (pad.connected) {
      if (pad.weaponCycle !== 0) this.weapons.cycleWeapon(pad.weaponCycle);
      if (pad.zoomCycle !== 0) this.cycleZoom(pad.zoomCycle);
      if (pad.toggleFlir) this.toggleFlir();
      if (pad.toggleDay) this.toggleDayMode();
      if (pad.reload) this.weapons.manualReload();
      if (pad.deployFlares) this.deployFlares();
      if (pad.fireLaser) this.fireLaserMissile();
      if (pad.toggleAutotrack) this.toggleAutotrack();
      this._gamepadFiring = pad.firing;
    } else {
      this._gamepadFiring = false;
    }

    // ==================== BOUCLE DE SIMULATION DÉTERMINISTE À 120 HZ (dt = 8,33 ms) ====================
    let lastEntityStatus = { allConvoyArrived: false };
    let samThreat = null;
    this.engine.scheduler.advance(frameDt, (dt) => {
      if (this.state !== 'PLAYING') return;

      this.elapsedMission += dt;
      this.radioCooldown = Math.max(0, this.radioCooldown - dt);
      this._crew105Cooldown = Math.max(0, (this._crew105Cooldown || 0) - dt);
      this.rocketWarningCooldown = Math.max(0, this.rocketWarningCooldown - dt);
      this.friendlyWarnCooldown = Math.max(0, this.friendlyWarnCooldown - dt);
      this.ricochetWarnCooldown = Math.max(0, this.ricochetWarnCooldown - dt);
      this.bunkerPromptCooldown = Math.max(0, (this.bunkerPromptCooldown || 0) - dt);

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboCount = 0;
      }

      // Stick analogique Manette : déplacement fluide du gimbal + rotation d'orbite
      if (pad.connected) {
        if (Math.abs(pad.aimDx) > 0.001 || Math.abs(pad.aimDy) > 0.001) {
          this.orbitalCamera.panScreenSpace(pad.aimDx * dt * 1.15, pad.aimDy * dt * 1.15, this.controls.sensitivity);
        }
        if (Math.abs(pad.orbitDelta) > 0.001) {
          this.orbitalCamera.rotateOrbit(pad.orbitDelta * dt * 1.25);
        }
      }

      // Autotrack FLIR : suit automatiquement la cible verrouillée tant qu'elle est vivante
      if (this.trackedTarget) {
        if (!this.trackedTarget.alive) {
          this.trackedTarget = null;
        } else {
          this.orbitalCamera.focusOnWorldPoint(
            new THREE.Vector3(this.trackedTarget.x, 0, this.trackedTarget.z)
          );
        }
      }

      // Contrôles & caméra orbitale
      this.controls.update(dt, this.orbitalCamera);
      const reticleNdc = this.controls.getReticleNdc();

      if (this.mission.type === 'convoy') {
        const center = this.entities.getPrimaryAllyPosition();
        this.orbitalCamera.setOrbitCenter(center.x, center.z);
      }

      this.orbitalCamera.update(dt);
      this.orbitalCamera.screenToGround(reticleNdc.x, reticleNdc.y, this.aimGroundPoint);

      if (this.controls.firing || this.controls.consumeQueuedTapFire?.() || this._gamepadFiring) {
        this.weapons.tryFire(this.aimGroundPoint, (res) => this.handleImpact(res));
      }

      // Spawns programmés sur le graphe routier réel
      for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
        const sp = this.pendingSpawns[i];
        sp.delay -= dt;
        if (sp.delay <= 0) {
          const isVeh = sp.type !== 'infantry' && sp.type !== 'rpg' && sp.type !== 'bunker';
          const plan = this.world.getApproachPlan(sp.side, isVeh);
          this.entities.spawnEnemy(sp.type, plan.x, plan.z, sp.hpMult, plan.route);
          this.pendingSpawns.splice(i, 1);
        }
      }

      // Progression vagues (Campagne / Survie)
      if (this.mode === 'campaign') {
        const waves = this.mission.waves;
        if (this.nextWaveIndex < waves.length) {
          const nextW = waves[this.nextWaveIndex];
          const fieldClear =
            this.entities.enemies.filter((e) => e.type !== 'bunker').length === 0 &&
            this.pendingSpawns.length === 0;
          const minPhaseBreathing = this.elapsedMission - this.lastWaveStartTime >= 11;
          if (this.elapsedMission >= nextW.delay || (this.nextWaveIndex > 0 && fieldClear && minPhaseBreathing)) {
            this.wave = this.nextWaveIndex + 1;
            this.lastWaveStartTime = this.elapsedMission;

            if (this.mission.type === 'defense' && (this.wave === 4 || this.wave === 7)) {
              this.entities.healAllies(0.10);
              this.gunshipHp = Math.min(this.gunshipMaxHp, this.gunshipHp + 15);
            }

            const bannerTxt = nextW.tacticHint
              ? `PHASE ${this.wave}/${waves.length} · ${nextW.tacticHint}`
              : nextW.phase || `PHASE ${this.wave} / ${waves.length}`;
            this.hud.flashBanner(bannerTxt);
            this.queueWaveGroups(nextW.groups, 1.0, nextW);
            this.nextWaveIndex++;

            if (this.mission.type === 'extraction' && this.wave >= 4 && !this.entities.extractionChopper) {
              this.entities.spawnExtractionChopper(0, 0);
              this.emitRadio('Armée de l\'Air du Sénégal — VAUTOUR-2 en approche finale sur la LZ ! Couvrez l\'atterrissage !', 'confirm', true);
            }
          }
        }
      } else {
        if (this.pendingSpawns.length === 0 && this.entities.enemies.length === 0) {
          this.waveTimer -= dt;
          if (this.waveTimer <= 0) {
            this.entities.healAllies(0.12);
            this.gunshipHp = Math.min(this.gunshipMaxHp, this.gunshipHp + 15);
            this.score += 400 + this.wave * 150;
            this.creditsEarned += 75 + this.wave * 20;
            this.emitRadio(`Vague ${this.wave} repoussée ! Réparations d'urgence effectuées.`, 'confirm');
            this.scheduleSurvivalWave(this.wave + 1);
            this.waveTimer = 4.0;
          }
        } else {
          this.waveTimer = 3.2;
        }
      }

      // Alarme RWR périodique tant qu'un missile SAM est en vol
      samThreat = this.entities.getIncomingSamThreat();
      if (samThreat) {
        this.rwrBeepTimer -= dt;
        if (this.rwrBeepTimer <= 0) {
          this.rwrBeepTimer = samThreat.remaining < 1.8 ? 0.45 : 0.95;
          this.audio.playRwrLock?.();
        }
      } else {
        this.rwrBeepTimer = 0;
      }

      // Mise à jour Entités & Armes à 120 Hz déterministe (les décors visuels world.update tournent 1x/frame)
      lastEntityStatus = this.entities.update(dt, {
        world: this.world,
        aircraftPos: this.orbitalCamera.aircraftPos,
        enemyDmgMult: this.difficulty.enemyDmgMult,
        onSpawnSmoke: (x, y, z, s0, s1, heat, maxAge, vx, vy, vz) => {
          this.weapons.spawnSmokePuff(x, y, z, s0, s1, heat, maxAge, vx, vy, vz);
        },
        onTroopsDeployed: () => {
          this.emitRadio('Camion de transport arrivé ! Escouade d\'infanterie et RPG débarqués !', 'alert');
        },
        onSamLaunched: () => {
          this.audio.playSamLaunch?.();
          this.audio.playRwrLock?.();
          this.emitRadio('ALERTE RWR ! Départ missile sol-air SAM sur l\'AC-130 ! Larguez les leurres [F] !', 'danger', true);
        },
        onGunshipHit: () => this.handleGunshipSamHit(),
        onEnemyRocket: (enemy) => {
          if (this.rocketWarningCooldown <= 0) {
            this.rocketWarningCooldown = 6.5;
            this.audio.playAlertBeep?.();
            const lbl =
              enemy.type === 'artillery'
                ? 'Salve de roquettes Grad MLRS en approche !'
                : enemy.type === 'tank'
                ? 'Tir de char ennemi détecté !'
                : 'Départ missile RPG détecté ! Neutralisez le tireur !';
            this.emitRadio(lbl, 'alert');
          }
        },
        onAllyDamaged: (pos, dmg, isHeavy) => {
          if (isHeavy) {
            this.weapons.spawnExplosion(pos.x, pos.z, '40mm', 6);
          }
        },
      });
      this.weapons.update(dt, this.aimGroundPoint);
      this.updateFcoSpotter(dt);
    });

    // Mise à jour des animations visuelles du monde (nuages, trafic, troupeaux, eau, fumées) 1 fois par frame rendu
    // (évite d'uploader les InstancedMesh 120 fois/sec sur le GPU mobile !)
    this.world.update(frameDt);

    // Synchronisation asynchrone vers le Web Worker WebAssembly (balistique / LOS / scores de menace)
    const activeW = this.weapons.getActiveState();
    const allyPos = this.entities.getPrimaryAllyPosition();
    const liveTof = activeW ? this.orbitalCamera.computeFlightTime(activeW.stats.muzzleVelocity, this.aimGroundPoint) : 0.8;
    this.engine.physicsBridge.syncIfDue(
      frameDt,
      (buf) => this.engine.stateAdapter.packUnits(buf),
      (buf) => this.engine.stateAdapter.packObstacles(buf),
      {
        allyX: allyPos.x,
        allyZ: allyPos.z,
        aimX: this.aimGroundPoint.x,
        aimZ: this.aimGroundPoint.z,
        tof: liveTof,
        assist: this.weapons.aimAssistStrength,
      }
    );

    // Focus ombres 1 fois par frame rendu
    const gimbal = this.orbitalCamera.desiredGimbal || this.orbitalCamera.gimbalTarget;
    if (gimbal) this.world.updateShadowFocus?.(gimbal.x, gimbal.z);

    // Annonce d'atterrissage de l'hélicoptère d'extraction sur la LZ (Mission 3)
    if (
      this.entities.extractionChopper &&
      this.entities.extractionChopper.landed &&
      !this.chopperTouchdownAnnounced
    ) {
      this.chopperTouchdownAnnounced = true;
      this.hud.flashBanner('PUMA VAUTOUR-2 AU SOL · COUVREZ L\'EMBARQUEMENT LION-2 !');
      this.emitRadio('VAUTOUR-2 posé sur la LZ ! Les commandos sénégalais LION-2 embarquent, éliminez les derniers hostiles !', 'confirm', true);
    }

    // Vérification Victoire / Défaite
    const allyHealth = this.entities.getAllyHealthSummary();
    if (allyHealth.hp <= 0) {
      this.finishSortie(false);
    } else if (this.mode === 'campaign') {
      const bunkerStatus = this.bunkerTotal > 0 ? this.getBunkerStatus() : null;
      if (bunkerStatus) this.hud.setObjective(bunkerStatus.remaining);

      if (this.mission.type === 'convoy' && lastEntityStatus.allConvoyArrived) {
        this.finishSortie(true);
      } else if (this.mission.type !== 'convoy' && this.nextWaveIndex >= this.mission.waves.length) {
        this.evaluateMissionOutcome(bunkerStatus);
      }
    }

    // Rendu 3D FLIR/EO ACES + HUD Tactique + Radar Cliquable (strictement isolé de la boucle 120 Hz)
    const zoomFactor = this.orbitalCamera.getZoomConfig().factor;
    this.flir.render(this.scene, this.orbitalCamera.camera, frameDt, zoomFactor);

    this.hud.render({
      dt: frameDt,
      flirMode: this.flir.mode,
      camera: this.orbitalCamera,
      telemetry: this.orbitalCamera.getTelemetry(this.aimGroundPoint),
      aimGroundPoint: this.aimGroundPoint,
      reticleScreen: this.controls.getReticleScreen(),
      weapons: this.weapons,
      entities: this.entities,
      world: this.world,
      allyHealth,
      gunshipHpRatio: this.gunshipHp / Math.max(1, this.gunshipMaxHp),
      samThreat,
      activeBoss: this.entities.getActiveBoss(),
      trackedTarget: this.trackedTarget,
      spottedTarget: this.spottedTarget,
      engineTelemetry: this.engine.getHudTelemetry(this._gamepadConnected),
      showLead: this.difficulty.showLead,
      leadTrackRadius: this.sysStats.leadTrackRadius,
      score: this.score,
      kills: this.kills,
      wave: this.wave,
      totalWaves: this.totalWaves,
      mode: this.mode,
      elapsedMission: this.elapsedMission,
      comboCount: this.comboCount,
      fps: Math.round(this.fpsSmoothed),
      isTouch: this.controls.isTouchDevice,
    });
  }
}
