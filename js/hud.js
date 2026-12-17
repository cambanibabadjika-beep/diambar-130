// SPECTRE-130 — HUD Tactique FLIR Militaire Réaliste
// Réticules dynamiques 25/40/105mm, indicateur d'anticipation balistique (FCC Lead Pip),
// radar d'orbite AC-130, coordonnées GPS/Zulu, alerte DANGER CLOSE, flèches de menace hors champ.

import * as THREE from '../assets/vendor/three.module.js';
import { WEAPON_ORDER, WORLD_SCALE } from './config.js';

export class TacticalHUD {
  constructor() {
    this.root = document.getElementById('hud-layer');
    this.elTopBar = document.querySelector?.('.hud-top-bar') || null;
    this._lastTopBarBottom = 0;
    this._layoutCheckAccum = 1;
    this._radarAccum = 1;
    this.isMobileHud = Boolean(
      typeof window !== 'undefined' &&
      (window.Capacitor?.isNativePlatform?.() ||
        window.matchMedia?.('(pointer: coarse)')?.matches ||
        ('ontouchstart' in window && Math.min(window.innerWidth, window.innerHeight) <= 960))
    );
    this.canvas = document.getElementById('hud-canvas');
    this.ctx = this.canvas.getContext('2d');

    this.elMission = document.getElementById('hud-mission-name');
    this.elWave = document.getElementById('hud-wave');
    this.elTimer = document.getElementById('hud-timer');
    this.elScore = document.getElementById('hud-score');
    this.elKills = document.getElementById('hud-kills');
    this.elCombo = document.getElementById('hud-combo');
    this.elAllyLabel = document.getElementById('hud-ally-label');
    this.elAllyPct = document.getElementById('hud-ally-pct');
    this.elAllyFill = document.getElementById('hud-ally-fill');
    this.elRadioFeed = document.getElementById('hud-radio-feed');
    this.elBanner = document.getElementById('hud-banner');
    this.elDayBtn = document.getElementById('hud-day-btn');
    this.elFlirBtn = document.getElementById('hud-flir-btn');
    this.elZoomBtn = document.getElementById('hud-zoom-btn');
    this.elMuteBtn = document.getElementById('hud-mute-btn');
    this.elTouchControls = document.getElementById('touch-controls');
    this.elSamAlert = document.getElementById('hud-sam-alert');
    this.elFcoCallout = document.getElementById('hud-fco-callout');
    this.elFcoTag = document.getElementById('hud-fco-tag');
    this.elFcoText = document.getElementById('hud-fco-text');
    this.elKillFeed = document.getElementById('hud-kill-feed');
    this.elMedalToast = document.getElementById('hud-medal-toast');
    this.elHullPct = document.getElementById('hud-hull-pct');
    this.elObjective = document.getElementById('hud-objective');
    this._objectiveValue = null;
    this.elFlareBtn = document.getElementById('weapon-btn-flares');
    this.elFlareStatus = document.getElementById('weapon-status-flares');
    this.elFlareBar = document.getElementById('weapon-bar-flares');
    this.elLaserBtn = document.getElementById('weapon-btn-laser');
    this.elLaserStatus = document.getElementById('weapon-status-laser');
    this.elLaserBar = document.getElementById('weapon-bar-laser');
    this.elBossBar = document.getElementById('hud-boss-bar');
    this.elBossFill = document.getElementById('hud-boss-fill');
    this.elBossPct = document.getElementById('hud-boss-pct');
    this.elRadarWrap = document.getElementById('hud-radar-wrap');
    this.elRadarCanvas = document.getElementById('hud-radar-canvas');
    this.radarCtx = this.elRadarCanvas ? this.elRadarCanvas.getContext('2d') : null;
    this.radarVisible = true;
    this.killFeedItems = [];
    this.medalToastTimer = 0;

    this.weaponEls = {};
    for (const id of WEAPON_ORDER) {
      this.weaponEls[id] = {
        btn: document.getElementById(`weapon-btn-${id}`),
        status: document.getElementById(`weapon-status-${id}`),
        bar: document.getElementById(`weapon-bar-${id}`),
        vol: document.getElementById(`weapon-vol-${id}`),
      };
    }

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.hitMarkerTimer = 0;
    this.hitMarkerKill = false;
    this.reticleBloom = 0;
    this.bannerTimer = 0;
    this.floatingTexts = [];
    this.radioEntries = [];
    this.clockBlink = 0;

    this._tmpVec = new THREE.Vector3();
    this.resize(this.width, this.height);
  }

