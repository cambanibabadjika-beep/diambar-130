// SPECTRE-130 — Point d'entrée principal v2 (Campagne 8 missions, Survie, Armurerie, Médailles, Paramètres, Banc Audio, Radar, PWA)

import {
  CAMPAIGN_MISSIONS,
  UPGRADE_CATALOG,
  WEAPON_ENCYCLOPEDIA,
  MEDALS_CATALOG,
  WEAPON_ORDER,
  getUpgradedWeaponStats,
  getSystemStats,
} from './config.js';
import { StorageService } from './storage.js';
import { SoundEngine } from './audio.js';
import { TacticalHUD } from './hud.js';
import { ControlManager } from './controls.js';
import { GunshipGame } from './game.js';

// Injecté par build.mjs via esbuild `define`. Hors bundle, vaut 'dev'.
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev';

class AppController {
  constructor() {
    this.storage = new StorageService();
    this.audio = new SoundEngine();
    this.hud = new TacticalHUD();

    const glCanvas = document.getElementById('game-canvas');
    this.controls = new ControlManager(glCanvas, {
      onSelectWeapon: (id) => this.game.weapons.selectWeapon(id),
      onCycleWeapon: (dir) => this.game.weapons.cycleWeapon(dir),
      onToggleFlir: () => this.game.toggleFlir(),
      onToggleDayMode: () => this.game.toggleDayMode(),
      onCycleZoom: (dir) => this.game.cycleZoom(dir),
      onReload: () => this.game.weapons.manualReload(),
      onFireLaserMissile: () => this.game.fireLaserMissile(),
      onToggleAutotrack: () => this.game.toggleAutotrack(),
      onDeployFlares: () => this.game.deployFlares(),
      onToggleRadar: () => this.game.toggleRadar(),
      onToggleMute: () => this.handleToggleMute(),
      onPause: () => this.handleTogglePause(),
    });

    this.game = new GunshipGame({
      canvas: glCanvas,
      hud: this.hud,
      audio: this.audio,
      controls: this.controls,
      storage: this.storage,
      onGameEnd: (summary) => this.showDebrief(summary),
      onPauseToggle: (paused) => this.updatePauseModal(paused),
    });

    this.deferredInstallPrompt = null;
    this.selectedLeaderboardMode = 'survival';
    this.selectedArmoryTab = 'all';
    this.selectedBriefingMissionId = 1;
    this.lastRunSummary = null;

    this.bindUI();
    this.setupLandscapeLock();
    this.syncSettingsUI();
    this.registerPWA();
    this.initProfile();
  }

  setupLandscapeLock() {
    const isTouch = Boolean(this.controls?.isTouchDevice || this.storage?.isNativeApp);
    if (!isTouch) return;

    const tryLock = async () => {
      try {
        if (!document.fullscreenElement && document.documentElement?.requestFullscreen) {
          await document.documentElement.requestFullscreen().catch(() => {});
        }
        if (screen.orientation?.lock) {
          await screen.orientation.lock('landscape').catch(() => {});
        }
      } catch {
        // Certains navigateurs iOS/Android bloquent screen.orientation.lock : l'overlay CSS guide l'utilisateur
      }
    };

    document.getElementById('btn-lock-landscape')?.addEventListener('click', () => {
      this.audio.unlock?.();
      tryLock();
    });

    // Tente automatiquement le verrouillage paysage au premier appui tactile dans le jeu
    window.addEventListener(
      'pointerdown',
      () => {
        if (screen.orientation?.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      },
      { once: true, passive: true }
    );
  }

  async initProfile() {
    const input = document.getElementById('callsign-input');
    if (input) input.value = this.storage.profile.callsign;
    this.renderProfileBadges();

    const { online } = await this.storage.syncProfile(this.storage.profile.callsign);
    this.updateConnectionBadge(online);
    this.renderProfileBadges();
    this.renderCampaignCards();
    this.renderArmory();
    this.renderMedals();
  }

  updateConnectionBadge(online) {
    const badge = document.getElementById('db-status-badge');
    if (!badge) return;
    if (this.storage.isNativeApp) {
      badge.textContent = 'APK HORS-LIGNE';
      badge.className = 'status-pill online';
    } else if (online) {
      badge.textContent = 'MYSQL EN LIGNE';
      badge.className = 'status-pill online';
    } else {
      badge.textContent = navigator.onLine ? 'LOCAL / HORS-BDD' : 'MODE HORS-LIGNE (PWA)';
      badge.className = 'status-pill offline';
    }
  }

  renderProfileBadges() {
    const p = this.storage.profile;
    document.querySelectorAll('.js-credits').forEach((el) => {
      el.textContent = `${p.credits.toLocaleString('fr-FR')} CR`;
    });
    const killsEl = document.getElementById('stat-total-kills');
    const sortiesEl = document.getElementById('stat-total-sorties');
    const medalsEl = document.getElementById('stat-total-medals');
    if (killsEl) killsEl.textContent = p.total_kills.toLocaleString('fr-FR');
    if (sortiesEl) sortiesEl.textContent = p.total_sorties.toLocaleString('fr-FR');
    if (medalsEl) medalsEl.textContent = `${(p.medals || []).length}/${MEDALS_CATALOG.length}`;
  }

  showOverlay(id) {
    document.querySelectorAll('.screen-overlay').forEach((el) => {
      el.classList.toggle('hidden', el.id !== id);
    });
    const inGame = !id;
    this.controls.setActive(inGame);
    document.body.classList.toggle('in-combat', inGame);
  }

  bindUI() {
    const callsignInput = document.getElementById('callsign-input');
    const saveCallsignBtn = document.getElementById('btn-save-callsign');
    const commitCallsign = async () => {
      if (!callsignInput) return;
      this.audio.unlock();
      this.audio.playUiClick?.();
      const clean = this.storage.sanitizeCallsign(callsignInput.value);
      callsignInput.value = clean;
      const { online, conflict } = await this.storage.syncProfile(clean);
      if (conflict) {
        const badge = document.getElementById('db-status-badge');
        if (badge) {
          badge.textContent = 'INDICATIF DÉJÀ UTILISÉ';
          badge.className = 'status-pill offline';
        }
      } else {
        this.updateConnectionBadge(online);
      }
      this.renderProfileBadges();
      this.renderCampaignCards();
      this.renderArmory();
      this.renderMedals();
    };
    saveCallsignBtn?.addEventListener('click', commitCallsign);
    callsignInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commitCallsign();
    });

