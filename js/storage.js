// SPECTRE-130 — Persistance (API PHP/MySQL + repli hors-ligne localStorage + réglages locaux)

import { DEFAULT_UPGRADES, DEFAULT_SETTINGS } from './config.js';

const LS_PROFILE_KEY = 'spectre130_profile_v2';
const LS_SCORES_KEY = 'spectre130_scores_v1';
const LS_QUEUE_KEY = 'spectre130_sync_queue_v1';
const LS_SETTINGS_KEY = 'spectre130_settings_v1';
const LS_TOKEN_KEY = 'spectre130_token_v1';

const SEED_SCORES = [
  { callsign: 'SPECTRE-01', mode: 'survival', mission_id: 0, score: 28450, wave_reached: 9, kills: 142, accuracy: 74.5, duration_sec: 485 },
  { callsign: 'VALKYRIE', mode: 'survival', mission_id: 0, score: 21900, wave_reached: 7, kills: 113, accuracy: 69.2, duration_sec: 390 },
  { callsign: 'FAUCON-7', mode: 'survival', mission_id: 0, score: 16300, wave_reached: 5, kills: 84, accuracy: 65.0, duration_sec: 295 },
  { callsign: 'SPECTRE-01', mode: 'campaign', mission_id: 1, score: 12400, wave_reached: 4, kills: 52, accuracy: 78.4, duration_sec: 210 },
  { callsign: 'PHANTOM-FR', mode: 'campaign', mission_id: 2, score: 18750, wave_reached: 4, kills: 79, accuracy: 71.1, duration_sec: 280 },
];

export class StorageService {
  constructor() {
    this.isNativeApp = Boolean(
      typeof window !== 'undefined' &&
      (window.Capacitor?.isNativePlatform?.() || window.location?.protocol === 'capacitor:')
    );
    this.backendOnline = false;
    this.token = this.loadOrCreateToken();
    this.profile = this.loadLocalProfile();
    this.settings = this.loadSettings();
  }

  loadOrCreateToken() {
    try {
      const existing = localStorage.getItem(LS_TOKEN_KEY);
      if (existing && /^[a-f0-9-]{16,64}$/.test(existing)) return existing;
      const bytes = new Uint8Array(16);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(LS_TOKEN_KEY, hex);
      return hex;
    } catch {
      return 'local0000000000000000';
    }
  }

  authHeaders(extra = {}) {
    return {
      'X-Player-Token': this.token,
      ...extra,
    };
  }

  getDefaultProfile(callsign = 'OP-SPECTRE') {
    return {
      callsign,
      credits: 250,
      highest_mission: 1,
      total_kills: 0,
      total_sorties: 0,
      tanks_destroyed: 0,
      missiles_flared: 0,
      best_survival_wave: 0,
      medals: [],
      preferred_flir: 'WHOT',
      upgrades: { ...DEFAULT_UPGRADES },
    };
  }