  resize(w, h) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    // Netteté HD sur le HUD 2D mobile (1.75x) tout en évitant le shadowBlur logiciel
    const maxHudDpr = this.isMobileHud || this.width <= 960 ? 1.75 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxHudDpr);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._layoutCheckAccum = 1;
  }

  setVisible(visible) {
    this.root.classList.toggle('hidden', !visible);
  }

  setMissionHeader(name, allyLabel, mode) {
    if (this.elMission) this.elMission.textContent = name.toUpperCase();
    if (this.elAllyLabel) this.elAllyLabel.textContent = allyLabel;
    if (this.elWave) this.elWave.textContent = mode === 'survival' ? 'VAGUE 1' : 'VAGUE 1';
  }

  resetFeed() {
    this.radioEntries = [];
    this.floatingTexts = [];
    this.killFeedItems = [];
    if (this.elRadioFeed) this.elRadioFeed.innerHTML = '';
    if (this.elKillFeed) this.elKillFeed.innerHTML = '';
    if (this.elSamAlert) this.elSamAlert.classList.add('hidden');
    this.hideFcoCallout();
    this.setObjective(0);
  }

  showFcoCallout(text, tag = 'FCO · CIBLE', urgent = false) {
    if (!this.elFcoCallout) return;
    if (this.elFcoTag) this.elFcoTag.textContent = `🎙 FCO · ${tag}`;
    if (this.elFcoText) this.elFcoText.textContent = text;
    this.elFcoCallout.classList.remove('hidden');
    this.elFcoCallout.classList.toggle('is-urgent', Boolean(urgent));
  }

  hideFcoCallout() {
    if (this.elFcoCallout) {
      this.elFcoCallout.classList.add('hidden');
      this.elFcoCallout.classList.remove('is-urgent');
    }
  }

  /**
   * Affiche l'objectif restant (bunkers) — n'écrit dans le DOM que si la valeur change.
   */
  setObjective(remaining = 0) {
    if (!this.elObjective) return;
    const value = Math.max(0, Math.round(Number(remaining) || 0));
    if (value === this._objectiveValue) return;
    this._objectiveValue = value;
    if (value === 0) {
      this.elObjective.classList.add('hidden');
    } else {
      this.elObjective.classList.remove('hidden');
      this.elObjective.textContent = `OBJ · ${value} BUNKER${value > 1 ? 'S' : ''}`;
    }
  }

  setRadarVisible(visible) {
    this.radarVisible = Boolean(visible);
    if (this.elRadarWrap) {
      this.elRadarWrap.classList.toggle('hidden', !this.radarVisible);
      this.elRadarWrap.classList.toggle('mobile-open', this.radarVisible);
    }
  }

  addKillFeed(weaponTag, targetLabel, points, highlight = false) {
    if (!this.elKillFeed) return;
    this.killFeedItems.unshift({
      weaponTag,
      targetLabel,
      points,
      highlight,
      expiresAt: performance.now() + 4500,
    });
    this.killFeedItems = this.killFeedItems.slice(0, 5);
    this.renderKillFeedDom();
  }

  renderKillFeedDom() {
    if (!this.elKillFeed) return;
    const now = performance.now();
    this.killFeedItems = this.killFeedItems.filter((k) => k.expiresAt > now);
    this.elKillFeed.innerHTML = this.killFeedItems
      .map(
        (k) => `
        <div class="kf-item ${k.highlight ? 'kf-high' : ''}">
          <span class="kf-wpn">[${this.escapeHtml(k.weaponTag)}]</span>
          <span class="kf-tgt">${this.escapeHtml(k.targetLabel)}</span>
          <span class="kf-pts">+${k.points}</span>
        </div>`
      )
      .join('');
  }

  showMedalToast(medal) {
    if (!this.elMedalToast) return;
    this.elMedalToast.innerHTML = `
      <span class="medal-toast-icon">${medal.icon}</span>
      <div>
        <div class="medal-toast-eyebrow">MÉDAILLE DÉBLOQUÉE · +${medal.reward} CR</div>
        <strong>${this.escapeHtml(medal.name)}</strong>
      </div>
    `;
    this.elMedalToast.classList.add('show');
    this.medalToastTimer = 4.2;
  }

  triggerHitMarker(isKill = false) {
    this.hitMarkerTimer = isKill ? 0.34 : 0.18;
    this.hitMarkerKill = isKill;
  }

  triggerWeaponKick(weaponId = '25mm') {
    const kick = weaponId === '105mm' ? 18 : weaponId === '40mm' ? 9.5 : 4.2;
    this.reticleBloom = Math.min(24, this.reticleBloom + kick);
  }

  flashBanner(text) {
    if (!this.elBanner) return;
    this.elBanner.textContent = text;
    this.elBanner.classList.add('show');
    this.bannerTimer = 2.6;
  }

  spawnFloatingText(x, y, text, highlight = false) {
    this.floatingTexts.push({ x, y, text, highlight, age: 0, maxAge: 1.15 });
  }

  addRadioMessage(text, level = 'info') {
    const now = new Date();
    const ts = `${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    this.radioEntries.unshift({ ts, text, level });
    this.radioEntries = this.radioEntries.slice(0, 4);

    if (!this.elRadioFeed) return;
    this.elRadioFeed.innerHTML = this.radioEntries
      .map(
        (m) => `
        <div class="radio-line radio-${m.level}">
          <span class="radio-ts">[${m.ts}]</span>
          <span class="radio-tag">VHF</span>
          <span class="radio-msg">${this.escapeHtml(m.text)}</span>
        </div>`
      )
      .join('');
  }

  escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  updateMuteButton(muted) {
    if (this.elMuteBtn) {
      this.elMuteBtn.innerHTML = muted
        ? 'MUET<span class="kbd-hint"> [M]</span>'
        : 'AUDIO<span class="kbd-hint"> [M]</span>';
      this.elMuteBtn.classList.toggle('muted', muted);
    }
  }

  formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  // ==================== RENDU PRINCIPAL HUD ====================

  render(data) {
    const {
      dt,
      flirMode,
      camera,
      telemetry,
      aimGroundPoint,
      reticleScreen,
      weapons,
      entities,
      world,
      allyHealth,
      gunshipHpRatio = 1,
      samThreat = null,
      activeBoss = null,
      trackedTarget = null,
      spottedTarget = null,
      engineTelemetry = null,
      showLead = true,
      leadTrackRadius = 34,
      score,
      kills,
      wave,
      totalWaves,
      mode,
      elapsedMission,
      comboCount,
      fps,
      isTouch,
    } = data;

    this.clockBlink += dt;
    const isDay = flirMode === 'DAY';
    const isBhot = flirMode === 'BHOT';
    this.root.classList.toggle('bhot-theme', isBhot);
    this.root.classList.toggle('day-theme', isDay);
    if (this.elTouchControls) {
      this.elTouchControls.classList.toggle('touch-active', Boolean(isTouch));
    }

    if (this.elScore) this.elScore.textContent = score.toLocaleString('fr-FR');
    if (this.elKills) this.elKills.textContent = `${kills} CIBLE${kills > 1 ? 'S' : ''}`;
    if (this.elTimer) this.elTimer.textContent = this.formatTime(elapsedMission);
    if (this.elWave) {
      this.elWave.textContent = mode === 'survival' ? `VAGUE ${wave}` : `VAGUE ${wave}/${totalWaves}`;
    }
    if (this.elCombo) {
      if (comboCount >= 2) {
        this.elCombo.textContent = `COMBO x${comboCount}`;
        this.elCombo.classList.add('active');
      } else {
        this.elCombo.classList.remove('active');
      }
    }

    const pct = Math.round(allyHealth.ratio * 100);
    if (this.elAllyPct) this.elAllyPct.textContent = `${pct}%`;
    if (this.elAllyFill) {
      this.elAllyFill.style.width = `${pct}%`;
      this.elAllyFill.classList.toggle('low', pct <= 35);
      this.elAllyFill.classList.toggle('mid', pct > 35 && pct <= 65);
    }

    if (this.elDayBtn) {
      this.elDayBtn.textContent = isDay ? 'MODE: JOUR [V]' : 'MODE: FLIR [V]';
      this.elDayBtn.classList.toggle('day-active', isDay);
    }
    if (this.elFlirBtn) {
      this.elFlirBtn.textContent = isDay ? 'PASSER FLIR [T]' : isBhot ? 'FLIR: BHOT [T]' : 'FLIR: WHOT [T]';
    }
    if (this.elZoomBtn) {
      this.elZoomBtn.textContent = `ZOOM ${telemetry.zoom.label} [E]`;
    }

    // Mise à jour du dock d'armes
    for (const id of WEAPON_ORDER) {
      const st = weapons.state[id];
      const ui = this.weaponEls[id];
      if (!st || !ui || !ui.btn) continue;

      const isActive = weapons.activeWeaponId === id;
      ui.btn.classList.toggle('active', isActive);
      ui.btn.classList.toggle('overheated', Boolean(st.overheated));
      ui.btn.classList.toggle('reloading', Boolean(st.reloading));

      if (st.stats.usesHeat) {
        const heatPct = Math.round(st.heat);
        ui.status.textContent = st.overheated ? `SURCHAUFFE ${heatPct}%` : `CHALEUR ${heatPct}%`;
        ui.bar.style.width = `${heatPct}%`;
        ui.bar.classList.toggle('danger', st.overheated || heatPct > 75);
      } else if (st.reloading) {
        const progress = 1 - st.reloadTimer / st.stats.reloadTime;
        ui.status.textContent = `RECH. ${st.reloadTimer.toFixed(1)}s`;
        ui.bar.style.width = `${Math.round(progress * 100)}%`;
        ui.bar.classList.add('danger');
      } else {
        ui.status.textContent =
          id === '105mm' || id === 'gbu39' ? 'PRÊT [1/1]' : `OBUS ${st.ammo}/${st.maxAmmo}`;
        ui.bar.style.width = `${Math.round((st.ammo / st.maxAmmo) * 100)}%`;
        ui.bar.classList.remove('danger');
      }

      // Temps de vol réel vers le point visé (varie avec la distance de l'avion)
      if (ui.vol && camera) {
        const tof = camera.computeFlightTime(st.stats.muzzleVelocity, aimGroundPoint);
        ui.vol.textContent = `VOL ${tof.toFixed(1)}s`;
      }
    }

    if (this.elHullPct) {
      const hullP = Math.round(gunshipHpRatio * 100);
      this.elHullPct.textContent = `COQUE ${hullP}%`;
      this.elHullPct.classList.toggle('danger-txt', hullP <= 45);
    }

    // Alerte missile sol-air SAM
    if (this.elSamAlert) {
      if (samThreat) {
        this.elSamAlert.classList.remove('hidden');
        this.elSamAlert.textContent = `⚠ MISSILE SAM VERROUILLÉ · IMPACT ${samThreat.remaining.toFixed(1)}s · LARGUEZ LEURRES [F] !`;
      } else {
        this.elSamAlert.classList.add('hidden');
      }
    }

    // Barre de santé du Boss Blindé T-90M (si présent sur le champ de bataille)
    if (this.elBossBar && this.elBossFill && this.elBossPct) {
      if (activeBoss && activeBoss.alive) {
        const bp = Math.max(0, Math.round((activeBoss.hp / activeBoss.maxHp) * 100));
        this.elBossBar.classList.remove('hidden');
        this.elBossFill.style.width = `${bp}%`;
        this.elBossPct.textContent = `${bp}%`;
      } else {
        this.elBossBar.classList.add('hidden');
      }
    }

    // Bouton Missile Guidé Laser AGM-114 ([G] / [4])
    if (this.elLaserBtn && this.elLaserStatus && this.elLaserBar) {
      const activeLaser = weapons.hasActiveLaserMissile?.();
      const ready = weapons.missileCooldown <= 0;
      this.elLaserBtn.classList.toggle('laser-guiding', Boolean(activeLaser));
      this.elLaserBtn.classList.toggle('reloading', !ready && !activeLaser);
      if (activeLaser) {
        this.elLaserStatus.textContent = 'GUIDAGE LASER !';
        this.elLaserBar.style.width = '100%';
        this.elLaserBar.classList.remove('danger');
      } else if (ready) {
        this.elLaserStatus.textContent = 'PRÊT [G]';
        this.elLaserBar.style.width = '100%';
        this.elLaserBar.classList.remove('danger');
      } else {
        const prog = 1 - weapons.missileCooldown / Math.max(0.1, weapons.missileMaxCooldown);
        this.elLaserStatus.textContent = `RECH. ${weapons.missileCooldown.toFixed(1)}s`;
        this.elLaserBar.style.width = `${Math.round(prog * 100)}%`;
        this.elLaserBar.classList.add('danger');
      }
    }

    // Bouton Leurres IR [F] dans le dock d'armes
    if (this.elFlareBtn && this.elFlareStatus && this.elFlareBar) {
      const ready = weapons.flareCooldown <= 0;
      this.elFlareBtn.classList.toggle('flare-alert', Boolean(samThreat) && ready);
      this.elFlareBtn.classList.toggle('reloading', !ready);
      if (ready) {
        this.elFlareStatus.textContent = samThreat ? 'LARGUEZ [F] !' : 'PRÊT [F]';
        this.elFlareBar.style.width = '100%';
        this.elFlareBar.classList.remove('danger');
      } else {
        const prog = 1 - weapons.flareCooldown / Math.max(0.1, weapons.flareMaxCooldown);
        this.elFlareStatus.textContent = `RECH. ${weapons.flareCooldown.toFixed(1)}s`;
        this.elFlareBar.style.width = `${Math.round(prog * 100)}%`;
        this.elFlareBar.classList.add('danger');
      }
    }

    // Expiration kill-feed & toast médaille
    if (this.killFeedItems.length > 0 && Math.floor(this.clockBlink * 4) !== Math.floor((this.clockBlink - dt) * 4)) {
      this.renderKillFeedDom();
    }
    if (this.medalToastTimer > 0) {
      this.medalToastTimer -= dt;
      if (this.medalToastTimer <= 0 && this.elMedalToast) {
        this.elMedalToast.classList.remove('show');
      }
    }

    // Rendu du Radar Tactique Cliquable (limité à 15 FPS pour économiser CPU/batterie)
    if (this.radarVisible && this.radarCtx) {
      this._radarAccum = (this._radarAccum || 0) + dt;
      if (this._radarAccum >= 0.066) {
        this._radarAccum = 0;
        this.renderTacticalRadar({ camera, entities, world, aimGroundPoint, spottedTarget, isBhot, isDay });
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0 && this.elBanner) {
        this.elBanner.classList.remove('show');
      }
    }

    // ==================== RENDU CANVAS 2D TACTIQUE ====================
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const ink = isBhot
      ? 'rgba(18, 28, 24, 0.92)'
      : isDay
      ? 'rgba(240, 255, 246, 0.96)'
      : 'rgba(228, 255, 240, 0.90)';
    const inkDim = isBhot
      ? 'rgba(20, 36, 30, 0.45)'
      : isDay
      ? 'rgba(220, 255, 236, 0.72)'
      : 'rgba(195, 245, 220, 0.44)';
    const inkAlert = isBhot ? 'rgba(185, 20, 20, 0.95)' : 'rgba(255, 76, 58, 0.98)';
    const inkAlly = isBhot ? 'rgba(12, 110, 68, 0.95)' : 'rgba(92, 255, 168, 0.98)';

    ctx.save();
    // Évite ctx.shadowBlur logiciel très coûteux en CPU sur WebView Android
    if (isDay && !this.isMobileHud && !isTouch) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 3;
    }
    ctx.font = '600 11px "Consolas", "Courier New", monospace';

    // Mesure dynamique (throttlée à ~3 Hz) du bandeau haut pour éviter le layout thrashing
    let topBarBottom = this._lastTopBarBottom || 72;
    this._layoutCheckAccum = (this._layoutCheckAccum || 0) + dt;
    if (this.elTopBar && this._layoutCheckAccum >= 0.35) {
      this._layoutCheckAccum = 0;
      const rect = this.elTopBar.getBoundingClientRect();
      if (rect && rect.bottom > 10) {
        topBarBottom = Math.ceil(rect.bottom);
        if (Math.abs(topBarBottom - this._lastTopBarBottom) >= 2) {
          this._lastTopBarBottom = topBarBottom;
          this.root?.style.setProperty('--hud-top-bottom', `${topBarBottom}px`);
        }
      }
    }

    const isCompact = this.width < 820 || this.height < 520;
    if (!isCompact) {
      this.drawCornerBrackets(ctx, inkDim);
    }
    // Sur smartphone compact paysage (<520px de haut), on évite d'encombrer le haut avec le compas
    if (!isCompact || this.height >= 520) {
      this.drawCompassTape(ctx, telemetry.heading, ink, inkDim, isCompact ? Math.max(82, topBarBottom + 16) : 78);
    }

    if (!isCompact) {
      this.drawTelemetryPanel(ctx, telemetry, flirMode, fps, ink, inkDim, inkAlert, engineTelemetry);
      this.drawOrbitMiniDiagram(ctx, telemetry, ink, inkDim);
      this.drawSensorFooter(ctx, telemetry, ink, inkDim, inkAlert);
    }

    this.drawEntityMarkers(ctx, camera, entities, world, trackedTarget, inkAlly, inkAlert, inkDim);
    if (spottedTarget && spottedTarget.enemy && spottedTarget.enemy.alive) {
      try {
        this.drawFcoSpottedTarget(ctx, camera, spottedTarget, reticleScreen, isBhot);
      } catch {
        // Ne jamais interrompre le rendu du réticule de visée
      }
    }
    if (showLead) {
      this.drawBallisticLeadIndicator(ctx, camera, aimGroundPoint, weapons, entities, leadTrackRadius, ink, inkDim);
    }
    this.drawInFlightMarkers(ctx, camera, weapons, ink, inkDim, inkAlert);
    if (!isCompact && this.width >= 520) {
      this.drawDistanceScale(ctx, camera, aimGroundPoint, ink, inkDim);
    }

    // Vérifier proximité tirs alliés (DANGER TIR AMI — seul le 25 mm est 100 % sûr près des alliés !)
    let dangerClose = false;
    const activeW = weapons.getActiveState();
    const isSafeNearAllies = weapons.activeWeaponId === '25mm';
    if (!isSafeNearAllies && activeW) {
      const dangerDist = Math.max(18, activeW.stats.splashRadius + 10);
      for (const a of entities.allies) {
        if (!a.alive) continue;
        if (Math.hypot(a.x - aimGroundPoint.x, a.z - aimGroundPoint.z) < dangerDist) {
          dangerClose = true;
          break;
        }
      }
    }

    this.drawWeaponReticle(ctx, {
      rx: reticleScreen.x,
      ry: reticleScreen.y,
      camera,
      aimGroundPoint,
      weapons,
      dangerClose,
      ink,
      inkDim,
      inkAlert,
      dt,
    });

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.age += dt;
      const t = f.age / f.maxAge;
      if (t >= 1) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.font = f.highlight
        ? '700 16px "Consolas", monospace'
        : '700 13px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.highlight ? inkAlert : ink;
      ctx.fillText(f.text, f.x, f.y - t * 34);
      ctx.restore();
    }

    ctx.restore();
  }

  drawCornerBrackets(ctx, color) {
    const m = Math.min(this.width, this.height) < 620 ? 14 : 26;
    const L = 24;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(m, m + L); ctx.lineTo(m, m); ctx.lineTo(m + L, m);
    ctx.moveTo(this.width - m - L, m); ctx.lineTo(this.width - m, m); ctx.lineTo(this.width - m, m + L);
    ctx.moveTo(m, this.height - m - L); ctx.lineTo(m, this.height - m); ctx.lineTo(m + L, this.height - m);
    ctx.moveTo(this.width - m - L, this.height - m); ctx.lineTo(this.width - m, this.height - m); ctx.lineTo(this.width - m, this.height - m - L);
    ctx.stroke();
  }

  drawCompassTape(ctx, headingDeg, ink, inkDim, yPos = 78) {
    const cx = this.width * 0.5;
    const y = yPos;
    const halfW = Math.min(180, this.width * 0.22);
    const pxPerDeg = 3.2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - halfW, y - 16, halfW * 2, 30);
    ctx.clip();

    ctx.strokeStyle = inkDim;
    ctx.fillStyle = ink;
    ctx.lineWidth = 1;
    ctx.textAlign = 'center';

    const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
    const startDeg = Math.floor((headingDeg - 65) / 5) * 5;
    const endDeg = Math.ceil((headingDeg + 65) / 5) * 5;

    for (let d = startDeg; d <= endDeg; d += 5) {
      const diff = d - headingDeg;
      const x = cx + diff * pxPerDeg;
      const norm = ((d % 360) + 360) % 360;
      const isMajor = norm % 15 === 0;

      ctx.beginPath();
      ctx.moveTo(x, y + (isMajor ? 2 : 6));
      ctx.lineTo(x, y + 11);
      ctx.stroke();

      if (cardinals[norm]) {
        ctx.font = '700 11px "Consolas", monospace';
        ctx.fillText(cardinals[norm], x, y - 2);
      } else if (norm % 30 === 0) {
        ctx.font = '500 10px "Consolas", monospace';
        ctx.fillText(String(norm).padStart(3, '0'), x, y - 2);
      }
    }
    ctx.restore();

    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(cx, y + 13);
    ctx.lineTo(cx - 4, y + 19);
    ctx.lineTo(cx + 4, y + 19);
    ctx.closePath();
    ctx.fill();
  }

  drawTelemetryPanel(ctx, t, flirMode, fps, ink, inkDim, inkAlert, engineTelemetry = null) {
    const x = this.width - 28;
    const yBase = 104;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.font = '600 11px "Consolas", monospace';

    const lines = [
      `CAPTEUR  ${flirMode === 'DAY' ? 'EO JOUR ACES' : flirMode === 'BHOT' ? 'FLIR BHOT' : 'FLIR WHOT'}`,
      `ZOOM     ${t.zoom.label}`,
      `ALT      ${t.altitudeFt.toLocaleString('fr-FR')} FT`,
      `ORBITE   ${String(t.orbitDeg).padStart(3, '0')}°`,
      `ROULIS   ${t.bankDeg}° G`,
      `INCLIN.  -${t.pitch}°`,
      `PORTÉE   ${t.slantRangeM.toLocaleString('fr-FR')} M`,
      `SOL      ${t.groundRangeM.toLocaleString('fr-FR')} M`,
      `FREQ     ${fps} FPS`,
    ];
    if (engineTelemetry) {
      const wasmTag = engineTelemetry.wasmActive ? `WASM/${engineTelemetry.transport}` : engineTelemetry.transport;
      const drsPct = Math.round((engineTelemetry.drsScale || 1) * 100);
      const padTag = engineTelemetry.gamepadConnected ? ' · PAD' : '';
      lines.push(`MOTEUR   ${engineTelemetry.simHz}HZ · ${wasmTag} · DRS ${drsPct}%${padTag}`);
    }

    lines.forEach((line, idx) => {
      ctx.fillStyle = idx < 2 ? ink : inkDim;
      ctx.fillText(line, x, yBase + idx * 16);
    });

    // Voyant REC clignotant d'enregistrement caméra gunship + rappel balises IR alliées (MW2 Death From Above)
    const recY = yBase + lines.length * 16 + 8;
    if (Math.floor(this.clockBlink * 1.6) % 2 === 0) {
      ctx.fillStyle = inkAlert;
      ctx.beginPath();
      ctx.arc(x - 42, recY - 4, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = inkDim;
    ctx.fillText('REC', x - 6, recY);

    // Rappel tactique IR Strobe ("Ne pas tirer sur les balises clignotantes")
    const irCyc = this.clockBlink % 1.45;
    const irOn = irCyc < 0.12 || (irCyc > 0.22 && irCyc < 0.34);
    ctx.fillStyle = irOn ? ink : inkDim;
    ctx.fillText(`${irOn ? '◆' : '◇'} BALISES IR = ALLIÉS`, x, recY + 18);
    ctx.restore();
  }

  /**
   * Diagramme d'orbite circulaire AC-130 (bas-gauche) montrant la position en virage pylône
   */
  drawOrbitMiniDiagram(ctx, t, ink, inkDim) {
    const cx = 66;
    const cy = this.height - 92;
    const r = 28;

    ctx.save();
    ctx.strokeStyle = inkDim;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Croix centrale AO
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy); ctx.lineTo(cx + 5, cy);
    ctx.moveTo(cx, cy - 5); ctx.lineTo(cx, cy + 5);
    ctx.stroke();

    // Position de l'AC-130 sur l'orbite
    const px = cx + Math.cos(t.orbitRad) * r;
    const py = cy + Math.sin(t.orbitRad) * r;

    // Ligne de visée vers la cible
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(cx, cy);
    ctx.stroke();

    // Silhouette miniature de l'AC-130 orientée tangente au cercle
    ctx.translate(px, py);
    ctx.rotate(t.orbitRad + Math.PI / 2);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(1.8, 5);
    ctx.lineTo(-1.8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-7, -1, 14, 2);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = inkDim;
    ctx.font = '600 9px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PYLÔNE AC-130', cx, cy + r + 14);
    ctx.restore();
  }

  drawSensorFooter(ctx, t, ink, inkDim) {
    const y = this.height - 26;
    const now = new Date();
    const zulu = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}:${String(now.getUTCSeconds()).padStart(2, '0')}Z`;

    ctx.save();
    ctx.font = '600 10px "Consolas", monospace';
    ctx.fillStyle = inkDim;
    ctx.textAlign = 'left';
    ctx.fillText(`GRID ${t.coords}   UTC ${zulu}`, 34, y);
    ctx.textAlign = 'right';
    ctx.fillText('FCC BALISTIQUE ACTIF · AN/AAQ-26 FLIR', this.width - 34, y);
    ctx.restore();
  }

  /**
   * Calculateur de tir (FCC) : projette un repère d'anticipation balistique devant le véhicule le plus proche du viseur
   */
  drawBallisticLeadIndicator(ctx, camera, aimGroundPoint, weapons, entities, leadTrackRadius, ink, inkDim) {
    const active = weapons.getActiveState();
    if (!active) return;

    let closest = null;
    let bestDist = leadTrackRadius || 34;
    for (const e of entities.enemies) {
      if (!e.alive || e.spec.speed <= 0) continue;
      const spd = Math.hypot(e.vx, e.vz);
      if (spd < 2.5) continue;
      const d = Math.hypot(e.x - aimGroundPoint.x, e.z - aimGroundPoint.z);
      if (d < bestDist) {
        bestDist = d;
        closest = e;
      }
    }
    if (!closest) return;

    const tof = camera.computeFlightTime(active.stats.muzzleVelocity, aimGroundPoint);
    const curPos = new THREE.Vector3(closest.x, 2, closest.z);
    const leadPos = new THREE.Vector3(closest.x + closest.vx * tof, 2, closest.z + closest.vz * tof);

    const p0 = camera.worldToScreen(curPos, this.width, this.height);
    const p1 = camera.worldToScreen(leadPos, this.width, this.height);
    if (!p0.visible || !p1.visible) return;
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 8) return;

    ctx.save();
    ctx.strokeStyle = inkDim;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Losange d'anticipation balistique (viser ici pour toucher en mouvement !)
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    const s = 6;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y - s);
    ctx.lineTo(p1.x + s, p1.y);
    ctx.lineTo(p1.x, p1.y + s);
    ctx.lineTo(p1.x - s, p1.y);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = inkDim;
    ctx.font = '600 9px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`LEAD · ${tof.toFixed(1)}s`, p1.x, p1.y - 9);
    ctx.restore();
  }

  drawEntityMarkers(ctx, camera, entities, world, trackedTarget, inkAlly, inkAlert, inkDim) {
    // 1. Alliés IFF
    for (const a of entities.allies) {
      if (!a.alive) continue;
      this._tmpVec.set(a.x, a.kind === 'base' ? 14 : 6, a.z);
      const p = camera.worldToScreen(this._tmpVec, this.width, this.height);
      if (!p.visible) continue;

      ctx.save();
      ctx.strokeStyle = inkAlly;
      ctx.fillStyle = inkAlly;
      ctx.lineWidth = 1.6;
      const r = a.kind === 'base' ? 11 : 8;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - r);
      ctx.lineTo(p.x + r, p.y);
      ctx.lineTo(p.x, p.y + r);
      ctx.lineTo(p.x - r, p.y);
      ctx.closePath();
      ctx.stroke();

      ctx.font = '700 10px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`[ALLIÉ] ${a.label}`, p.x, p.y - r - 6);
      ctx.restore();
    }

    // 2. Dépôts de carburant intacts (cibles d'opportunité explosives)
    if (world && Array.isArray(world.fuelDepots)) {
      for (const f of world.fuelDepots) {
        if (f.destroyed) continue;
        this._tmpVec.set(f.x, 4.5, f.z);
        const p = camera.worldToScreen(this._tmpVec, this.width, this.height);
        if (!p.visible || p.x < 30 || p.x > this.width - 30 || p.y < 80 || p.y > this.height - 90) continue;
        ctx.save();
        ctx.fillStyle = inkDim;
        ctx.font = '600 9px "Consolas", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('[CARB.]', p.x, p.y - 8);
        ctx.restore();
      }
    }

    // 3. Cibles prioritaires + indicateurs de menace hors champ + cadre Autotrack [C]
    for (const e of entities.enemies) {
      if (!e.alive) continue;
      const isTracked = trackedTarget && trackedTarget.id === e.id;
      const isMajor =
        e.type === 'tank' ||
        e.type === 'boss_tank' ||
        e.type === 'bunker' ||
        e.type === 'sam' ||
        e.type === 'artillery' ||
        e.type === 'troop_truck';
      const isPriority = isMajor || e.type === 'rpg' || isTracked;
      const damaged = e.hp < e.maxHp;
      if (!isPriority && !damaged) continue;

      this._tmpVec.set(e.x, e.type === 'bunker' ? 9 : e.spec.isBoss ? 7.5 : 5.5, e.z);
      const p = camera.worldToScreen(this._tmpVec, this.width, this.height);

      const offscreen = !p.visible || p.x < 24 || p.x > this.width - 24 || p.y < 60 || p.y > this.height - 80;
      if (offscreen) {
        if (isMajor) {
          this.drawOffscreenChevron(ctx, p, inkAlert);
        }
        continue;
      }

      if (isTracked) {
        // Cadre pulsant AUTOTRACK FLIR
        ctx.save();
        ctx.strokeStyle = inkAlly;
        ctx.lineWidth = 2.0;
        const ts = 18 + Math.sin(this.clockBlink * 9) * 2.5;
        ctx.strokeRect(p.x - ts, p.y - ts, ts * 2, ts * 2);
        ctx.fillStyle = inkAlly;
        ctx.font = '700 9px "Consolas", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TRACK LOCK', p.x, p.y + ts + 12);
        ctx.restore();
      }

      if (isPriority) {
        ctx.save();
        ctx.strokeStyle = isMajor ? inkAlert : inkDim;
        ctx.lineWidth = e.spec.isBoss ? 2.0 : 1.25;
        const s = e.spec.isBoss ? 15 : isMajor ? 11 : 7;
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y - s + 4); ctx.lineTo(p.x - s, p.y - s); ctx.lineTo(p.x - s + 4, p.y - s);
        ctx.moveTo(p.x + s - 4, p.y - s); ctx.lineTo(p.x + s, p.y - s); ctx.lineTo(p.x + s, p.y - s + 4);
        ctx.moveTo(p.x - s, p.y + s - 4); ctx.lineTo(p.x - s, p.y + s); ctx.lineTo(p.x - s + 4, p.y + s);
        ctx.moveTo(p.x + s - 4, p.y + s); ctx.lineTo(p.x + s, p.y + s); ctx.lineTo(p.x + s, p.y + s - 4);
        ctx.stroke();

        if (isMajor) {
          ctx.fillStyle = inkAlert;
          ctx.font = '700 9px "Consolas", monospace';
          ctx.textAlign = 'center';
          const tagMap = {
            tank: 'CHAR',
            boss_tank: 'BOSS T-90M',
            bunker: 'BUNKER',
            sam: 'SAM AA',
            artillery: 'GRAD',
            troop_truck: 'TRANSPORT',
          };
          const baseTag = tagMap[e.type] || 'HOSTILE';
          ctx.fillText(e.aiLabel ? `${baseTag} · ${e.aiLabel}` : baseTag, p.x, p.y - s - 5);
        } else if (e.aiLabel && (camera.zoomLevel >= 2 || e.type === 'rpg')) {
          ctx.fillStyle = inkDim;
          ctx.font = '600 8px "Consolas", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(e.aiLabel, p.x, p.y - s - 4);
        }
        ctx.restore();
      }

      if (damaged) {
        const bw = e.spec.isBoss ? 44 : isMajor ? 32 : 20;
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(p.x - bw / 2, p.y + 11, bw, 3.5);
        ctx.fillStyle = inkAlert;
        ctx.fillRect(p.x - bw / 2, p.y + 11, bw * ratio, 3.5);
      }
    }
  }

  drawOffscreenChevron(ctx, proj, color) {
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    let dx = proj.x - cx;
    let dy = proj.y - cy;
    if (!proj.visible) {
      dx = -dx;
      dy = -dy;
    }
    const ang = Math.atan2(dy, dx);
    const padX = this.width * 0.44;
    const padY = this.height * 0.36;
    const ex = cx + Math.cos(ang) * padX;
    const ey = cy + Math.sin(ang) * padY;

    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.lineTo(4, 0);
    ctx.lineTo(-6, 5);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Désignateur visuel FCO : montre directement sur la carte 3D (ou au bord de l'écran si hors champ)
   * l'ennemi que la voix radio vient d'annoncer au joueur !
   */
  drawFcoSpottedTarget(ctx, camera, spotted, reticleScreen, isBhot) {
    const e = spotted.enemy;
    if (!e || !e.alive) return;

    this._tmpVec.set(e.x, e.type === 'bunker' ? 9.5 : e.spec?.isBoss ? 8 : 5.5, e.z);
    const p = camera.worldToScreen(this._tmpVec, this.width, this.height);
    const refPt = camera.gimbalTarget || camera.desiredGimbal || { x: 0, z: 0 };
    const distM = Math.round(Math.hypot(e.x - refPt.x, e.z - refPt.z) * WORLD_SCALE.metersPerUnit);

    const pulse = 0.5 + 0.5 * Math.sin(this.clockBlink * 10);
    const accent = spotted.urgent
      ? (isBhot ? '#c61a14' : '#ff5542')
      : (isBhot ? '#b86200' : '#ffd166');
    const offscreen = !p.visible || p.x < 36 || p.x > this.width - 36 || p.y < 76 || p.y > this.height - 92;

    if (offscreen) {
      const cx = this.width * 0.5;
      const cy = this.height * 0.5;
      let dx = p.x - cx;
      let dy = p.y - cy;
      if (!p.visible) { dx = -dx; dy = -dy; }
      const ang = Math.atan2(dy, dx);
      const padX = Math.max(80, this.width * 0.42);
      const padY = Math.max(70, this.height * 0.34);
      const ex = cx + Math.cos(ang) * padX;
      const ey = cy + Math.sin(ang) * padY;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = accent;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = 1.5;
      const sz = 11 + pulse * 3;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.75, -sz * 0.65);
      ctx.lineTo(-sz * 0.35, 0);
      ctx.lineTo(-sz * 0.75, sz * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      const label = `FCO · ${spotted.shortTag} [${spotted.weaponHint}] · ${distM}M`;
      ctx.font = '800 10px "Consolas", monospace';
      const tw = ctx.measureText(label).width + 12;
      const lx = Math.max(tw * 0.5 + 10, Math.min(this.width - tw * 0.5 - 10, ex - Math.cos(ang) * 26));
      const ly = Math.max(82, Math.min(this.height - 96, ey - Math.sin(ang) * 20));
      ctx.fillStyle = 'rgba(6, 12, 10, 0.88)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.fillRect(lx - tw * 0.5, ly - 10, tw, 20);
      ctx.strokeRect(lx - tw * 0.5, ly - 10, tw, 20);
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx, ly);
      ctx.restore();
      return;
    }

    // Cible visible : ligne pointillée depuis le viseur + onde radar + losange pulsant + badge tactique
    ctx.save();
    const rx = reticleScreen?.x ?? this.width * 0.5;
    const ry = reticleScreen?.y ?? this.height * 0.5;
    const dRet = Math.hypot(p.x - rx, p.y - ry);
    if (dRet > 54) {
      const ux = (p.x - rx) / dRet;
      const uy = (p.y - ry) / dRet;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.54;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(rx + ux * 36, ry + uy * 36);
      ctx.lineTo(p.x - ux * 24, p.y - uy * 24);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    const pingPhase = (this.clockBlink * 1.45) % 1;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = (1 - pingPhase) * 0.85;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 14 + pingPhase * 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const dSize = 18 + pulse * 4;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - dSize);
    ctx.lineTo(p.x + dSize, p.y);
    ctx.lineTo(p.x, p.y + dSize);
    ctx.lineTo(p.x - dSize, p.y);
    ctx.closePath();
    ctx.stroke();

    const badge = `▶ FCO · ${spotted.shortTag} · ${spotted.weaponHint}`;
    ctx.font = '800 10px "Consolas", monospace';
    const bw = ctx.measureText(badge).width + 12;
    const by = p.y - dSize - 16;
    ctx.fillStyle = 'rgba(6, 12, 10, 0.88)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.3;
    ctx.fillRect(p.x - bw * 0.5, by - 9, bw, 18);
    ctx.strokeRect(p.x - bw * 0.5, by - 9, bw, 18);
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, p.x, by);
    ctx.restore();
  }

  drawInFlightMarkers(ctx, camera, weapons, ink, inkDim, inkAlert) {
    // Avec un temps de vol réel (2 à 11 s), plusieurs obus peuvent viser le même point.
    // Règle d'affichage : un tick discret par obus, mais un seul anneau de compte à rebours
    // et un seul libellé TOF par arme — ceux de l'obus le plus proche de l'impact.
    const soonest = {};
    const visible = [];
    let drawn25 = 0;

    // Passe 1 : projeter les impacts visibles et repérer, par arme, l'obus le plus proche du sol
    for (const proj of weapons.projectiles) {
      const remaining = Math.max(0, proj.flightTime - proj.elapsed);
      const p = camera.worldToScreen(proj.impact, this.width, this.height);
      if (!p.visible) continue;
      // Un impact hors champ (obus tiré avant un zoom/déplacement du gimbal) n'est pas dessiné
      if (p.x < -30 || p.x > this.width + 30 || p.y < -30 || p.y > this.height + 30) continue;

      const id = proj.weaponId;
      const is25 = id === '25mm';
      if (is25) {
        if (drawn25 >= 40) continue; // plafond : ~35 obus en vol au maximum en usage normal
        drawn25++;
      }
      const entry = {
        id,
        x: p.x,
        y: p.y,
        remaining,
        progress: Math.min(1, proj.elapsed / Math.max(0.01, proj.flightTime)),
        is25,
      };
      visible.push(entry);
      const cur = soonest[id];
      if (!cur || remaining < cur.remaining) soonest[id] = entry;
    }

    // Passe 2 : un tick discret pour chaque obus, sauf ceux qui portent l'anneau + libellé
    for (const v of visible) {
      if (v === soonest[v.id]) continue;
      const r = v.is25 ? 3 : 4;
      ctx.save();
      ctx.strokeStyle = v.is25 ? inkDim : v.id === '105mm' ? inkAlert : ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(v.x - r, v.y); ctx.lineTo(v.x + r, v.y);
      ctx.moveTo(v.x, v.y - r); ctx.lineTo(v.x, v.y + r);
      ctx.stroke();
      ctx.restore();
    }

    // Passe 3 : anneau de compte à rebours + libellé, un par arme
    for (const id of Object.keys(soonest)) {
      const m = soonest[id];
      const is25 = id === '25mm';
      const is105 = id === '105mm';
      const col = is25 ? ink : is105 ? inkAlert : ink;
      const r = is25 ? 6 : 5;

      ctx.save();
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = is25 ? 1.4 : 1.25;
      ctx.beginPath();
      ctx.moveTo(m.x - r, m.y); ctx.lineTo(m.x + r, m.y);
      ctx.moveTo(m.x, m.y - r); ctx.lineTo(m.x, m.y + r);
      ctx.stroke();

      // Anneau de compte à rebours : se remplit à mesure que l'obus approche du sol
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.progress);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.font = '700 10px "Consolas", monospace';
      if (is25) {
        // 25 mm : libellé à gauche pour ne pas chevaucher celui du 40/105 mm au même point
        ctx.textAlign = 'right';
        ctx.fillText(`25 MM · TOF ${m.remaining.toFixed(1)}s`, m.x - 14, m.y + 3);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(`TOF ${m.remaining.toFixed(1)}s`, m.x + 14, m.y + 3);
      }
      ctx.restore();
    }
  }

  /**
   * Barème de distance gradué au niveau du point visé (échelle unique WORLD_SCALE).
   * La longueur en pixels est calculée par projection réelle : le barème reste juste à tous les zooms.
   */
  drawDistanceScale(ctx, camera, aimGroundPoint, ink, inkDim) {
    if (!camera || !aimGroundPoint) return;
    const candidates = [100, 200, 250, 500, 1000, 2000];
    const MAX_PX = 190;
    let chosen = candidates[0];
    let px = camera.worldRadiusToScreenPixels(
      aimGroundPoint,
      candidates[0] / WORLD_SCALE.metersPerUnit,
      this.width,
      this.height
    );
    for (const m of candidates) {
      const p = camera.worldRadiusToScreenPixels(
        aimGroundPoint,
        m / WORLD_SCALE.metersPerUnit,
        this.width,
        this.height
      );
      if (p <= MAX_PX) {
        chosen = m;
        px = p;
      }
    }
    if (!isFinite(px) || px < 12) return;

    // Ancré à gauche, au-dessus du diagramme d'orbite : le centre bas est occupé par le dock d'armes
    const x0 = 34;
    const y = this.height - 148;
    const x1 = x0 + px;

    ctx.save();
    ctx.strokeStyle = inkDim;
    ctx.fillStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y - 6); ctx.lineTo(x0, y + 4);
    ctx.lineTo(x1, y + 4); ctx.lineTo(x1, y - 6);
    ctx.stroke();
    // Graduations intermédiaires (1/4, 1/2, 3/4)
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i <= 3; i++) {
      const x = x0 + (px * i) / 4;
      const h = i === 2 ? 7 : 4;
      ctx.moveTo(x, y + 4); ctx.lineTo(x, y + 4 - h);
    }
    ctx.stroke();

    ctx.font = '600 10px "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = inkDim;
    ctx.fillText(`ÉCHELLE SOL · ${chosen} M`, x0, y - 10);
    ctx.restore();
  }

  drawWeaponReticle(ctx, { rx, ry, camera, aimGroundPoint, weapons, dangerClose, ink, inkDim, inkAlert, dt }) {
    const id = weapons.activeWeaponId;
    const st = weapons.state[id];
    if (!st) return;

    const blocked = st.overheated || st.reloading;
    const mainColor = blocked || dangerClose ? inkAlert : ink;
    // Temps de vol réel vers le point visé + portée oblique en mètres (échelle WORLD_SCALE)
    const liveTof = camera.computeFlightTime(st.stats.muzzleVelocity, aimGroundPoint);
    const liveRangeM = Math.round(camera.slantRangeMeters(aimGroundPoint));

    // Décroissance fluide du recul visuel du réticule (effet canon embarqué Shadow Company)
    this.reticleBloom = Math.max(0, this.reticleBloom - dt * (id === '105mm' ? 32 : id === '40mm' ? 38 : 42));
    const bloom = this.reticleBloom;

    ctx.save();
    ctx.strokeStyle = mainColor;
    ctx.fillStyle = mainColor;
    ctx.lineWidth = 1.65;

    if (id === '25mm') {
      // Réticule Shadow Company GAU-12 25 mm : croix fine + crochets L réactifs au recul rotatif
      const gap = 5 + bloom * 0.7;
      const len = 16;
      ctx.beginPath();
      ctx.moveTo(rx - gap - len, ry); ctx.lineTo(rx - gap, ry);
      ctx.moveTo(rx + gap, ry); ctx.lineTo(rx + gap + len, ry);
      ctx.moveTo(rx, ry - gap - len); ctx.lineTo(rx, ry - gap);
      ctx.moveTo(rx, ry + gap); ctx.lineTo(rx, ry + gap + len);
      ctx.stroke();

      // Crochets d'angle tactiques (s'écartent en rafale)
      const b = 15 + bloom * 0.65;
      const bl = 5;
      ctx.strokeStyle = inkDim;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(rx - b, ry - b + bl); ctx.lineTo(rx - b, ry - b); ctx.lineTo(rx - b + bl, ry - b);
      ctx.moveTo(rx + b - bl, ry - b); ctx.lineTo(rx + b, ry - b); ctx.lineTo(rx + b, ry - b + bl);
      ctx.moveTo(rx - b, ry + b - bl); ctx.lineTo(rx - b, ry + b); ctx.lineTo(rx - b + bl, ry + b);
      ctx.moveTo(rx + b - bl, ry + b); ctx.lineTo(rx + b, ry + b); ctx.lineTo(rx + b, ry + b - bl);
      ctx.stroke();

      ctx.fillStyle = mainColor;
      ctx.fillRect(rx - 1.2, ry - 1.2, 2.4, 2.4);

      if (st.heat > 2) {
        const heatRatio = Math.min(1, st.heat / 100);
        ctx.beginPath();
        ctx.strokeStyle = st.overheated || heatRatio > 0.78 ? inkAlert : inkDim;
        ctx.lineWidth = 2.4;
        ctx.arc(rx, ry, 27 + bloom * 0.35, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * heatRatio);
        ctx.stroke();
      }
    } else if (id === '30mm') {
      // Réticule AC-130J GAU-23/A 30 mm Bushmaster II : losange APHEI de précision + bras gradués + jauge bande
      const projPx = camera.worldRadiusToScreenPixels(
        aimGroundPoint,
        st.stats.splashRadius,
        this.width,
        this.height
      );
      const r = Math.max(18, Math.min(54, projPx)) + bloom * 0.45;
      const d = 12 + bloom * 0.45;

      ctx.beginPath();
      ctx.moveTo(rx, ry - d);
      ctx.lineTo(rx + d, ry);
      ctx.lineTo(rx, ry + d);
      ctx.lineTo(rx - d, ry);
      ctx.closePath();
      ctx.stroke();

      const arm = Math.max(34, r + 14);
      ctx.beginPath();
      ctx.moveTo(rx - arm, ry); ctx.lineTo(rx - d - 4, ry);
      ctx.moveTo(rx + d + 4, ry); ctx.lineTo(rx + arm, ry);
      ctx.moveTo(rx, ry - arm * 0.72); ctx.lineTo(rx, ry - d - 4);
      ctx.moveTo(rx, ry + d + 4); ctx.lineTo(rx, ry + arm * 0.72);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = inkDim;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillRect(rx - 1.4, ry - 1.4, 2.8, 2.8);

      const barW = 46;
      const by = ry + d + 14;
      const ratio = st.reloading ? 1 - st.reloadTimer / st.stats.reloadTime : st.ammo / Math.max(1, st.maxAmmo);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(rx - barW * 0.5, by, barW, 3.5);
      ctx.fillStyle = st.reloading ? inkAlert : mainColor;
      ctx.fillRect(rx - barW * 0.5, by, barW * Math.max(0, Math.min(1, ratio)), 3.5);
    } else if (id === '40mm') {
      // Réticule Shadow Company Bofors 40 mm : longs bras gradués (mil-dots) + boîte de dispersion + pips d'obus
      const projPx = camera.worldRadiusToScreenPixels(
        aimGroundPoint,
        st.stats.splashRadius,
        this.width,
        this.height
      );
      const r = Math.max(24, Math.min(70, projPx)) + bloom * 0.55;
      const armLen = Math.max(48, r + 24);
      const box = 9 + bloom * 0.35;

      // Boîte centrale de précision
      ctx.strokeRect(rx - box, ry - box, box * 2, box * 2);

      // Cercle de souffle discret
      ctx.save();
      ctx.strokeStyle = inkDim;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Longs bras stadiamétriques avec graduations mil-dot
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx - armLen, ry); ctx.lineTo(rx - box - 4, ry);
      ctx.moveTo(rx + box + 4, ry); ctx.lineTo(rx + armLen, ry);
      ctx.moveTo(rx, ry - armLen); ctx.lineTo(rx, ry - box - 4);
      ctx.moveTo(rx, ry + box + 4); ctx.lineTo(rx, ry + armLen);
      for (let t = 1; t <= 3; t++) {
        const d = box + 12 + t * 11;
        if (d < armLen - 2) {
          const h = t === 2 ? 5 : 3;
          ctx.moveTo(rx - d, ry - h); ctx.lineTo(rx - d, ry + h);
          ctx.moveTo(rx + d, ry - h); ctx.lineTo(rx + d, ry + h);
          ctx.moveTo(rx - h, ry - d); ctx.lineTo(rx + h, ry - d);
          ctx.moveTo(rx - h, ry + d); ctx.lineTo(rx + h, ry + d);
        }
      }
      ctx.stroke();
      ctx.fillRect(rx - 1.5, ry - 1.5, 3, 3);

      // Pips d'obus restants dans le chargeur Bofors juste sous le viseur
      const maxPips = Math.min(8, st.maxAmmo || 5);
      const pipW = 7;
      const pipGap = 4;
      const totalW = maxPips * pipW + (maxPips - 1) * pipGap;
      const py = ry + box + 14;
      for (let i = 0; i < maxPips; i++) {
        const px = rx - totalW * 0.5 + i * (pipW + pipGap);
        if (i < st.ammo && !st.reloading) {
          ctx.fillStyle = mainColor;
          ctx.fillRect(px, py, pipW, 4);
        } else {
          ctx.strokeStyle = inkDim;
          ctx.lineWidth = 1;
          ctx.strokeRect(px, py, pipW, 4);
        }
      }

      if (st.reloading) {
        const prog = 1 - st.reloadTimer / st.stats.reloadTime;
        ctx.beginPath();
        ctx.strokeStyle = inkAlert;
        ctx.lineWidth = 2.6;
        ctx.arc(rx, ry, r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        ctx.stroke();
      }
    } else if (id === '105mm') {
      // Réticule iconique Shadow Company M102 105 mm : grand cadre carré à coins tactiques + anneau de souffle
      const projPx = camera.worldRadiusToScreenPixels(
        aimGroundPoint,
        st.stats.splashRadius,
        this.width,
        this.height
      );
      const r = Math.max(48, Math.min(150, projPx)) + bloom * 0.7;
      const box = Math.max(38, Math.min(96, r * 0.68));
      const cLen = Math.max(16, box * 0.34);

      // Anneau de souffle externe en pointillés fins
      ctx.save();
      ctx.strokeStyle = inkDim;
      ctx.lineWidth = 1.15;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Grand cadre carré AC-130 (coins épais caractéristiques du 105 mm)
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(rx - box, ry - box + cLen); ctx.lineTo(rx - box, ry - box); ctx.lineTo(rx - box + cLen, ry - box);
      ctx.moveTo(rx + box - cLen, ry - box); ctx.lineTo(rx + box, ry - box); ctx.lineTo(rx + box, ry - box + cLen);
      ctx.moveTo(rx - box, ry + box - cLen); ctx.lineTo(rx - box, ry + box); ctx.lineTo(rx - box + cLen, ry + box);
      ctx.moveTo(rx + box - cLen, ry + box); ctx.lineTo(rx + box, ry + box); ctx.lineTo(rx + box, ry + box - cLen);
      ctx.stroke();

      // Croix centrale ouverte de précision + graduations externes
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx - box - 26, ry); ctx.lineTo(rx - 10, ry);
      ctx.moveTo(rx + 10, ry); ctx.lineTo(rx + box + 26, ry);
      ctx.moveTo(rx, ry - box - 22); ctx.lineTo(rx, ry - 10);
      ctx.moveTo(rx, ry + 10); ctx.lineTo(rx, ry + box + 22);
      ctx.stroke();

      ctx.fillRect(rx - 1.5, ry - 1.5, 3, 3);

      // Barre horizontale de rechargement culasse 105 mm juste sous le cadre
      if (st.reloading) {
        const prog = 1 - st.reloadTimer / st.stats.reloadTime;
        const barW = box * 1.4;
        const by = ry + box + 10;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(rx - barW * 0.5, by, barW, 4);
        ctx.fillStyle = inkAlert;
        ctx.fillRect(rx - barW * 0.5, by, barW * prog, 4);
      }
    } else if (id === 'gbu39') {
      // Réticule AC-130J GBU-39 SDB : grande zone GPS/Cluster + portes diagonales X + barre soute BRU-61
      const projPx = camera.worldRadiusToScreenPixels(
        aimGroundPoint,
        st.stats.splashRadius,
        this.width,
        this.height
      );
      const r = Math.max(58, Math.min(175, projPx)) + bloom * 0.6;

      ctx.save();
      ctx.strokeStyle = dangerClose ? inkAlert : 'rgba(255, 209, 102, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([12, 6]);
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(rx, ry, r * 0.52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const inner = 14;
      const outer = Math.min(r * 0.82, 68);
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        ctx.moveTo(rx + sx * inner, ry + sy * inner);
        ctx.lineTo(rx + sx * outer, ry + sy * outer);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.stroke();

      if (st.reloading) {
        const prog = 1 - st.reloadTimer / st.stats.reloadTime;
        const barW = 92;
        const by = ry + Math.min(r * 0.65, 64) + 12;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
        ctx.fillRect(rx - barW * 0.5, by, barW, 4.5);
        ctx.fillStyle = inkAlert;
        ctx.fillRect(rx - barW * 0.5, by, barW * prog, 4.5);
      }
    }

    // Alerte DANGER TIR AMI si viseur sur troupes alliées (hors 25 mm)
    if (dangerClose) {
      ctx.font = '700 10px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = inkAlert;
      const warnY = ry - (id === 'gbu39' ? 76 : id === '105mm' ? 62 : id === '40mm' ? 38 : 34);
      ctx.fillText('! DANGER TIR AMI · PASSEZ AU 25 MM !', rx, warnY);
    }

    // Statut calibre & temps de vol dynamique + indicateur Désignateur Laser actif
    ctx.font = '700 10px "Consolas", monospace';
    ctx.textAlign = 'center';
    if (weapons.hasActiveLaserMissile?.()) {
      ctx.save();
      ctx.strokeStyle = inkAlert;
      ctx.lineWidth = 1.6;
      const lr = 16 + Math.sin(this.clockBlink * 18) * 3;
      ctx.beginPath();
      ctx.arc(rx, ry, lr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = inkAlert;
      ctx.fillText('● LASER DESIGNATOR ON · AGM-114', rx, ry - 48);
      ctx.restore();
    }

    const tagY = ry + (id === 'gbu39' ? 78 : id === '105mm' ? 68 : id === '40mm' ? 42 : 36);
    if (st.overheated) {
      ctx.fillStyle = inkAlert;
      ctx.fillText('SURCHAUFFE · REFROIDISSEMENT', rx, tagY);
    } else if (st.reloading) {
      ctx.fillStyle = inkAlert;
      ctx.fillText(`CHARGEMENT ${st.reloadTimer.toFixed(1)}s`, rx, tagY);
    } else {
      ctx.fillStyle = inkDim;
      ctx.fillText(
        `${st.stats.shortName} · ${liveRangeM.toLocaleString('fr-FR')} M · TOF ${liveTof.toFixed(1)}s · CLEAR HOT`,
        rx,
        tagY
      );
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
      const s = this.hitMarkerKill ? 14 : 9;
      ctx.strokeStyle = this.hitMarkerKill ? inkAlert : ink;
      ctx.lineWidth = this.hitMarkerKill ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(rx - s, ry - s); ctx.lineTo(rx - 4, ry - 4);
      ctx.moveTo(rx + s, ry - s); ctx.lineTo(rx + 4, ry - 4);
      ctx.moveTo(rx - s, ry + s); ctx.lineTo(rx - 4, ry + 4);
      ctx.moveTo(rx + s, ry + s); ctx.lineTo(rx + 4, ry + 4);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Radar Tactique 360° interactif (cliquable pour orienter le gimbal instantanément)
   */
  renderTacticalRadar({ camera, entities, world, aimGroundPoint, spottedTarget = null, isBhot, isDay }) {
    const c = this.elRadarCanvas;
    const ctx = this.radarCtx;
    if (!c || !ctx) return;

    const size = c.width;
    const half = size / 2;
    const worldSpan = 425;
    const toPx = (wx, wz) => ({
      x: half + (wx / worldSpan) * (half - 8),
      y: half + (wz / worldSpan) * (half - 8),
    });

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = isBhot
      ? 'rgba(232, 240, 236, 0.85)'
      : isDay
      ? 'rgba(12, 24, 18, 0.84)'
      : 'rgba(5, 11, 9, 0.82)';
    ctx.fillRect(0, 0, size, size);

    // Cercles concentriques + axes
    const gridCol = isBhot ? 'rgba(18, 42, 32, 0.22)' : 'rgba(126, 255, 184, 0.20)';
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    [0.33, 0.66, 0.94].forEach((f) => {
      ctx.beginPath();
      ctx.arc(half, half, half * f, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(half, 4); ctx.lineTo(half, size - 4);
    ctx.moveTo(4, half); ctx.lineTo(size - 4, half);
    ctx.stroke();

    // Balayage radar rotatif
    const sweep = (this.clockBlink * 1.4) % (Math.PI * 2);
    ctx.strokeStyle = isBhot ? 'rgba(15, 105, 65, 0.45)' : 'rgba(126, 255, 184, 0.42)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.lineTo(half + Math.cos(sweep) * (half - 4), half + Math.sin(sweep) * (half - 4));
    ctx.stroke();

    // Topographie détaillée sur le radar (Océan Atlantique, oasis, rivière méandrante, voie ferrée, piste aérienne, routes, enceinte FOB/LZ, étiquettes)
    if (world && world.radarFeatures) {
      const rf = world.radarFeatures;
      if (typeof rf.oceanWestX === 'number') {
        const cxOcean = toPx(rf.oceanWestX, 0).x;
        ctx.fillStyle = isBhot ? 'rgba(22, 74, 120, 0.30)' : 'rgba(28, 118, 178, 0.36)';
        ctx.fillRect(0, 0, Math.max(0, cxOcean), size);
        ctx.fillStyle = isBhot ? 'rgba(176, 148, 102, 0.32)' : 'rgba(232, 206, 152, 0.28)';
        ctx.fillRect(Math.max(0, cxOcean), 0, 5, size);
      }
      if (Array.isArray(rf.oases) && rf.oases.length > 0) {
        for (const oa of rf.oases) {
          const op = toPx(oa.x, oa.z);
          const or = Math.max(4, (oa.r / worldSpan) * (half - 8));
          ctx.fillStyle = isBhot ? 'rgba(28, 104, 72, 0.25)' : 'rgba(66, 158, 92, 0.24)';
          ctx.beginPath();
          ctx.arc(op.x, op.y, or + 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = isBhot ? 'rgba(22, 86, 128, 0.38)' : 'rgba(68, 186, 218, 0.42)';
          ctx.beginPath();
          ctx.arc(op.x, op.y, or, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (Array.isArray(rf.riverPath) && rf.riverPath.length >= 2) {
        ctx.save();
        ctx.strokeStyle = isBhot ? 'rgba(26, 82, 128, 0.28)' : 'rgba(72, 155, 198, 0.26)';
        ctx.lineWidth = 6.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        rf.riverPath.forEach((pt, idx) => {
          const p = toPx(pt.x, pt.z);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.restore();
      }
      if (typeof rf.railX === 'number') {
        const rlx = toPx(rf.railX, 0).x;
        ctx.strokeStyle = isBhot ? 'rgba(65, 55, 40, 0.35)' : 'rgba(200, 190, 150, 0.28)';
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(rlx, 4);
        ctx.lineTo(rlx, size - 4);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (rf.runway) {
        const rp = toPx(rf.runway.x, rf.runway.z);
        const rw = Math.max(4, (rf.runway.w / worldSpan) * (half - 8));
        const rl = Math.max(18, (rf.runway.len / worldSpan) * (half - 8));
        ctx.fillStyle = isBhot ? 'rgba(40, 50, 45, 0.32)' : 'rgba(200, 240, 220, 0.22)';
        ctx.fillRect(rp.x - rw / 2, rp.y - rl / 2, rw, rl);
      }
      if (Array.isArray(rf.roads)) {
        ctx.strokeStyle = isBhot ? 'rgba(30, 45, 38, 0.28)' : 'rgba(180, 235, 208, 0.22)';
        ctx.lineWidth = 2.2;
        for (const rd of rf.roads) {
          const p1 = toPx(rd.x1, rd.z1);
          const p2 = toPx(rd.x2, rd.z2);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }
      if (rf.basePos) {
        const bp = toPx(rf.basePos.x, rf.basePos.z);
        ctx.strokeStyle = isBhot ? 'rgba(11, 122, 70, 0.55)' : 'rgba(107, 255, 176, 0.45)';
        ctx.strokeRect(bp.x - 10, bp.y - 10, 20, 20);
      }
      if (rf.lzPos) {
        const lp = toPx(rf.lzPos.x, rf.lzPos.z);
        ctx.strokeStyle = isBhot ? 'rgba(11, 122, 70, 0.65)' : 'rgba(107, 255, 176, 0.55)';
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (Array.isArray(rf.labels) && rf.labels.length > 0) {
        ctx.save();
        ctx.font = '700 7.5px "Consolas", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isBhot ? 'rgba(18, 45, 35, 0.62)' : 'rgba(175, 245, 212, 0.58)';
        for (const lbl of rf.labels) {
          const p = toPx(lbl.x, lbl.z);
          if (p.x >= 14 && p.x <= size - 14 && p.y >= 10 && p.y <= size - 10) {
            ctx.fillText(lbl.text, p.x, p.y);
          }
        }
        ctx.restore();
      }
    }

    // Dépôts de carburant (carrés ambre)
    if (world && Array.isArray(world.fuelDepots)) {
      ctx.fillStyle = '#f8be4c';
      for (const f of world.fuelDepots) {
        if (f.destroyed) continue;
        const p = toPx(f.x, f.z);
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
    }

    // Alliés (losanges verts)
    ctx.fillStyle = isBhot ? '#0b7a46' : '#6bffb0';
    for (const a of entities.allies) {
      if (!a.alive) continue;
      const p = toPx(a.x, a.z);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x + 4, p.y);
      ctx.lineTo(p.x, p.y + 4);
      ctx.lineTo(p.x - 4, p.y);
      ctx.closePath();
      ctx.fill();
    }

    // Ennemis (points rouges ; gros points pour Chars / Boss T-90M / SAM / Grad / Bunkers)
    for (const e of entities.enemies) {
      if (!e.alive) continue;
      const p = toPx(e.x, e.z);
      const isBoss = e.type === 'boss_tank';
      const major = isBoss || e.type === 'tank' || e.type === 'sam' || e.type === 'artillery' || e.type === 'bunker';
      ctx.fillStyle = isBoss ? '#ff1744' : e.type === 'sam' ? '#ff2a55' : major ? '#ff5a49' : '#ff9885';
      ctx.beginPath();
      ctx.arc(p.x, p.y, isBoss ? 4.4 : major ? 3.2 : 1.8, 0, Math.PI * 2);
      ctx.fill();

      if (spottedTarget?.enemy && spottedTarget.enemy.id === e.id) {
        const ringR = 5.5 + ((this.clockBlink * 9) % 5);
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Position actuelle de l'AC-130 + ligne vers le point visé
    const ap = toPx(camera.aircraftPos.x * 0.92, camera.aircraftPos.z * 0.92);
    const gp = toPx(aimGroundPoint.x, aimGroundPoint.z);

    ctx.strokeStyle = isBhot ? 'rgba(15, 30, 24, 0.55)' : 'rgba(220, 255, 238, 0.5)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(ap.x, ap.y);
    ctx.lineTo(gp.x, gp.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Point de visée actuel sur le radar
    ctx.strokeStyle = isBhot ? '#0f1d18' : '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(gp.x - 5, gp.y - 5, 10, 10);

    // Point AC-130
    ctx.fillStyle = isBhot ? '#0f1d18' : '#ffffff';
    ctx.beginPath();
    ctx.arc(ap.x, ap.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