    // Onglets de l'Armurerie (Vue complète / Manuel des 5 armes / Améliorations)
    document.querySelectorAll('.js-armory-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick?.();
        this.selectedArmoryTab = btn.dataset.tab || 'all';
        this.syncArmoryTabUI();
      });
    });

    // Menu principal
    document.getElementById('btn-menu-campaign')?.addEventListener('click', () => {
      this.audio.unlock(); this.audio.playUiClick?.();
      this.renderCampaignCards();
      this.showOverlay('screen-campaign');
    });
    document.getElementById('btn-menu-survival')?.addEventListener('click', () => {
      this.launchSurvival();
    });
    document.getElementById('btn-menu-armory')?.addEventListener('click', () => {
      this.audio.unlock(); this.audio.playUiClick?.();
      this.renderArmory();
      this.showOverlay('screen-armory');
    });
    document.getElementById('btn-menu-medals')?.addEventListener('click', () => {
      this.audio.unlock(); this.audio.playUiClick?.();
      this.renderMedals();
      this.showOverlay('screen-medals');
    });
    document.getElementById('btn-menu-leaderboard')?.addEventListener('click', () => {
      this.audio.unlock(); this.audio.playUiClick?.();
      this.showOverlay('screen-leaderboard');
      this.loadLeaderboard(this.selectedLeaderboardMode);
    });
    document.getElementById('btn-menu-settings')?.addEventListener('click', () => {
      this.audio.unlock(); this.audio.playUiClick?.();
      this.syncSettingsUI();
      this.showOverlay('screen-settings');
    });
    document.getElementById('btn-menu-controls')?.addEventListener('click', () => {
      this.audio.unlock(); this.audio.playUiClick?.();
      this.showOverlay('screen-controls');
    });

    document.querySelectorAll('.js-back-menu').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick?.();
        if (this.game.state === 'PAUSED') {
          this.showOverlay('screen-pause');
        } else {
          this.game.setupAttractScene();
          this.showOverlay('screen-menu');
        }
      });
    });

    // Boutons d'armes & leurres HUD
    for (const id of WEAPON_ORDER) {
      const btn = document.getElementById(`weapon-btn-${id}`);
      btn?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.game.weapons.selectWeapon(id);
      });
      btn?.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.game.weapons.selectWeapon(id);
      }, { passive: false });
    }

    const laserBtn = document.getElementById('weapon-btn-laser');
    laserBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.fireLaserMissile();
    });
    laserBtn?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.game.fireLaserMissile();
    }, { passive: false });

    const flareBtn = document.getElementById('weapon-btn-flares');
    flareBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.deployFlares();
    });
    flareBtn?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.game.deployFlares();
    }, { passive: false });

    // Radar Tactique Cliquable : oriente instantanément le gimbal vers le secteur cliqué
    const radarCanvas = document.getElementById('hud-radar-canvas');
    const handleRadarPoint = (clientX, clientY) => {
      if (!radarCanvas) return;
      const rect = radarCanvas.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      this.game.snapCameraToWorld(nx * 395, ny * 395);
    };
    radarCanvas?.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      handleRadarPoint(e.clientX, e.clientY);
    });
    radarCanvas?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.changedTouches[0]) handleRadarPoint(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }, { passive: false });

    // Bouton bandeau FCO : clique/touche pour centrer instantanément la caméra sur l'ennemi montré par la voix
    const fcoBtn = document.getElementById('hud-fco-callout');
    fcoBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.focusSpottedEnemy();
    });
    fcoBtn?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.game.focusSpottedEnemy();
    }, { passive: false });

    // Boutons rapides HUD haut-droite
    document.getElementById('hud-day-btn')?.addEventListener('click', () => this.game.toggleDayMode());
    document.getElementById('hud-flir-btn')?.addEventListener('click', () => this.game.toggleFlir());
    document.getElementById('hud-zoom-btn')?.addEventListener('click', () => this.game.cycleZoom(1));
    document.getElementById('hud-track-btn')?.addEventListener('click', () => this.game.toggleAutotrack());
    document.getElementById('hud-radar-btn')?.addEventListener('click', () => this.game.toggleRadar());
    document.getElementById('hud-mute-btn')?.addEventListener('click', () => this.handleToggleMute());
    document.getElementById('hud-pause-btn')?.addEventListener('click', () => this.handleTogglePause());

    // Contrôles tactiles mobiles additionnels
    document.getElementById('touch-zoom-btn')?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.cycleZoom(1);
    }, { passive: false });
    document.getElementById('touch-day-btn')?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.toggleDayMode();
    }, { passive: false });
    document.getElementById('touch-flir-btn')?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.toggleFlir();
    }, { passive: false });
    document.getElementById('touch-reload-btn')?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.weapons.manualReload();
    }, { passive: false });
    document.getElementById('touch-laser-btn')?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.fireLaserMissile();
    }, { passive: false });
    document.getElementById('touch-flare-btn')?.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.game.deployFlares();
    }, { passive: false });

    // Modal Pause
    document.getElementById('btn-resume')?.addEventListener('click', () => this.game.setPaused(false));
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => {
      this.syncSettingsUI();
      this.showOverlay('screen-settings');
    });
    document.getElementById('btn-restart')?.addEventListener('click', () => {
      this.showOverlay(null);
      if (this.game.mode === 'campaign') {
        this.game.startCampaignMission(this.game.mission.id);
      } else {
        this.game.startSurvival();
      }
    });
    document.getElementById('btn-quit-menu')?.addEventListener('click', () => {
      this.game.audio.setEngineMuted(true);
      this.game.setupAttractScene();
      this.showOverlay('screen-menu');
    });

    // Modal Débriefing
    document.getElementById('btn-debrief-retry')?.addEventListener('click', () => {
      this.showOverlay(null);
      if (this.lastRunSummary?.mode === 'campaign') {
        this.game.startCampaignMission(this.lastRunSummary.missionId);
      } else {
        this.game.startSurvival();
      }
    });
    document.getElementById('btn-debrief-next')?.addEventListener('click', () => {
      const nextId = Math.min(CAMPAIGN_MISSIONS.length, (this.lastRunSummary?.missionId || 1) + 1);
      this.openMissionBriefing(nextId);
    });
    document.getElementById('btn-debrief-armory')?.addEventListener('click', () => {
      this.game.setupAttractScene();
      this.renderArmory();
      this.showOverlay('screen-armory');
    });

    // Onglets Classement
    document.querySelectorAll('.js-lb-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.js-lb-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        this.selectedLeaderboardMode = tab.dataset.mode || 'survival';
        this.loadLeaderboard(this.selectedLeaderboardMode);
      });
    });

    // Sélecteur de difficulté dans le menu principal
    document.querySelectorAll('.js-diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick?.();
        const diff = btn.dataset.diff || 'standard';
        const next = this.storage.saveSettings({ difficulty: diff });
        this.game.applySettings(next);
        this.syncSettingsUI();
      });
    });

    // Sélecteur Mode Caméra Effet Jour / FLIR sur le menu principal (change la carte 3D en direct !)
    document.querySelectorAll('.js-vis-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick?.();
        const vm = btn.dataset.vmode || 'DAY';
        const next = this.storage.saveSettings({ visualMode: vm });
        this.game.applySettings(next);
        this.syncSettingsUI();
      });
    });

    // Sélecteur en direct des 5 biomes du Sénégal sur le menu principal (aperçu 3D + mode Survie)
    document.querySelectorAll('.js-biome-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick?.();
        const biome = btn.dataset.biome || 'dakar';
        this.storage.saveSettings({ survivalBiome: biome });
        if (this.game.state === 'ATTRACT') {
          this.game.setupAttractScene(biome);
        }
        this.syncSettingsUI();
      });
    });

    // Paramètres temps réel & Banc de test audio
    this.bindSettingsControls();

    window.addEventListener('online', () => this.initProfile());
    window.addEventListener('offline', () => this.updateConnectionBadge(false));
  }

  // ==================== PARAMÈTRES & BANC DE TEST AUDIO ====================

  syncSettingsUI() {
    const s = this.storage.settings;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = String(v); };
    const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    const setChk = (id, b) => { const el = document.getElementById(id); if (el) el.checked = Boolean(b); };

    setVal('set-master-vol', Math.round(s.masterVolume * 100));
    setTxt('val-master-vol', `${Math.round(s.masterVolume * 100)}%`);
    setVal('set-weapons-vol', Math.round(s.weaponsVolume * 100));
    setTxt('val-weapons-vol', `${Math.round(s.weaponsVolume * 100)}%`);
    setVal('set-engine-vol', Math.round(s.engineVolume * 100));
    setTxt('val-engine-vol', `${Math.round(s.engineVolume * 100)}%`);
    setVal('set-sensitivity', Math.round(s.sensitivity * 100));
    setTxt('val-sensitivity', `${Math.round(s.sensitivity * 100)}%`);

    setChk('set-voice', s.voiceEnabled);
    setChk('set-radar', s.showRadar);
    setVal('set-shake', s.shakeLevel);
    setVal('set-palette', s.flirPalette);
    setVal('set-visual-mode', s.visualMode || 'DAY');
    setVal('set-quality', s.quality);

    document.querySelectorAll('.js-diff-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === (s.difficulty || 'standard'));
    });
    document.querySelectorAll('.js-vis-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.vmode === (s.visualMode || 'DAY'));
    });
    document.querySelectorAll('.js-biome-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.biome === (s.survivalBiome || 'dakar'));
    });
  }

  bindSettingsControls() {
    const update = (patch) => {
      const next = this.storage.saveSettings(patch);
      this.game.applySettings(next);
      this.syncSettingsUI();
    };

    document.getElementById('set-master-vol')?.addEventListener('input', (e) => update({ masterVolume: Number(e.target.value) / 100 }));
    document.getElementById('set-weapons-vol')?.addEventListener('input', (e) => update({ weaponsVolume: Number(e.target.value) / 100 }));
    document.getElementById('set-engine-vol')?.addEventListener('input', (e) => update({ engineVolume: Number(e.target.value) / 100 }));
    document.getElementById('set-sensitivity')?.addEventListener('input', (e) => update({ sensitivity: Number(e.target.value) / 100 }));
    document.getElementById('set-voice')?.addEventListener('change', (e) => update({ voiceEnabled: e.target.checked }));
    document.getElementById('set-radar')?.addEventListener('change', (e) => update({ showRadar: e.target.checked }));
    document.getElementById('set-shake')?.addEventListener('change', (e) => update({ shakeLevel: Number(e.target.value) }));
    document.getElementById('set-palette')?.addEventListener('change', (e) => update({ flirPalette: e.target.value }));
    document.getElementById('set-visual-mode')?.addEventListener('change', (e) => update({ visualMode: e.target.value }));
    document.getElementById('set-quality')?.addEventListener('change', (e) => update({ quality: e.target.value }));

    // Banc d'essai audio en direct pour tester immédiatement le réalisme des calibres !
    document.getElementById('test-snd-25mm')?.addEventListener('click', () => {
      this.audio.unlock();
      for (let i = 0; i < 10; i++) {
        setTimeout(() => this.audio.playWeaponFire('25mm', 0.3), i * 68);
        setTimeout(() => this.audio.playImpact('25mm', { pan: (Math.random() - 0.5) * 0.4, zoomFactor: 2 }), 300 + i * 68);
      }
    });
    document.getElementById('test-snd-40mm')?.addEventListener('click', () => {
      this.audio.unlock();
      for (let i = 0; i < 2; i++) {
        setTimeout(() => this.audio.playWeaponFire('40mm', 0.7), i * 520);
        setTimeout(() => this.audio.playImpact('40mm', { pan: i === 0 ? -0.2 : 0.2, zoomFactor: 2 }), 700 + i * 520);
      }
    });
    document.getElementById('test-snd-105mm')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playWeaponFire('105mm', 1.2);
      setTimeout(() => this.audio.playImpact('105mm', { pan: 0, zoomFactor: 2 }), 1200);
    });
    document.getElementById('test-snd-laser')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playLaserMissileLaunch();
      setTimeout(() => this.audio.playImpact('laser', { pan: 0, zoomFactor: 2 }), 1350);
    });
    document.getElementById('test-snd-flares')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playFlareVolley();
    });
    document.getElementById('test-snd-rwr')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playRwrLock();
    });
    document.getElementById('test-snd-fco')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playRadioTransmission(
        'Contact char blindé au Nord-Est, à droite — engagez au 105 mm !',
        { urgent: true, isSpotter: true }
      );
    });
  }

  launchCampaign(missionId) {
    this.showOverlay(null);
    this.game.startCampaignMission(missionId);
  }

  launchSurvival() {
    this.showOverlay(null);
    this.game.startSurvival();
  }

  handleToggleMute() {
    const muted = this.audio.toggleMute();
    this.hud.updateMuteButton(muted);
  }

  handleTogglePause() {
    if (this.game.state === 'PLAYING') {
      this.game.setPaused(true);
    } else if (this.game.state === 'PAUSED') {
      this.game.setPaused(false);
    }
  }

  updatePauseModal(paused) {
    if (paused) {
      this.showOverlay('screen-pause');
    } else {
      this.showOverlay(null);
    }
  }

  // ==================== CAMPAGNE SÉNÉGAL & BRIEFING OPORD ====================

  renderCampaignCards() {
    const grid = document.getElementById('campaign-grid');
    if (!grid) return;
    const unlockedMax = this.storage.profile.highest_mission || 1;

    grid.innerHTML = CAMPAIGN_MISSIONS.map((m) => {
      const locked = m.id > unlockedMax;
      return `
        <article class="mission-card ${locked ? 'locked' : ''}">
          <div class="mission-top">
            <span class="mission-code">${m.code} · ${m.estimatedDuration || `${m.waves.length} phases`}</span>
            <span class="mission-diff">${m.difficulty}</span>
          </div>
          <h3>${m.name}</h3>
          <div class="mission-theater">${m.theater || ''}${m.biomeLabel ? ` · <strong>${m.biomeLabel}</strong>` : ''}</div>
          <div class="mission-unit">UNITÉ : ${m.unit || m.allyLabel}</div>
          <p class="mission-desc">${m.briefing}</p>
          <div class="mission-meta">
            <span>OBJECTIF : ${m.allyLabel}</span>
            <span>PRIME : +${m.rewardCredits} CR</span>
          </div>
          <div class="mission-actions">
            <button
              class="btn ${locked ? 'btn-ghost' : 'btn-primary'} js-open-briefing"
              data-id="${m.id}"
              ${locked ? 'disabled' : ''}
            >
              ${locked ? 'VERROUILLÉ' : 'DOSSIER & TACTIQUE DE ZONE'}
            </button>
            ${
              !locked
                ? `<button class="btn btn-ghost js-launch-mission" data-id="${m.id}" title="Décollage direct sans relire le briefing">DÉCOLLER</button>`
                : ''
            }
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('.js-open-briefing').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick?.();
        this.openMissionBriefing(Number(btn.dataset.id));
      });
    });

    grid.querySelectorAll('.js-launch-mission').forEach((btn) => {
      btn.addEventListener('click', () => this.launchCampaign(Number(btn.dataset.id)));
    });
  }

  openMissionBriefing(missionId) {
    const m = CAMPAIGN_MISSIONS.find((x) => x.id === missionId);
    const box = document.getElementById('briefing-content');
    if (!m || !box) return;
    this.selectedBriefingMissionId = m.id;

    const g = m.gpsBase;
    const gpsStr = g
      ? `${String(g.latDeg).padStart(2, '0')}°${String(g.latMin).padStart(2, '0')}'${String(g.latSec).padStart(2, '0')}"${g.latHem} · 0${String(g.lonDeg).padStart(2, '0')}°${String(g.lonMin).padStart(2, '0')}'${String(g.lonSec).padStart(2, '0')}"${g.lonHem}`
      : 'SÉNÉGAL';

    const storyHtml = (m.story || m.briefing)
      .split('\n\n')
      .map((para) => `<p>${para}</p>`)
      .join('');

    const zoneCardsHtml = (m.zoneTactics || [])
      .map(
        (z) => `
        <div class="zone-tactic-card">
          <div class="zone-tactic-head">
            <span class="zone-tactic-name">${z.zone}</span>
            <span class="zone-tactic-weapon">${z.weapon}</span>
          </div>
          <div class="zone-tactic-threat"><strong>Menaces :</strong> ${z.threat}</div>
          <div class="zone-tactic-method"><strong>Comment éliminer :</strong> ${z.method}</div>
        </div>
      `
      )
      .join('');

    const phasesHtml = (m.waves || [])
      .map(
        (w, i) => `
        <div class="phase-pill">
          <span class="phase-num">P${i + 1}</span>
          <span>${w.phase || `Vague ${i + 1}`}</span>
        </div>
      `
      )
      .join('');

    const rulesHtml = (m.engagementRules || []).map((r) => `<li>${r}</li>`).join('');

    box.innerHTML = `
      <div class="section-header">
        <div>
          <div class="brand-eyebrow">ORDRE D'OPÉRATION (OPORD) · ${m.code} · ${m.difficulty} · ${m.estimatedDuration || ''}</div>
          <h2>${m.name.toUpperCase()}</h2>
          <div class="briefing-subline">${m.theater || ''} · GPS ${gpsStr}</div>
        </div>
        <div class="briefing-top-actions">
          <button id="btn-briefing-back" class="btn btn-ghost" type="button">RETOUR CAMPAGNE</button>
          <button id="btn-briefing-launch-top" class="btn btn-primary" type="button">LANCER LA SORTIE</button>
        </div>
      </div>

      <div class="briefing-meta-bar">
        <span><strong>UNITÉ APPUYÉE :</strong> ${m.unit || m.allyLabel}</span>
        <span><strong>OBJECTIF :</strong> ${m.allyLabel}</span>
        <span><strong>PRIME OPÉRATION :</strong> +${m.rewardCredits} CR</span>
      </div>

      <div class="briefing-block">
        <h3>1. CONTEXTE & HISTOIRE DE L'OPÉRATION</h3>
        <div class="briefing-story">${storyHtml}</div>
      </div>

      <div class="briefing-block">
        <h3>2. PLAN TACTIQUE PAR ZONE — COMMENT ÉLIMINER LES ENNEMIS</h3>
        <div class="zone-tactics-grid">${zoneCardsHtml}</div>
      </div>

      <div class="briefing-two-col">
        <div class="briefing-block">
          <h3>3. DÉROULÉ DES ${m.waves.length} PHASES</h3>
          <div class="phases-list">${phasesHtml}</div>
        </div>
        <div class="briefing-block">
          <h3>4. RÈGLES D'ENGAGEMENT (ROE)</h3>
          <ul class="roe-list">${rulesHtml}</ul>
        </div>
      </div>

      <div class="action-row briefing-footer">
        <button id="btn-briefing-launch" class="btn btn-primary" type="button">DÉCOLLER · LANCER ${m.code} (${m.name.toUpperCase()})</button>
        <button id="btn-briefing-armory" class="btn btn-ghost" type="button">PRÉPARER L'ARMURERIE</button>
        <button id="btn-briefing-back-bottom" class="btn btn-ghost" type="button">CHANGER DE MISSION</button>
      </div>
    `;

    const launch = () => this.launchCampaign(m.id);
    const goBack = () => {
      this.audio.playUiClick?.();
      this.showOverlay('screen-campaign');
    };

    document.getElementById('btn-briefing-launch')?.addEventListener('click', launch);
    document.getElementById('btn-briefing-launch-top')?.addEventListener('click', launch);
    document.getElementById('btn-briefing-back')?.addEventListener('click', goBack);
    document.getElementById('btn-briefing-back-bottom')?.addEventListener('click', goBack);
    document.getElementById('btn-briefing-armory')?.addEventListener('click', () => {
      this.audio.playUiClick?.();
      this.renderArmory();
      this.showOverlay('screen-armory');
    });

    this.showOverlay('screen-briefing');
  }

  // ==================== ARMURERIE EXPLICATIVE + AMÉLIORATIONS EN DIRECT ====================

  syncArmoryTabUI() {
    const tab = this.selectedArmoryTab || 'all';
    document.querySelectorAll('.js-armory-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    const guideSec = document.getElementById('armory-guide-section');
    const upgSec = document.getElementById('armory-upgrades-section');
    if (guideSec) guideSec.classList.toggle('hidden', tab === 'upgrades');
    if (upgSec) upgSec.classList.toggle('hidden', tab === 'guide');
  }

  playArmoryWeaponPreview(audioId) {
    this.audio.unlock();
    if (audioId === '25mm') {
      for (let i = 0; i < 8; i++) {
        setTimeout(() => this.audio.playWeaponFire('25mm', 0.3), i * 68);
        setTimeout(() => this.audio.playImpact('25mm', { pan: (Math.random() - 0.5) * 0.3, zoomFactor: 2 }), 300 + i * 68);
      }
    } else if (audioId === '30mm') {
      for (let i = 0; i < 4; i++) {
        setTimeout(() => this.audio.playWeaponFire('30mm', 0.48), i * 240);
        setTimeout(() => this.audio.playImpact('30mm', { pan: (i - 1.5) * 0.14, zoomFactor: 2 }), 480 + i * 240);
      }
    } else if (audioId === '40mm') {
      for (let i = 0; i < 2; i++) {
        setTimeout(() => this.audio.playWeaponFire('40mm', 0.7), i * 500);
        setTimeout(() => this.audio.playImpact('40mm', { pan: i === 0 ? -0.15 : 0.15, zoomFactor: 2 }), 700 + i * 500);
      }
    } else if (audioId === '105mm') {
      this.audio.playWeaponFire('105mm', 1.2);
      setTimeout(() => this.audio.playImpact('105mm', { pan: 0, zoomFactor: 2 }), 1200);
    } else if (audioId === 'gbu39') {
      this.audio.playWeaponFire('gbu39', 1.6);
      setTimeout(() => this.audio.playImpact('gbu39', { pan: 0, zoomFactor: 2 }), 1600);
    } else if (audioId === 'laser') {
      this.audio.playLaserMissileLaunch();
      setTimeout(() => this.audio.playImpact('laser', { pan: 0, zoomFactor: 2 }), 1300);
    } else if (audioId === 'flares') {
      this.audio.playFlareVolley();
    }
  }

  renderArmory() {
    const container = document.getElementById('armory-grid');
    const guideContainer = document.getElementById('armory-weapons-guide');
    if (!container) return;
    const p = this.storage.profile;
    this.renderProfileBadges();
    this.syncArmoryTabUI();

    const s25 = getUpgradedWeaponStats('25mm', p.upgrades);
    const s30 = getUpgradedWeaponStats('30mm', p.upgrades);
    const s40 = getUpgradedWeaponStats('40mm', p.upgrades);
    const s105 = getUpgradedWeaponStats('105mm', p.upgrades);
    const sgbu = getUpgradedWeaponStats('gbu39', p.upgrades);
    const sys = getSystemStats(p.upgrades);

    // 1. Fiches explicatives complètes de chaque arme avec barres statistiques en direct
    if (guideContainer) {
      const liveMetrics = {
        '25mm': [
          { label: 'DÉGÂTS / OBUS', val: `${s25.damage.toFixed(0)}`, pct: Math.min(100, (s25.damage / 45) * 100) },
          { label: 'CADENCE DE TIR', val: `${s25.fireRate.toFixed(1)} coups/s`, pct: Math.min(100, (s25.fireRate / 18) * 100) },
          { label: 'TIR AMI', val: '0 % (SÛR ALLIÉS)', pct: 100 },
          { label: 'PÉNÉTRATION', val: `${Math.round(s25.armorPen * 100)}%`, pct: Math.round(s25.armorPen * 100) },
        ],
        '30mm': [
          { label: 'DÉGÂTS APHEI', val: `${s30.damage.toFixed(0)}`, pct: Math.min(100, (s30.damage / 120) * 100) },
          { label: 'CADENCE / BANDE', val: `${s30.fireRate.toFixed(1)}/s · ${s30.magazineSize} obus`, pct: Math.min(100, (s30.magazineSize / 48) * 100) },
          { label: 'RAYON ÉCLATS', val: `${s30.splashRadius.toFixed(1)} m (Tir ami actif)`, pct: Math.min(100, (s30.splashRadius / 15) * 100) },
          { label: 'PÉNÉTRATION', val: `${Math.round(s30.armorPen * 100)}%`, pct: Math.round(s30.armorPen * 100) },
        ],
        '40mm': [
          { label: 'DÉGÂTS / OBUS', val: `${s40.damage.toFixed(0)}`, pct: Math.min(100, (s40.damage / 150) * 100) },
          { label: 'RAYON SPLASH', val: `${s40.splashRadius.toFixed(1)} m`, pct: Math.min(100, (s40.splashRadius / 20) * 100) },
          { label: 'SALVE / RECH.', val: `${s40.magazineSize} obus · ${s40.reloadTime.toFixed(1)} s`, pct: Math.min(100, (s40.magazineSize / 10) * 100) },
          { label: 'PÉNÉTRATION', val: `${Math.round(s40.armorPen * 100)}%`, pct: Math.round(s40.armorPen * 100) },
        ],
        '105mm': [
          { label: 'DÉGÂTS OBUSIER', val: `${s105.damage.toFixed(0)}`, pct: Math.min(100, (s105.damage / 600) * 100) },
          { label: 'ONDE DE CHOC', val: `${s105.splashRadius.toFixed(0)} m`, pct: Math.min(100, (s105.splashRadius / 46) * 100) },
          { label: 'VOL / RECHARGE', val: `${s105.flightTime.toFixed(1)} s · ${s105.reloadTime.toFixed(1)} s`, pct: Math.min(100, (1 - (s105.reloadTime - 1.8) / 3.0) * 100) },
          { label: 'PÉNÉTRATION', val: `100% (Anti-Char)`, pct: 100 },
        ],
        gbu39: [
          { label: 'DÉGÂTS CLUSTER', val: `${sgbu.damage.toFixed(0)} + 4 sous-mun.`, pct: 100 },
          { label: 'RAYON DE FRAPPE', val: `${sgbu.splashRadius.toFixed(0)} m (Géant)`, pct: 100 },
          { label: 'RECHARGEMENT', val: `${sgbu.reloadTime.toFixed(1)} s`, pct: Math.min(100, (1 - (sgbu.reloadTime - 4.0) / 6.0) * 100) },
          { label: 'PÉNÉTRATION', val: `100% (Thermobarique)`, pct: 100 },
        ],
        laser: [
          { label: 'DÉGÂTS DIRECTS', val: '920 (Charge tandem)', pct: 100 },
          { label: 'RAYON IMPACT', val: '18 m (Chirurgical)', pct: 68 },
          { label: 'RECHARGEMENT', val: `${sys.missileCooldown.toFixed(1)} s`, pct: Math.min(100, ((20 - sys.missileCooldown) / 12) * 100) },
          { label: 'GUIDAGE', val: 'Laser actif en direct', pct: 100 },
        ],
        flares: [
          { label: 'RIDEAU THERMIQUE', val: '14 leurres simultanés', pct: 100 },
          { label: 'EFFICACITÉ SAM', val: '100% déviation', pct: 100 },
          { label: 'RECHARGEMENT', val: `${sys.flareCooldown.toFixed(1)} s`, pct: Math.min(100, ((14 - sys.flareCooldown) / 10) * 100) },
          { label: 'COQUE AVION', val: `${sys.gunshipMaxHp} PV`, pct: Math.min(100, (sys.gunshipMaxHp / 175) * 100) },
        ],
      };

      guideContainer.innerHTML = WEAPON_ENCYCLOPEDIA.map((w) => {
        const bars = (liveMetrics[w.id] || [])
          .map(
            (st) => `
            <div class="wguide-stat-row">
              <div class="wguide-stat-labels"><span>${st.label}</span><strong>${st.val}</strong></div>
              <div class="wguide-bar"><div class="wguide-bar-fill" data-pct="${Math.max(8, Math.round(st.pct))}"></div></div>
            </div>
          `
          )
          .join('');

        return `
          <article class="weapon-guide-card">
            <div class="wguide-top">
              <div>
                <span class="wguide-cat">${w.category}</span>
                <h3>${w.title}</h3>
              </div>
              <div class="wguide-actions">
                <span class="wguide-key">${w.keyHint}</span>
                <button class="btn btn-ghost wguide-audio-btn js-preview-weapon" data-audio="${w.audioTest}" type="button">ÉCOUTER</button>
              </div>
            </div>
            <p class="wguide-summary">${w.summary}</p>
            <div class="wguide-stats">${bars}</div>
            <div class="wguide-details">
              <div><strong>Fonctionnement :</strong> ${w.mechanics}</div>
              <div><strong>Cibles idéales :</strong> ${w.bestTargets}</div>
              <div><strong>Zones conseillées :</strong> ${w.zoneDoctrine}</div>
            </div>
            <div class="wguide-tip"><strong>CONSEIL OFFICIER DE TIR :</strong> ${w.proTip}</div>
          </article>
        `;
      }).join('');

      // Largeur posée via CSSOM (et non en attribut style) pour rester compatible
      // avec une Content-Security-Policy stricte sans 'unsafe-inline'.
      guideContainer.querySelectorAll('.wguide-bar-fill[data-pct]').forEach((bar) => {
        bar.style.width = `${bar.dataset.pct}%`;
      });

      guideContainer.querySelectorAll('.js-preview-weapon').forEach((btn) => {
        btn.addEventListener('click', () => this.playArmoryWeaponPreview(btn.dataset.audio));
      });
    }

    const groups = [
      {
        id: '25mm',
        title: 'GAU-12 · 25 MM GATLING (SANS TIR AMI)',
        summary: `Dégâts ${s25.damage.toFixed(0)} · Cadence ${s25.fireRate.toFixed(1)}/s · Refroid. ${s25.coolRate.toFixed(0)}/s`,
      },
      {
        id: '30mm',
        title: 'GAU-23/A · 30 MM BUSHMASTER II',
        summary: `Dégâts ${s30.damage.toFixed(0)} · Bande ${s30.magazineSize} · Splash ${s30.splashRadius.toFixed(1)}m · Rech. ${s30.reloadTime.toFixed(1)}s`,
      },
      {
        id: '40mm',
        title: 'L/60 BOFORS · 40 MM AUTO',
        summary: `Dégâts ${s40.damage.toFixed(0)} · Clip ${s40.magazineSize} · Splash ${s40.splashRadius.toFixed(1)}m · Rech. ${s40.reloadTime.toFixed(1)}s`,
      },
      {
        id: '105mm',
        title: 'M102 · OBUSIER 105 MM',
        summary: `Dégâts ${s105.damage.toFixed(0)} · Splash ${s105.splashRadius.toFixed(0)}m · Vol ${s105.flightTime.toFixed(1)}s · Rech. ${s105.reloadTime.toFixed(1)}s`,
      },
      {
        id: 'gbu39',
        title: 'GBU-39 SDB · BOMBE PLANANTE CLUSTER',
        summary: `Dégâts ${sgbu.damage.toFixed(0)} + 4 sous-mun. · Rayon ${sgbu.splashRadius.toFixed(0)}m · Rech. ${sgbu.reloadTime.toFixed(1)}s`,
      },
      {
        id: 'systems',
        title: 'SYSTÈMES DE BORD FAS',
        summary: `Leurres ${sys.flareCooldown.toFixed(1)}s · AGM ${sys.missileCooldown.toFixed(1)}s · Coque ${sys.gunshipMaxHp} · Allié +${Math.round((sys.allyHpMultiplier - 1) * 100)}%`,
      },
    ];

    container.innerHTML = groups
      .map((g) => {
        const items = UPGRADE_CATALOG.filter((u) => u.weapon === g.id);
        const cards = items
          .map((u) => {
            const lvl = Number(p.upgrades[u.key] || 0);
            const maxed = lvl >= u.maxLevel;
            const cost = maxed ? 0 : u.costs[lvl];
            const affordable = !maxed && p.credits >= cost;
            const pips = Array.from({ length: u.maxLevel }, (_, i) =>
              `<span class="pip ${i < lvl ? 'filled' : ''}"></span>`
            ).join('');

            return `
              <div class="upgrade-item">
                <div class="upgrade-head">
                  <strong>${u.name}</strong>
                  <div class="pips">${pips}</div>
                </div>
                <p>${u.desc}</p>
                <button
                  class="btn ${maxed ? 'btn-ghost' : affordable ? 'btn-primary' : 'btn-muted'} js-buy-upgrade"
                  data-key="${u.key}"
                  ${maxed || !affordable ? 'disabled' : ''}
                >
                  ${maxed ? 'NIVEAU MAX' : `AMÉLIORER · ${cost} CR`}
                </button>
              </div>
            `;
          })
          .join('');

        return `
          <section class="armory-col">
            <h3>${g.title}</h3>
            <div class="armory-stat-strip">${g.summary}</div>
            ${cards}
          </section>
        `;
      })
      .join('');

    container.querySelectorAll('.js-buy-upgrade').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.key;
        const item = UPGRADE_CATALOG.find((x) => x.key === key);
        if (!item) return;
        const curLvl = Number(this.storage.profile.upgrades[key] || 0);
        if (curLvl >= item.maxLevel) return;
        const cost = item.costs[curLvl];
        if (this.storage.profile.credits < cost) return;

        this.audio.unlock();
        this.audio.playReloadComplete('105mm');

        const nextLvl = curLvl + 1;
        let nextCredits = this.storage.profile.credits - cost;
        const nextUpgrades = { ...this.storage.profile.upgrades, [key]: nextLvl };
        const nextMedals = [...(this.storage.profile.medals || [])];

        if (nextLvl >= item.maxLevel && !nextMedals.includes('max_arsenal')) {
          nextMedals.push('max_arsenal');
          nextCredits += 250;
          this.audio.playMedalUnlocked?.();
        }

        const res = await this.storage.saveProfile({
          credits: nextCredits,
          upgrades: nextUpgrades,
          medals: nextMedals,
        });
        this.updateConnectionBadge(res.source === 'mysql');
        this.renderArmory();
      });
    });
  }

  // ==================== DOSSIER CARRIÈRE & MÉDAILLES ====================

  renderMedals() {
    const grid = document.getElementById('medals-grid');
    const summary = document.getElementById('career-summary');
    if (!grid) return;

    const p = this.storage.profile;
    const unlocked = new Set(p.medals || []);

    if (summary) {
      summary.innerHTML = `
        <div class="debrief-stat"><span>SORTIES</span><strong>${p.total_sorties || 0}</strong></div>
        <div class="debrief-stat"><span>CIBLES DÉTRUITES</span><strong>${(p.total_kills || 0).toLocaleString('fr-FR')}</strong></div>
        <div class="debrief-stat"><span>CHARS LOURDS</span><strong>${p.tanks_destroyed || 0}</strong></div>
        <div class="debrief-stat"><span>SAM DÉVIÉS</span><strong>${p.missiles_flared || 0}</strong></div>
        <div class="debrief-stat"><span>RECORD SURVIE</span><strong>VAGUE ${p.best_survival_wave || 0}</strong></div>
        <div class="debrief-stat"><span>MÉDAILLES</span><strong>${unlocked.size}/${MEDALS_CATALOG.length}</strong></div>
      `;
    }

    grid.innerHTML = MEDALS_CATALOG.map((m) => {
      const has = unlocked.has(m.id);
      return `
        <article class="medal-card ${has ? 'unlocked' : 'locked'}">
          <div class="medal-icon">${m.icon}</div>
          <div class="medal-body">
            <div class="medal-head">
              <strong>${m.name}</strong>
              <span class="medal-reward">${has ? 'ACQUISE' : `+${m.reward} CR`}</span>
            </div>
            <p>${m.desc}</p>
          </div>
        </article>
      `;
    }).join('');
  }

  // ==================== CLASSEMENT ====================

  async loadLeaderboard(mode = 'survival') {
    const body = document.getElementById('leaderboard-body');
    const sourceBadge = document.getElementById('lb-source');
    if (!body) return;

    body.innerHTML = '<tr><td colspan="6" class="lb-empty">Chargement des relevés tactiques…</td></tr>';
    const { source, entries } = await this.storage.fetchLeaderboard(mode);

    this.updateConnectionBadge(source === 'mysql');
    if (sourceBadge) {
      sourceBadge.textContent = source === 'mysql' ? 'SOURCE : BASE MYSQL' : 'SOURCE : MÉMOIRE LOCALE (HORS-LIGNE)';
    }

    if (!entries.length) {
      body.innerHTML = '<tr><td colspan="6" class="lb-empty">Aucun score enregistré pour le moment.</td></tr>';
      return;
    }

    body.innerHTML = entries
      .map(
        (r, i) => `
        <tr class="${r.callsign === this.storage.profile.callsign ? 'self-row' : ''}">
          <td>#${i + 1}</td>
          <td class="mono-strong">${this.hud.escapeHtml(r.callsign)}</td>
          <td class="mono-strong">${Number(r.score).toLocaleString('fr-FR')}</td>
          <td>${mode === 'campaign' ? `OP-0${r.mission_id || 1}` : `VAGUE ${r.wave_reached}`}</td>
          <td>${r.kills}</td>
          <td>${Number(r.accuracy || 0).toFixed(0)}%</td>
        </tr>
      `
      )
      .join('');
  }

  // ==================== DÉBRIEFING ====================

  async showDebrief(summary) {
    this.lastRunSummary = summary;
    const p = this.storage.profile;

    const nextMissionUnlock =
      summary.victory && summary.mode === 'campaign'
        ? Math.min(CAMPAIGN_MISSIONS.length, Math.max(p.highest_mission, summary.missionId + 1))
        : p.highest_mission;

    const bestWave =
      summary.mode === 'survival'
        ? Math.max(p.best_survival_wave || 0, summary.waveReached)
        : p.best_survival_wave || 0;

    const [profRes, scoreRes] = await Promise.all([
      this.storage.saveProfile({
        credits: p.credits + summary.creditsEarned,
        highest_mission: nextMissionUnlock,
        total_kills: p.total_kills + summary.kills,
        total_sorties: p.total_sorties + 1,
        tanks_destroyed: (p.tanks_destroyed || 0) + (summary.tanksKilled || 0),
        missiles_flared: (p.missiles_flared || 0) + (summary.missilesFlared || 0),
        best_survival_wave: bestWave,
        medals: summary.newMedals || [],
      }),
      this.storage.submitScore({
        callsign: p.callsign,
        mode: summary.mode,
        mission_id: summary.missionId,
        score: summary.score,
        wave_reached: summary.waveReached,
        kills: summary.kills,
        accuracy: summary.accuracy,
        duration_sec: summary.durationSec,
      }),
    ]);

    this.updateConnectionBadge(profRes.source === 'mysql' || scoreRes.source === 'mysql');
    this.renderProfileBadges();

    const titleEl = document.getElementById('debrief-title');
    const subEl = document.getElementById('debrief-subtitle');
    if (titleEl) {
      titleEl.textContent = summary.victory ? 'MISSION ACCOMPLIE' : 'SORTIE INTERROMPUE';
      titleEl.className = summary.victory ? 'debrief-win' : 'debrief-fail';
    }
    if (subEl) {
      const reason = summary.failReason ? ` · ${summary.failReason}` : '';
      subEl.textContent = `${summary.missionName} [${summary.difficultyLabel || 'STANDARD'}]${reason} · Rang #${scoreRes.rank || '-'} (${scoreRes.source === 'mysql' ? 'MySQL' : 'Local'})`;
    }

    const gradeEl = document.getElementById('debrief-grade');
    if (gradeEl) {
      const g = summary.rankGrade || 'B';
      gradeEl.textContent = g;
      gradeEl.className = `debrief-grade grade-${g}`;
    }

    const wpnBox = document.getElementById('debrief-weapons');
    if (wpnBox && summary.killsByWeapon) {
      const kw = summary.killsByWeapon;
      wpnBox.innerHTML = `
        <span>25 MM : <strong>${kw['25mm'] || 0}</strong></span>
        <span>40 MM : <strong>${kw['40mm'] || 0}</strong></span>
        <span>105 MM : <strong>${kw['105mm'] || 0}</strong></span>
        <span>AGM / SEC. : <strong>${kw.other || 0}</strong></span>
      `;
    }

    document.getElementById('debrief-score').textContent = summary.score.toLocaleString('fr-FR');
    document.getElementById('debrief-kills').textContent = String(summary.kills);
    document.getElementById('debrief-accuracy').textContent = `${summary.accuracy.toFixed(1)}%`;
    document.getElementById('debrief-wave').textContent = String(summary.waveReached);
    document.getElementById('debrief-ally').textContent = `${summary.allyHealthPct}%`;
    document.getElementById('debrief-credits').textContent = `+${summary.creditsEarned} CR`;

    const medalsBox = document.getElementById('debrief-medals');
    if (medalsBox) {
      if (summary.newMedals && summary.newMedals.length > 0) {
        const names = summary.newMedals
          .map((id) => MEDALS_CATALOG.find((m) => m.id === id))
          .filter(Boolean)
          .map((m) => `<span class="debrief-medal-pill">${m.icon} ${m.name}</span>`)
          .join('');
        medalsBox.innerHTML = `<div class="debrief-medals-title">NOUVELLES MÉDAILLES</div>${names}`;
        medalsBox.classList.remove('hidden');
      } else {
        medalsBox.classList.add('hidden');
      }
    }

    const nextBtn = document.getElementById('btn-debrief-next');
    if (nextBtn) {
      const canNext =
        summary.victory &&
        summary.mode === 'campaign' &&
        summary.missionId < CAMPAIGN_MISSIONS.length;
      nextBtn.classList.toggle('hidden', !canNext);
    }

    this.showOverlay('screen-debrief');
  }

  registerPWA() {
    if (this.storage.isNativeApp) return;
    if ('serviceWorker' in navigator) {
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading) return;
        if (sessionStorage.getItem('spectre_sw_reloaded') === BUILD_ID) return;
        reloading = true;
        sessionStorage.setItem('spectre_sw_reloaded', BUILD_ID);
        window.location.reload();
      });

      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {});
    }

    const installBtn = document.getElementById('btn-install-pwa');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      if (installBtn) installBtn.classList.remove('hidden');
    });

    installBtn?.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      this.deferredInstallPrompt.prompt();
      await this.deferredInstallPrompt.userChoice;
      this.deferredInstallPrompt = null;
      installBtn.classList.add('hidden');
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__spectre130 = new AppController();
});