  sanitizeCallsign(raw) {
    const clean = String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9\-_ ]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 24);
    return clean || 'OP-SPECTRE';
  }

  loadSettings() {
    const isMobile = Boolean(
      this.isNativeApp ||
      (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''))
    );
    const defaults = isMobile
      ? { ...DEFAULT_SETTINGS, quality: 'balanced' }
      : { ...DEFAULT_SETTINGS };
    try {
      const raw = localStorage.getItem(LS_SETTINGS_KEY);
      if (raw) {
        return { ...defaults, ...JSON.parse(raw) };
      }
    } catch {
      // Ignore
    }
    return defaults;
  }

  saveSettings(patch = {}) {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore
    }
    return this.settings;
  }

  loadLocalProfile() {
    try {
      const raw = localStorage.getItem(LS_PROFILE_KEY) || localStorage.getItem('spectre130_profile_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...this.getDefaultProfile(parsed.callsign),
          ...parsed,
          medals: Array.isArray(parsed.medals) ? parsed.medals : [],
          upgrades: { ...DEFAULT_UPGRADES, ...(parsed.upgrades || {}) },
        };
      }
    } catch {
      // Ignore
    }
    return this.getDefaultProfile();
  }

  saveLocalProfile(profile) {
    this.profile = {
      ...this.getDefaultProfile(profile.callsign),
      ...profile,
      medals: Array.isArray(profile.medals) ? Array.from(new Set(profile.medals)) : [],
      upgrades: { ...DEFAULT_UPGRADES, ...(profile.upgrades || {}) },
    };
    try {
      localStorage.setItem(LS_PROFILE_KEY, JSON.stringify(this.profile));
    } catch {
      // Ignore
    }
  }

  async syncProfile(callsign = this.profile.callsign) {
    const clean = this.sanitizeCallsign(callsign);
    this.profile.callsign = clean;
    this.saveLocalProfile(this.profile);
    if (this.isNativeApp) {
      this.backendOnline = false;
      return { profile: this.profile, online: false, nativeOffline: true };
    }

    try {
      const res = await fetch(`./api/profile.php?callsign=${encodeURIComponent(clean)}`, {
        method: 'GET',
        headers: this.authHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('API unavailable');
      const data = await res.json();
      if (data.ok && data.profile) {
        this.backendOnline = true;
        if (data.owned === false) {
          return { profile: this.profile, online: true, conflict: true };
        }
        const remote = data.profile;
        const merged = {
          callsign: clean,
          credits: Math.max(this.profile.credits, remote.credits),
          highest_mission: Math.max(this.profile.highest_mission, remote.highest_mission),
          total_kills: Math.max(this.profile.total_kills, remote.total_kills),
          total_sorties: Math.max(this.profile.total_sorties, remote.total_sorties),
          tanks_destroyed: Math.max(this.profile.tanks_destroyed || 0, remote.tanks_destroyed || 0),
          missiles_flared: Math.max(this.profile.missiles_flared || 0, remote.missiles_flared || 0),
          best_survival_wave: Math.max(this.profile.best_survival_wave || 0, remote.best_survival_wave || 0),
          medals: Array.from(new Set([...(this.profile.medals || []), ...(remote.medals || [])])),
          preferred_flir: this.profile.preferred_flir || remote.preferred_flir || 'WHOT',
          upgrades: { ...DEFAULT_UPGRADES },
        };
        for (const k of Object.keys(DEFAULT_UPGRADES)) {
          merged.upgrades[k] = Math.max(
            Number(this.profile.upgrades[k] || 0),
            Number((remote.upgrades && remote.upgrades[k]) || 0)
          );
        }
        this.saveLocalProfile(merged);
        await this.flushOfflineQueue();
        return { profile: this.profile, online: true };
      }
    } catch {
      this.backendOnline = false;
    }
    return { profile: this.profile, online: false };
  }

  async saveProfile(patch = {}) {
    const next = {
      ...this.profile,
      ...patch,
      medals: Array.from(new Set([...(this.profile.medals || []), ...(patch.medals || [])])),
      upgrades: {
        ...this.profile.upgrades,
        ...(patch.upgrades || {}),
      },
    };
    next.callsign = this.sanitizeCallsign(next.callsign);
    this.saveLocalProfile(next);
    if (this.isNativeApp) {
      return { ok: true, source: 'local', profile: this.profile };
    }

    try {
      const res = await fetch('./api/profile.php', {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(next),
      });
      if (res.status === 403) {
        return { ok: false, conflict: true, source: 'mysql', profile: this.profile };
      }
      if (!res.ok) throw new Error('Offline');
      const data = await res.json();
      if (data.ok && data.profile) {
        this.backendOnline = true;
        this.saveLocalProfile(data.profile);
        return { ok: true, source: 'mysql', profile: this.profile };
      }
    } catch {
      this.backendOnline = false;
    }
    return { ok: true, source: 'local', profile: this.profile };
  }

  loadLocalScores() {
    try {
      const raw = localStorage.getItem(LS_SCORES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore
    }
    return [...SEED_SCORES];
  }

  saveLocalScore(entry) {
    const list = this.loadLocalScores();
    list.push({ ...entry, created_at: new Date().toISOString() });
    list.sort((a, b) => b.score - a.score);
    const trimmed = list.slice(0, 60);
    try {
      localStorage.setItem(LS_SCORES_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore
    }
    return trimmed;
  }

  queueScoreForSync(entry) {
    try {
      const q = JSON.parse(localStorage.getItem(LS_QUEUE_KEY) || '[]');
      q.push(entry);
      localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(q.slice(-20)));
    } catch {
      // Ignore
    }
  }

  async flushOfflineQueue() {
    let queue = [];
    try {
      queue = JSON.parse(localStorage.getItem(LS_QUEUE_KEY) || '[]');
    } catch {
      return;
    }
    if (!Array.isArray(queue) || queue.length === 0) return;

    const remaining = [];
    for (const item of queue) {
      try {
        const res = await fetch('./api/leaderboard.php', {
          method: 'POST',
          headers: this.authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(item),
        });
        if (!res.ok) remaining.push(item);
      } catch {
        remaining.push(item);
      }
    }
    try {
      localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(remaining));
    } catch {
      // Ignore
    }
  }

  async submitScore(entry) {
    const payload = {
      callsign: this.sanitizeCallsign(entry.callsign || this.profile.callsign),
      mode: entry.mode === 'campaign' ? 'campaign' : 'survival',
      mission_id: Number(entry.mission_id || 0),
      score: Math.max(0, Math.round(Number(entry.score || 0))),
      wave_reached: Math.max(1, Math.round(Number(entry.wave_reached || 1))),
      kills: Math.max(0, Math.round(Number(entry.kills || 0))),
      accuracy: Number(Number(entry.accuracy || 0).toFixed(2)),
      duration_sec: Math.max(0, Math.round(Number(entry.duration_sec || 0))),
    };

    this.saveLocalScore(payload);
    if (this.isNativeApp) {
      const localList = this.loadLocalScores().filter((r) => r.mode === payload.mode);
      const rank = localList.filter((r) => r.score > payload.score).length + 1;
      return { ok: true, source: 'local', rank };
    }

    try {
      const res = await fetch('./api/leaderboard.php', {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Offline');
      const data = await res.json();
      if (data.ok) {
        this.backendOnline = true;
        return { ok: true, source: 'mysql', rank: data.rank };
      }
    } catch {
      this.backendOnline = false;
      this.queueScoreForSync(payload);
    }

    const localList = this.loadLocalScores().filter((r) => r.mode === payload.mode);
    const rank = localList.filter((r) => r.score > payload.score).length + 1;
    return { ok: true, source: 'local', rank };
  }

  async fetchLeaderboard(mode = 'survival', missionId = 0) {
    if (!this.isNativeApp) {
      try {
        const params = new URLSearchParams({ mode, limit: '20' });
        if (mode === 'campaign' && missionId > 0) params.set('mission_id', String(missionId));
        const res = await fetch(`./api/leaderboard.php?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Offline');
        const data = await res.json();
        if (data.ok && Array.isArray(data.entries)) {
          this.backendOnline = true;
          return { source: 'mysql', entries: data.entries };
        }
      } catch {
        this.backendOnline = false;
      }
    }

    const local = this.loadLocalScores()
      .filter((r) => r.mode === mode && (mode !== 'campaign' || missionId === 0 || Number(r.mission_id) === missionId))
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
    return { source: 'local', entries: local };
  }
}
