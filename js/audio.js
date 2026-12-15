// SPECTRE-130 — Moteur Audio Militaire Ultra-Réaliste (Web Audio API)
// Chaque arme est construite autour d'un VRAI enregistrement du type d'arme correspondant
// (Gatling, canon automatique, obusier de campagne — tous CC0), découpé coup par coup avec
// variantes aléatoires, complété par la pression de culasse, les échos de vallée, la mécanique
// (culasse, douilles) et l'absorption atmosphérique liée au zoom.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.weaponsGain = null;
    this.compressor = null;
    this.cabinReverb = null;
    this.reverbSend = null;
    this.exteriorReverb = null;
    this.exteriorSend = null;
    this.saturator = null;

    this.engineGain = null;
    this.noiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.brownNoiseBuffer = null;

    this.muted = false;
    this.voiceEnabled = true;
    this.masterVolume = 0.9;
    this.weaponsVolume = 1.0;
    this.engineVolume = 0.85;
    this.engineSilent = true;
    this.engineRunning = false;

    // Détection mobile / APK natif Capacitor (Android WebView) pour adapter
    // la latence matérielle, le budget CPU audio et éviter toute saturation/grésillement
    this.isNativeApp = Boolean(
      typeof window !== 'undefined' &&
      (window.Capacitor?.isNativePlatform?.() || window.location?.protocol === 'capacitor:')
    );
    this.isMobileAudio = Boolean(
      this.isNativeApp ||
      (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''))
    );
    this._mobileLeadSec = this.isMobileAudio ? 0.012 : 0.002;
    this._activeVoices = 0;
    this._maxVoices = this.isMobileAudio ? 18 : 64;
    this._lastMobile25Fire = 0;
    this._lastMobile25Impact = 0;
    this._visibilityBound = false;

    // Moteur vocal FCO (Officier de Contrôle de Tir) en français
    this._frVoice = null;
    this._lastVoiceAt = 0;
    this._voicesBound = false;
    this._initVoicePicker();

    // État du rotor hydraulique Gatling GAU-12 25 mm
    this._last25Time = 0;
    this._burst25Count = 0;
    this._spinDownTimer = null;
    this._gatlingNodes = null;

    // Échantillons audio réels préchargés (tous CC0 — voir assets/audio/CREDITS.md)
    this.sampleUrls = {
      gatling: './assets/audio/25mm_gatling.mp3',       // « Gatling Gun Close » (mikewest)
      autocannon: './assets/audio/40mm_autocannon.mp3', // « Autocannon Three Shot Burst » (qubodup) — 25 mm Bushmaster réel
      howitzer: './assets/audio/105mm_howitzer.mp3',    // « 69th Field Artillery Gun » (InMotionAudio) — obusier 105 mm réel
      impact_40mm: './assets/audio/impact_40mm.mp3',
      impact_105mm: './assets/audio/impact_105mm.mp3',
    };
    this.sampleMaxDurations = {
      gatling: 7.66,
      autocannon: 1.94,
      howitzer: 2.13,
      impact_40mm: 3.3,
      impact_105mm: 6.4,
    };
    // Départs de coups isolés (secondes dans le fichier) pour varier chaque tir.
    // Gatling : 12 coups espacés d'au moins 140 ms (tranche de 135 ms sans empiéter sur le suivant).
    // Autocannon : les 3 coups du burst (0 / 0,28 / 0,56 s).
    this.sampleVariants = {
      gatling: [0.044, 0.228, 0.448, 0.732, 0.872, 1.128, 1.272, 1.552, 1.836, 2.12, 2.272, 2.444],
      autocannon: [0.0, 0.28, 0.56],
    };
    this._lastVariant = {};
    this._rawSampleData = {};
    this.samples = {};
    this._decoding = new Set();
    this.prefetchRawSamples();
  }

  prefetchRawSamples() {
    if (typeof fetch !== 'function' || typeof window === 'undefined') return;
    for (const [key, url] of Object.entries(this.sampleUrls)) {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => {
          if (!buf) return;
          this._rawSampleData[key] = buf;
          if (this.ctx) this.decodeSample(key);
        })
        .catch(() => {});
    }
  }

  decodeSample(key) {
    if (!this.ctx || this.samples[key] || this._decoding.has(key)) return;
    const raw = this._rawSampleData[key];
    if (!raw) return;
    this._decoding.add(key);

    this.ctx
      .decodeAudioData(raw.slice(0))
      .then((audioBuf) => {
        const ch = audioBuf.getChannelData(0);
        const sr = audioBuf.sampleRate;
        let onsetIdx = 0;
        for (let i = 0; i < ch.length; i++) {
          if (Math.abs(ch[i]) > 0.045) {
            onsetIdx = Math.max(0, i - Math.floor(sr * 0.012));
            break;
          }
        }
        const trimStart = onsetIdx / sr;
        const maxDur = this.sampleMaxDurations[key] || 5.4;
        const maxUsefulDur = Math.min(maxDur, Math.max(0.5, audioBuf.duration - trimStart));
        this.samples[key] = { buffer: audioBuf, trimStart, duration: maxUsefulDur };
      })
      .catch(() => {})
      .finally(() => {
        this._decoding.delete(key);
      });
  }

  _initVoicePicker() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pick = () => {
      try {
        const voices = window.speechSynthesis.getVoices?.() || [];
        if (!voices.length) return;
        const frVoices = voices.filter((v) => /^fr\b/i.test(v.lang || ''));
        if (!frVoices.length) return;
        // Préfère une voix française masculine/tactique claire (Google/Microsoft/Android fr-FR)
        const preferred =
          frVoices.find((v) => /fr[-_]FR/i.test(v.lang) && /(paul|henri|thomas|nicolas|remy|male|homme|google)/i.test(v.name || '')) ||
          frVoices.find((v) => /fr[-_]FR/i.test(v.lang)) ||
          frVoices[0];
        this._frVoice = preferred || null;
      } catch {
        // Ignorer si l'API voices est restreinte
      }
    };
    pick();
    if (!this._voicesBound && window.speechSynthesis.addEventListener) {
      this._voicesBound = true;
      window.speechSynthesis.addEventListener('voiceschanged', pick);
    }
  }

  _effectiveMasterVolume() {
    if (this.muted) return 0;
    // Marge anti-écrêtage sur haut-parleurs mobiles (évite toute distorsion DAC)
    const headroom = this.isMobileAudio ? 0.78 : 0.92;
    return this.masterVolume * headroom;
  }

  _safeTime(requested = null) {
    if (!this.ctx) return 0;
    const minStart = this.ctx.currentTime + this._mobileLeadSec;
    return requested != null ? Math.max(minStart, requested) : minStart;
  }

  _canSpawnVoice(priority = false) {
    const limit = priority ? this._maxVoices + 6 : this._maxVoices;
    return this._activeVoices < limit;
  }

  _bindAutoCleanup(source, nodes = []) {
    this._activeVoices++;
    let cleaned = false;
    source.onended = () => {
      if (cleaned) return;
      cleaned = true;
      this._activeVoices = Math.max(0, this._activeVoices - 1);
      try { source.disconnect(); } catch {}
      for (let i = 0; i < nodes.length; i++) {
        try { nodes[i].disconnect(); } catch {}
      }
    };
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        // Sur Android APK, 'playback' alloue un buffer matériel stable (zéro coupure/déformation)
        this.ctx = new AudioCtx({
          latencyHint: this.isMobileAudio ? 'playback' : 'interactive',
        });
      } catch {
        this.ctx = new AudioCtx();
      }

      // Compresseur/limiteur master propre (empêche tout écrêtage en salve simultanée)
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = this.isMobileAudio ? -8 : -11;
      this.compressor.knee.value = this.isMobileAudio ? 14 : 16;
      this.compressor.ratio.value = this.isMobileAudio ? 4.5 : 5.5;
      this.compressor.attack.value = this.isMobileAudio ? 0.004 : 0.002;
      this.compressor.release.value = this.isMobileAudio ? 0.18 : 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._effectiveMasterVolume();

      this.weaponsGain = this.ctx.createGain();
      this.weaponsGain.gain.value = this.weaponsVolume;
      this.weaponsGain.connect(this.masterGain);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      if (this.isMobileAudio) {
        // Mobile / Android APK : pas de WaveShaper 2x oversample (évite surcharge CPU et saturation sèche)
        this.saturator = this.weaponsGain;
      } else {
        // Desktop : saturation analogique douce (tanh normalisée)
        this.saturator = this.ctx.createWaveShaper();
        this.saturator.curve = this.makeDistortionCurve(2.0);
        this.saturator.oversample = '2x';
        this.saturator.connect(this.weaponsGain);
      }

      // Buffers de bruit blanc, rose et brun (plus compacts sur mobile pour un démarrage instantané)
      const noiseDur = this.isMobileAudio ? 1.5 : 3.0;
      this.noiseBuffer = this.createWhiteNoiseBuffer(noiseDur);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(noiseDur);
      this.brownNoiseBuffer = this.createBrownNoiseBuffer(noiseDur);

      if (this.isMobileAudio) {
        // Mobile / Android APK : pas de double ConvolverNode FFT temps réel (principale cause
        // des lags & déformations sonores sous Android WebView + WebGL).
        // Remplacé par un écho de vallée ultra-léger (DelayNode + filtre passe-bas, < 0.5 % CPU).
        this.cabinReverb = null;
        this.reverbSend = null;

        this.exteriorSend = this.ctx.createGain();
        this.exteriorSend.gain.value = 0.20;
        const valleyDelay = this.ctx.createDelay(0.6);
        valleyDelay.delayTime.value = 0.24;
        const valleyLp = this.ctx.createBiquadFilter();
        valleyLp.type = 'lowpass';
        valleyLp.frequency.value = 1350;
        valleyLp.Q.value = 0.7;
        this.exteriorSend.connect(valleyDelay);
        valleyDelay.connect(valleyLp);
        valleyLp.connect(this.masterGain);
        this.exteriorReverb = valleyDelay;
      } else {
        // Desktop : réverbération courte métallique (soute pressurisée de l'AC-130)
        this.cabinReverb = this.ctx.createConvolver();
        this.cabinReverb.buffer = this.createImpulseResponse(0.38, 4.5, true);
        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 0.25;
        this.reverbSend.connect(this.cabinReverb);
        this.cabinReverb.connect(this.masterGain);

        // Desktop : réverbération extérieure longue (écho de vallée nocturne)
        this.exteriorReverb = this.ctx.createConvolver();
        this.exteriorReverb.buffer = this.createImpulseResponse(1.75, 2.2, false);
        this.exteriorSend = this.ctx.createGain();
        this.exteriorSend.gain.value = 0.30;
        this.exteriorSend.connect(this.exteriorReverb);
        this.exteriorReverb.connect(this.masterGain);
      }

      // Gestion propre veille / reprise Android WebView (évite la corruption du flux audio au retour)
      if (!this._visibilityBound && typeof document !== 'undefined') {
        this._visibilityBound = true;
        document.addEventListener('visibilitychange', () => {
          if (!this.ctx) return;
          if (document.hidden) {
            if (this.ctx.state === 'running') {
              this.ctx.suspend().catch(() => {});
            }
          } else if (!this.muted && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
        });
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (this.ctx) {
      for (const key of Object.keys(this.sampleUrls)) {
        this.decodeSample(key);
      }
    }
  }

  makeDistortionCurve(drive = 2.6) {
    const n = 2048;
    const curve = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  createWhiteNoiseBuffer(durationSec = 3.0) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  createPinkNoiseBuffer(durationSec = 3.0) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return buf;
  }

  createBrownNoiseBuffer(durationSec = 3.0) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      d[i] = last * 3.2;
    }
    return buf;
  }

  createImpulseResponse(durationSec, decay, metallicCabin = false) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        let sample = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
        if (metallicCabin) {
          sample *= 0.72 + 0.28 * Math.sin(i * 0.11 + ch * 1.6);
        }
        data[i] = sample;
      }
    }
    return buf;
  }

  /**
   * Crée un nœud de destination avec panoramique stéréo 3D (pan -1..+1) et filtrage atmosphérique lié au zoom
   */
  createSpatialTarget(dest, pan = 0, lowpassHz = null, cleanupList = null) {
    let head = dest;
    if (!this.isMobileAudio && this.ctx.createStereoPanner && Math.abs(pan) > 0.02) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(head);
      if (cleanupList) cleanupList.push(panner);
      head = panner;
    }
    if (lowpassHz && lowpassHz < 18000) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      lp.Q.value = 0.65;
      lp.connect(head);
      if (cleanupList) cleanupList.push(lp);
      head = lp;
    }
    return head;
  }

  /**
   * Tire au hasard un départ de coup dans la liste de variantes d'un échantillon,
   * sans jamais rejouer deux fois de suite exactement la même tranche.
   */
  pickVariant(key) {
    const list = this.sampleVariants[key];
    if (!list || list.length === 0) return null;
    if (list.length === 1) return list[0];
    let idx = Math.floor(Math.random() * list.length);
    if (this._lastVariant[key] === idx) {
      idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    }
    this._lastVariant[key] = idx;
    return list[idx];
  }

  /**
   * Réflexion d'un tir sur les reliefs de la vallée : rejoue la même tranche d'échantillon
   * plus tard, plus faible et filtrée (absorption de l'air), avec un panoramique opposé.
   * Le convolver extérieur ne donne qu'une queue diffuse ; ceci ajoute la vraie « réponse » du relief.
   */
  playValleyEcho(when, key, startAt, { rate = 1.0, volume = 0.2, lowpassHz = 1500, pan = 0, maxDuration = 0.3, fadeOut = 0.15 } = {}) {
    this.playSample(key, {
      now: when,
      startAt,
      volume,
      rate,
      maxDuration,
      fadeOut,
      highpassHz: 55,
      lowpassHz,
      pan,
      reverb: this.exteriorSend,
    });
  }

  /**
   * Joue un échantillon réel complet ou une tranche transitoire sculptée (EQ + enveloppe + stéréo)
   */
  playSample(
    key,
    {
      now = null,
      volume = 1.1,
      rate = 1.0,
      fadeOut = 0.45,
      maxDuration = null,
      offsetExtra = 0,
      startAt = null,
      highpassHz = 0,
      lowpassHz = 0,
      pan = 0,
      reverb = null,
      dest = null,
    } = {}
  ) {
    const sample = this.samples[key];
    if (!sample || !sample.buffer || !this.ctx) {
      this.decodeSample(key);
      return false;
    }
    if (!this._canSpawnVoice(true)) return true;

    const t0 = this._safeTime(now);
    const src = this.ctx.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.value = rate;

    // startAt : position absolue dans le fichier (variantes de coups) ; sinon départ au premier front
    const startOff = startAt != null
      ? Math.max(0, Math.min(sample.buffer.duration - 0.05, startAt))
      : Math.min(sample.buffer.duration - 0.05, sample.trimStart + offsetExtra);
    const availableRealDur = Math.max(0.04, (sample.buffer.duration - startOff) / rate);
    const dur = maxDuration ? Math.min(maxDuration, availableRealDur) : Math.min(sample.duration / rate, availableRealDur);

    const nodes = [];
    const gain = this.ctx.createGain();
    const safeVol = Math.max(0.001, volume);
    gain.gain.setValueAtTime(safeVol, t0);
    const fo = Math.min(fadeOut, dur * 0.65);
    if (dur > fo + 0.015) {
      gain.gain.setValueAtTime(safeVol, t0 + dur - fo);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    } else {
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    }
    nodes.push(gain);

    let node = src;
    if (highpassHz > 20) {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = highpassHz;
      node.connect(hp);
      nodes.push(hp);
      node = hp;
    }
    if (lowpassHz > 100) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      node.connect(lp);
      nodes.push(lp);
      node = lp;
    }

    const target = this.createSpatialTarget(dest || this.weaponsGain, pan, null, nodes);
    node.connect(gain);
    gain.connect(target);
    if (reverb) gain.connect(reverb);

    this._bindAutoCleanup(src, nodes);
    src.start(t0, startOff, dur * rate + 0.02);
    return true;
  }

  /**
   * Compression acoustique naturelle du micro cabine : un tir lourd écrase brièvement le bruit moteurs
   */
  duckEngine(depth = 0.5, recoverSec = 0.55) {
    if (!this.engineGain || !this.ctx || this.engineSilent) return;
    const now = this.ctx.currentTime;
    const base = Math.max(0.001, 0.16 * this.engineVolume);
    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setValueAtTime(base * Math.max(0.18, 1 - depth), now);
    this.engineGain.gain.exponentialRampToValueAtTime(base, now + recoverSec);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this._effectiveMasterVolume(), this.ctx.currentTime, 0.04);
    }
    if (this.muted) {
      const capTts = window.Capacitor?.Plugins?.DiambarTTS;
      if (capTts?.stop) {
        try { capTts.stop(); } catch {}
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    }
    return this.muted;
  }

  applySettings(settings = {}) {
    if (typeof settings.masterVolume === 'number') {
      this.masterVolume = Math.max(0, Math.min(1, settings.masterVolume));
    }
    if (typeof settings.weaponsVolume === 'number') {
      this.weaponsVolume = Math.max(0, Math.min(1.2, settings.weaponsVolume));
    }
    if (typeof settings.engineVolume === 'number') {
      this.engineVolume = Math.max(0, Math.min(1, settings.engineVolume));
    }
    if (typeof settings.voiceEnabled === 'boolean') {
      this.voiceEnabled = settings.voiceEnabled;
    }

    if (this.ctx) {
      const t = this.ctx.currentTime;
      if (this.masterGain && !this.muted) {
        this.masterGain.gain.setTargetAtTime(this._effectiveMasterVolume(), t, 0.05);
      }
      if (this.weaponsGain) {
        this.weaponsGain.gain.setTargetAtTime(this.weaponsVolume, t, 0.05);
      }
      if (this.engineGain && !this.engineSilent) {
        this.engineGain.gain.setTargetAtTime(0.16 * this.engineVolume, t, 0.08);
      }
    }
  }

  // ==================== AMBIANCE CABINE AC-130 (4 TURBOPROPULSEURS) ====================

  startEngine() {
    this.unlock();
    if (!this.ctx) return;

    if (this.engineRunning) {
      this.setEngineMuted(false);
      return;
    }
    this.engineRunning = true;
    this.engineSilent = false;

    const now = this.ctx.currentTime;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.setValueAtTime(0.0005, now);
    this.engineGain.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.16 * this.engineVolume), now + 1.1);
    this.engineGain.connect(this.masterGain);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 215;
    lp.Q.value = 1.5;
    lp.connect(this.engineGain);

    // 4 turbopropulseurs Allison T56 (profil allégé 2 oscillateurs sur mobile)
    const freqs = this.isMobileAudio ? [57.8, 115.6] : [57.4, 58.2, 115.2, 172.8];
    const types = this.isMobileAudio ? ['sawtooth', 'triangle'] : ['sawtooth', 'sawtooth', 'triangle', 'sine'];
    const vols = this.isMobileAudio ? [0.36, 0.24] : [0.30, 0.27, 0.22, 0.09];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = types[idx];
      osc.frequency.value = f;
      g.gain.value = vols[idx];
      osc.connect(g);
      g.connect(lp);
      osc.start(now);
    });

    if (!this.isMobileAudio) {
      const propBeat = this.ctx.createOscillator();
      propBeat.frequency.value = 0.42;
      const beatGain = this.ctx.createGain();
      beatGain.gain.value = 0.024;
      propBeat.connect(beatGain);
      beatGain.connect(this.engineGain.gain);
      propBeat.start(now);
    }

    const cabinAir = this.ctx.createBufferSource();
    cabinAir.buffer = this.pinkNoiseBuffer;
    cabinAir.loop = true;
    const airBp = this.ctx.createBiquadFilter();
    airBp.type = 'bandpass';
    airBp.frequency.value = 290;
    airBp.Q.value = 0.55;
    const airG = this.ctx.createGain();
    airG.gain.value = 0.40;
    cabinAir.connect(airBp);
    airBp.connect(airG);
    airG.connect(this.engineGain);
    cabinAir.start(now);
  }

  setEngineMuted(silent) {
    this.engineSilent = silent;
    if (!this.engineGain || !this.ctx) return;
    const target = silent ? 0.0001 : Math.max(0.0001, 0.16 * this.engineVolume);
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
  }

  // ==================== TIRS D'ARMEMENT ULTRA-RÉALISTES ====================

  playWeaponFire(weaponId, flightTime = 0.7) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    if (weaponId === '25mm') {
      this.play25mmGatlingShot(now);
    } else if (weaponId === '30mm') {
      this.play30mmBushmasterShot(now);
    } else if (weaponId === '40mm') {
      this.play40mmBoforsShot(now);
    } else if (weaponId === '105mm') {
      this.play105mmHowitzerShot(now, flightTime);
    } else if (weaponId === 'gbu39') {
      this.playGbu39Drop(now, flightTime);
    }
  }

  /**
   * GAU-23/A Bushmaster II 30 mm (AC-130J Ghostrider) :
   * Martèlement mécanique lourd et sec (« THUNK-THUNK-THUNK ») intermédiaire entre le 25 mm et le 40 mm
   */
  play30mmBushmasterShot(now) {
    const jitter = 0.95 + Math.random() * 0.1;
    const usedSample = this.playSample('impact_40mm', {
      now,
      volume: this.isMobileAudio ? 0.62 : 0.56,
      rate: 1.55 + Math.random() * 0.18,
      maxDuration: 0.22,
      fadeOut: 0.095,
      highpassHz: 95,
      lowpassHz: 6200,
      pan: -0.22,
      reverb: this.isMobileAudio ? null : this.exteriorSend,
    });

    if (this._canSpawnVoice(true)) {
      const t0 = this._safeTime(now);
      const punch = this.ctx.createOscillator();
      const punchG = this.ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(142 * jitter, t0);
      punch.frequency.exponentialRampToValueAtTime(44, t0 + 0.085);
      punchG.gain.setValueAtTime(usedSample ? 0.24 : 0.38, t0);
      punchG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.105);
      punch.connect(punchG);
      punchG.connect(this.saturator);
      this._bindAutoCleanup(punch, [punchG]);
      punch.start(t0);
      punch.stop(t0 + 0.115);
    }

    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now + 0.004,
      duration: 0.048,
      filterType: 'bandpass',
      freqStart: 2200 * jitter,
      freqEnd: 780,
      q: 1.6,
      volume: 0.22,
      dest: this.weaponsGain,
    });

    this.playSteelClank(now + 0.035, 980 * jitter, 0.042, 0.14);
  }

  /**
   * Bombe planante GBU-39 SDB :
   * Largage pneumatique de pylône BRU-61 + sifflement aérodynamique descendant jusqu'à l'impact
   */
  playGbu39Drop(now, flightTime = 2.0) {
    // 1. Claquement pneumatique de verrou de pylône sous l'aile
    this.playSteelClank(now, 420, 0.11, 0.28);
    this.playFilteredNoise({
      buffer: this.pinkNoiseBuffer,
      start: now + 0.03,
      duration: 0.28,
      filterType: 'bandpass',
      freqStart: 950,
      freqEnd: 340,
      q: 1.8,
      volume: 0.24,
      dest: this.weaponsGain,
    });

    // 2. Sifflement aérodynamique progressif des ailettes déployées (très cinématographique)
    if (this._canSpawnVoice(true)) {
      const dur = Math.max(0.7, Math.min(2.6, flightTime * 0.92));
      const t0 = this._safeTime(now + 0.12);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, t0);
      osc.frequency.exponentialRampToValueAtTime(260, t0 + dur);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.095, t0 + dur * 0.45);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(g);
      g.connect(this.weaponsGain);
      this._bindAutoCleanup(osc, [g]);
      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }
  }

  /**
   * GAU-12/U 25 mm (Gatling 5 tubes) :
   * Transitoire de poudre réel découpé + martèlement mécanique rotatif + moteur d'entraînement + pluie de douilles
   */
  play25mmGatlingShot(now) {
    if (this.isMobileAudio) {
      if (now - this._lastMobile25Fire < 0.068) return;
      this._lastMobile25Fire = now;
    }

    const jitter = 0.94 + Math.random() * 0.12;
    this._burst25Count = (now - this._last25Time < 0.19) ? this._burst25Count + 1 : 1;
    this._last25Time = now;

    // 1. Coup RÉEL de mitrailleuse Gatling (field recording CC0 « Gatling Gun Close »)
    //    Niveau renforcé + attaque franche pour un « BRRRRT » net et percutant PC & Mobile
    const variant = this.pickVariant('gatling');
    const usedReal = this.playSample('gatling', {
      now,
      startAt: variant,
      volume: this.isMobileAudio ? 0.64 : 0.56,
      rate: 0.86 + Math.random() * 0.09,
      maxDuration: 0.14,
      fadeOut: 0.058,
      highpassHz: 78,
      lowpassHz: 7600,
      pan: -0.18, // canon bâbord gauche
      reverb: this.isMobileAudio ? null : this.exteriorSend,
    });

    // Repli si l'échantillon n'est pas encore décodé
    if (!usedReal) {
      this.playSample('impact_40mm', {
        now,
        volume: 0.58,
        rate: 2.55 + Math.random() * 0.42,
        maxDuration: 0.095,
        fadeOut: 0.045,
        highpassHz: 140,
        lowpassHz: 5600,
        pan: -0.18,
        reverb: this.reverbSend,
      });
    }

    // 2. Coup de poitrine pneumatique (185->68 Hz) : donne du coffre au 25 mm même sur haut-parleur mobile
    if (this._canSpawnVoice(true)) {
      const t0 = this._safeTime(now);
      const hull = this.ctx.createOscillator();
      const hullG = this.ctx.createGain();
      hull.type = 'triangle';
      hull.frequency.setValueAtTime(185 * jitter, t0);
      hull.frequency.exponentialRampToValueAtTime(64, t0 + 0.036);
      hullG.gain.setValueAtTime(usedReal ? (this.isMobileAudio ? 0.16 : 0.14) : 0.28, t0);
      hullG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.046);
      hull.connect(hullG);
      hullG.connect(this.saturator);
      this._bindAutoCleanup(hull, [hullG]);
      hull.start(t0);
      hull.stop(t0 + 0.052);
    }

    // 3. Cliquetis mécanique de culasse rotative (Desktop + 1 tir sur 2 sur mobile)
    if (!this.isMobileAudio || this._burst25Count % 2 === 1) {
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now + 0.005,
        duration: 0.019,
        filterType: 'bandpass',
        freqStart: 3600 * jitter,
        freqEnd: 2100,
        q: 3.2,
        volume: usedReal ? 0.12 : 0.20,
        dest: this.weaponsGain,
      });
    }

    // 4. Vrombissement mécanique continu du bloc rotatif pendant une rafale (« BRRRRRT »)
    this.pulseGatlingDrive(now);

    // 5. Cascade de douilles en laiton (Desktop)
    if (!this.isMobileAudio && this._burst25Count % 2 === 0) {
      const tDrop = now + 0.16 + Math.random() * 0.14;
      this.playBrassCasingDrop(tDrop, 4600 + Math.random() * 1400, 0.032, 0.026);
      this.playBrassCasingDrop(tDrop + 0.07 + Math.random() * 0.04, 5100 + Math.random() * 1200, 0.025, 0.015);
    }

    // 6. Inertie & décélération caractéristique du barillet 5 tubes à l'arrêt de la rafale
    if (this._spinDownTimer) clearTimeout(this._spinDownTimer);
    if (this._burst25Count >= 3) {
      this._spinDownTimer = setTimeout(() => {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this.playFilteredNoise({
          buffer: this.pinkNoiseBuffer,
          start: t,
          duration: 0.36,
          filterType: 'bandpass',
          freqStart: 960,
          freqEnd: 195,
          q: 3.6,
          volume: 0.14,
          dest: this.weaponsGain,
          reverb: this.reverbSend,
        });
        if (!this.isMobileAudio) {
          this.playBrassCasingDrop(t + 0.06, 4800, 0.04, 0.024);
          this.playBrassCasingDrop(t + 0.15, 5300, 0.03, 0.014);
        }
      }, 135);
    }
  }

  pulseGatlingDrive(now) {
    if (!this.ctx) return;
    if (!this._gatlingNodes) {
      const makeChain = (buffer, freq, q) => {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        bp.Q.value = q;
        const g = this.ctx.createGain();
        g.gain.value = 0.0001;
        src.connect(bp);
        bp.connect(g);
        g.connect(this.weaponsGain);
        src.start(now);
        return { bp, g };
      };
      this._gatlingNodes = this.isMobileAudio
        ? { low: makeChain(this.pinkNoiseBuffer, 265, 2.2), mid: null }
        : {
            low: makeChain(this.pinkNoiseBuffer, 270, 2.3),
            mid: makeChain(this.noiseBuffer, 1480, 1.3),
          };
    }
    const { low, mid } = this._gatlingNodes;
    const chains = mid ? [[low, 0.10], [mid, 0.055]] : [[low, 0.095]];
    for (const [chain, level] of chains) {
      const { g } = chain;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(level, now, 0.02);
      g.gain.setTargetAtTime(0.0001, now + 0.11, 0.05);
    }
  }

  /**
   * L/60 Bofors 40 mm :
   * Le véritable « KA-THOOM... CLACK-CHUNK ! » — transitoire réel de canon + poitrine grave + culasse acier
   */
  play40mmBoforsShot(now) {
    const jitter = 0.96 + Math.random() * 0.08;
    this.duckEngine(0.32, 0.30);

    // 1. Coup RÉEL de canon automatique (poids lourd Bofors 40 mm, zéro saturation)
    const variant = this.pickVariant('autocannon');
    const rate = 0.75 + Math.random() * 0.06;
    const usedReal = this.playSample('autocannon', {
      now,
      startAt: variant,
      volume: this.isMobileAudio ? 1.02 : 1.12,
      rate,
      maxDuration: 0.28,
      fadeOut: 0.12,
      highpassHz: 46,
      lowpassHz: 7400,
      pan: -0.22,
      reverb: this.exteriorSend,
    });

    // 2. Échos de vallée (1 sur mobile, 2 sur desktop)
    if (usedReal) {
      this.playValleyEcho(now + 0.31, 'autocannon', variant, { rate, volume: 0.21, lowpassHz: 1650, pan: 0.38, maxDuration: 0.24, fadeOut: 0.12 });
      if (!this.isMobileAudio) {
        this.playValleyEcho(now + 0.64, 'autocannon', variant, { rate: rate * 0.97, volume: 0.12, lowpassHz: 950, pan: -0.5, maxDuration: 0.24, fadeOut: 0.12 });
      }
    }

    // 3. Coup de pression grave de culasse (152->48 Hz, percutant même sur smartphone)
    const t0 = this._safeTime(now);
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(152 * jitter, t0);
    sub.frequency.exponentialRampToValueAtTime(48, t0 + 0.16);
    subG.gain.setValueAtTime(usedReal ? (this.isMobileAudio ? 0.30 : 0.34) : 0.62, t0);
    subG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.21);
    sub.connect(subG);
    subG.connect(this.saturator);
    if (this.reverbSend) subG.connect(this.reverbSend);
    this._bindAutoCleanup(sub, [subG]);
    sub.start(t0);
    sub.stop(t0 + 0.23);

    // 3 bis. « THOOM » de poitrine (160-580 Hz) : la signature physique du canon Bofors
    this.playFilteredNoise({
      buffer: this.brownNoiseBuffer,
      start: now,
      duration: 0.18,
      filterType: 'lowpass',
      freqStart: 580,
      freqEnd: 155,
      q: 0.9,
      volume: usedReal ? (this.isMobileAudio ? 0.36 : 0.42) : 0.60,
      dest: this.saturator,
      reverb: this.reverbSend,
    });

    // Repli si l'échantillon n'est pas encore décodé
    if (!usedReal) {
      this.playSample('impact_40mm', {
        now,
        volume: 0.72,
        rate: 0.92 + Math.random() * 0.10,
        maxDuration: 0.42,
        fadeOut: 0.16,
        highpassHz: 70,
        lowpassHz: 5400,
        pan: -0.22,
        reverb: this.reverbSend,
      });
    }

    // 4. Mécanique lourde du chargeur automatique Bofors (« CLANK-CHUNK ! »)
    this.playSteelClank(now + 0.08, 760 * jitter, 0.065, this.isMobileAudio ? 0.18 : 0.24);
    this.playSteelClank(now + 0.175, 490 * jitter, 0.08, this.isMobileAudio ? 0.15 : 0.21);

    if (!this.isMobileAudio) {
      for (const [f, v] of [[760, 0.055], [1240, 0.042]]) {
        this.playFilteredNoise({
          buffer: this.noiseBuffer,
          start: now,
          duration: 0.15,
          filterType: 'bandpass',
          freqStart: f * jitter,
          freqEnd: f * 0.97,
          q: 9.0,
          volume: usedReal ? v * 0.5 : v,
          dest: this.weaponsGain,
          reverb: this.reverbSend,
        });
      }
      this.playBrassCasingDrop(now + 0.28, 2100 + Math.random() * 240, 0.09, 0.060);
      this.playBrassCasingDrop(now + 0.38, 2380 + Math.random() * 180, 0.07, 0.038);
      this.playBrassCasingDrop(now + 0.46, 2240, 0.055, 0.022);
    }
  }

  /**
   * M102 105 mm :
   * Tonnerre d'artillerie réel + onde de choc cabine + sifflement descendant de l'obus avant impact
   */
  play105mmHowitzerShot(now, flightTime = 6.5) {
    this.duckEngine(0.60, 0.75);

    // 1. Enregistrement RÉEL d'un obusier de 105 mm : coup monumental et sec
    const rate = 0.92 + Math.random() * 0.06;
    const played = this.playSample('howitzer', {
      now,
      volume: this.isMobileAudio ? 1.00 : 1.06,
      rate,
      maxDuration: 1.25,
      fadeOut: 0.48,
      highpassHz: this.isMobileAudio ? 42 : 28,
      lowpassHz: 9400,
      pan: -0.25,
      reverb: this.exteriorSend,
    });

    // 2. Échos de vallée profonds
    if (played) {
      this.playValleyEcho(now + 0.46, 'howitzer', null, { rate, volume: 0.28, lowpassHz: 2050, pan: 0.42, maxDuration: 1.0, fadeOut: 0.46 });
      if (!this.isMobileAudio) {
        this.playValleyEcho(now + 0.94, 'howitzer', null, { rate: rate * 0.97, volume: 0.16, lowpassHz: 1300, pan: -0.5, maxDuration: 1.1, fadeOut: 0.5 });
        this.playValleyEcho(now + 1.52, 'howitzer', null, { rate: rate * 0.94, volume: 0.09, lowpassHz: 800, pan: 0.55, maxDuration: 1.1, fadeOut: 0.5 });
      }
    }

    // 3. Onde de pression cabine (108->34 Hz, audible sur téléphone et puissante au casque)
    const t0 = this._safeTime(now);
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(108, t0);
    sub.frequency.exponentialRampToValueAtTime(34, t0 + 0.36);
    subG.gain.setValueAtTime(played ? (this.isMobileAudio ? 0.30 : 0.34) : 0.74, t0);
    subG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
    sub.connect(subG);
    subG.connect(this.saturator);
    this._bindAutoCleanup(sub, [subG]);
    sub.start(t0);
    sub.stop(t0 + 0.45);

    // 4. Concussion de bouche médium-grave (110-480 Hz) : le « BOUM » d'obusier sur enceinte mobile
    this.playFilteredNoise({
      buffer: this.brownNoiseBuffer,
      start: now,
      duration: 0.32,
      filterType: 'lowpass',
      freqStart: 480,
      freqEnd: 110,
      q: 0.85,
      volume: played ? (this.isMobileAudio ? 0.38 : 0.44) : 0.62,
      dest: this.saturator,
      reverb: this.reverbSend,
    });

    // 5. Micro-vibrations cellule (Desktop)
    if (!this.isMobileAudio) {
      [
        [0.07, 920, 0.05, 0.085],
        [0.135, 1380, 0.042, 0.06],
        [0.205, 690, 0.06, 0.05],
      ].forEach(([dt, f, dur, vol]) => {
        this.playFilteredNoise({
          buffer: this.noiseBuffer,
          start: now + dt,
          duration: dur,
          filterType: 'bandpass',
          freqStart: f,
          freqEnd: f * 0.82,
          q: 6.0,
          volume: played ? vol * 0.8 : vol,
          dest: this.weaponsGain,
          reverb: this.reverbSend,
        });
      });
    }

    if (!played) {
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.58,
        filterType: 'lowpass',
        freqStart: 620,
        freqEnd: 95,
        q: 0.7,
        volume: 0.78,
        dest: this.saturator,
        reverb: this.reverbSend,
      });
      this.playSteelClank(now + 0.35, 420, 0.14, 0.22);
    }

    // 6. Sifflement aérodynamique iconique de l'obus de 15 kg fendant le ciel juste avant l'impact !
    const airStart = now + Math.max(0.24, flightTime - 0.74);
    const airDur = Math.max(0.24, now + flightTime - 0.03 - airStart);
    this.playFilteredNoise({
      buffer: this.pinkNoiseBuffer,
      start: airStart,
      duration: airDur,
      filterType: 'bandpass',
      freqStart: 1360,
      freqEnd: 350,
      q: 11.0,
      volume: this.isMobileAudio ? 0.24 : 0.22,
      dest: this.weaponsGain,
      reverb: this.exteriorSend,
    });
  }

  // ==================== IMPACTS DÉCALÉS AU SOL (STÉRÉO 3D + ZOOM ACOUSTIQUE) ====================

  playImpact(weaponId, { pan = 0, zoomFactor = 1 } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const airCutoff = zoomFactor >= 4 ? 11500 : zoomFactor >= 2 ? 7200 : 4800;

    if (weaponId === '30mm') {
      this.playSample('impact_40mm', {
        now,
        volume: this.isMobileAudio ? 0.68 : 0.62,
        rate: 1.62 + Math.random() * 0.22,
        maxDuration: 0.34,
        fadeOut: 0.14,
        highpassHz: 110,
        lowpassHz: Math.min(airCutoff, 6400),
        pan,
        reverb: this.isMobileAudio ? null : this.exteriorSend,
      });
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.14,
        filterType: 'bandpass',
        freqStart: 1650,
        freqEnd: 340,
        q: 0.9,
        volume: 0.28,
        dest: this.weaponsGain,
      });
      return;
    }

    if (weaponId === 'gbu39') {
      // Détonation thermobarique colossale GBU-39 (double onde grave + craquements cluster)
      this.playImpact('105mm', { pan, zoomFactor });
      if (this._canSpawnVoice(true)) {
        const t0 = this._safeTime(now + 0.05);
        const sub = this.ctx.createOscillator();
        const subG = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(64, t0);
        sub.frequency.exponentialRampToValueAtTime(22, t0 + 0.85);
        subG.gain.setValueAtTime(0.46, t0);
        subG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.95);
        sub.connect(subG);
        subG.connect(this.saturator);
        this._bindAutoCleanup(sub, [subG]);
        sub.start(t0);
        sub.stop(t0 + 1.0);
      }
      return;
    }

    if (weaponId === '25mm') {
      if (this.isMobileAudio) {
        if (now - this._lastMobile25Impact < 0.08) return;
        this._lastMobile25Impact = now;
      }
      const played = this.playSample('impact_40mm', {
        now,
        volume: this.isMobileAudio ? 0.56 : 0.50,
        rate: 2.40 + Math.random() * 0.42,
        maxDuration: 0.19,
        fadeOut: 0.085,
        highpassHz: 240,
        lowpassHz: Math.min(airCutoff, 5600),
        pan,
        reverb: this.isMobileAudio ? null : this.exteriorSend,
      });
      if (!played) {
        this.playFilteredNoise({
          buffer: this.noiseBuffer,
          start: now,
          duration: 0.075,
          filterType: 'bandpass',
          freqStart: 1900,
          freqEnd: 460,
          q: 0.9,
          volume: 0.26,
          dest: this.weaponsGain,
          reverb: this.isMobileAudio ? null : this.exteriorSend,
        });
      }
      if (!this.isMobileAudio) {
        const dest = this.createSpatialTarget(this.weaponsGain, pan, airCutoff);
        this.playFilteredNoise({
          buffer: this.noiseBuffer,
          start: now,
          duration: 0.032,
          filterType: 'bandpass',
          freqStart: 2200,
          freqEnd: 850,
          q: 0.9,
          volume: 0.18,
          dest,
          reverb: this.exteriorSend,
        });
        for (let i = 0; i < 4; i++) {
          this.playFilteredNoise({
            buffer: this.noiseBuffer,
            start: now + 0.045 + i * 0.045 + Math.random() * 0.03,
            duration: 0.016,
            filterType: 'bandpass',
            freqStart: 1500 + Math.random() * 1600,
            freqEnd: 900,
            q: 2.4,
            volume: 0.05,
            dest,
          });
        }
      }
    } else if (weaponId === '40mm') {
      const played = this.playSample('impact_40mm', {
        now,
        volume: this.isMobileAudio ? 0.82 : 0.84,
        rate: 0.94 + Math.random() * 0.11,
        maxDuration: 0.90,
        fadeOut: 0.38,
        highpassHz: 46,
        lowpassHz: airCutoff,
        pan,
        reverb: this.exteriorSend,
      });
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.26,
        filterType: 'lowpass',
        freqStart: 640,
        freqEnd: 135,
        q: 0.85,
        volume: this.isMobileAudio ? 0.34 : 0.38,
        dest: this.saturator,
        reverb: this.isMobileAudio ? null : this.exteriorSend,
      });
      if (!played) {
        this.playFilteredNoise({
          buffer: this.brownNoiseBuffer,
          start: now,
          duration: 0.45,
          filterType: 'lowpass',
          freqStart: 640,
          freqEnd: 110,
          q: 0.7,
          volume: 0.58,
          dest: this.saturator,
          reverb: this.exteriorSend,
        });
      }
      if (!this.isMobileAudio) {
        const dest = this.createSpatialTarget(this.weaponsGain, pan, airCutoff);
        for (let i = 0; i < 5; i++) {
          this.playFilteredNoise({
            buffer: this.noiseBuffer,
            start: now + 0.09 + i * 0.085 + Math.random() * 0.05,
            duration: 0.022,
            filterType: 'bandpass',
            freqStart: 1100 + Math.random() * 1400,
            freqEnd: 700,
            q: 2.2,
            volume: 0.055,
            dest,
          });
        }
      }
    } else if (weaponId === '105mm' || weaponId === 'laser') {
      const isLaser = weaponId === 'laser';
      this.duckEngine(0.45, 0.65);

      // Phase 1 (t=0) : Claquement supersonique d'onde de choc initial (signature MW2 Shadow Company 105 mm)
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.095,
        filterType: 'bandpass',
        freqStart: 1750,
        freqEnd: 380,
        q: 0.9,
        volume: this.isMobileAudio ? 0.34 : 0.38,
        dest: this.weaponsGain,
        reverb: this.exteriorSend,
      });

      // Phase 2 (+22 ms) : Tonnerre sismique principal (explosion 105 mm + souffle grave roulant)
      const blastAt = now + 0.022;
      const played = this.playSample('impact_105mm', {
        now: blastAt,
        volume: isLaser ? 0.84 : 0.88,
        rate: isLaser ? 1.04 + Math.random() * 0.05 : 0.92 + Math.random() * 0.06,
        maxDuration: isLaser ? 1.65 : (this.isMobileAudio ? 2.2 : 2.6),
        fadeOut: 0.82,
        highpassHz: 68,
        lowpassHz: Math.min(14000, airCutoff * 1.35),
        pan,
        reverb: this.exteriorSend,
      });
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: blastAt,
        duration: 0.58,
        filterType: 'lowpass',
        freqStart: 560,
        freqEnd: 84,
        q: 0.88,
        volume: this.isMobileAudio ? 0.44 : 0.48,
        dest: this.saturator,
        reverb: this.isMobileAudio ? null : this.exteriorSend,
      });
      if (!played) {
        this.playFilteredNoise({
          buffer: this.brownNoiseBuffer,
          start: blastAt,
          duration: 1.35,
          filterType: 'lowpass',
          freqStart: 540,
          freqEnd: 72,
          q: 0.65,
          volume: 0.82,
          dest: this.saturator,
          reverb: this.exteriorSend,
        });
      }
      if (!this.isMobileAudio) {
        const dest = this.createSpatialTarget(this.weaponsGain, pan, airCutoff);
        for (let i = 0; i < 6; i++) {
          this.playFilteredNoise({
            buffer: this.noiseBuffer,
            start: now + 0.35 + i * 0.16 + Math.random() * 0.1,
            duration: 0.03,
            filterType: 'bandpass',
            freqStart: 900 + Math.random() * 1500,
            freqEnd: 600,
            q: 2.0,
            volume: 0.055,
            dest,
          });
        }
      }
    }
  }

  /**
   * Explosion secondaire (cook-off munitions de blindé/bunker ou dépôt de carburant)
   */
  playSecondaryExplosion(isMassiveFuel = false, { pan = 0, zoomFactor = 1 } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const airCutoff = zoomFactor >= 4 ? 11000 : zoomFactor >= 2 ? 6500 : 4200;

    const played = this.playSample(isMassiveFuel ? 'impact_105mm' : 'impact_40mm', {
      now,
      volume: isMassiveFuel ? (this.isMobileAudio ? 0.84 : 0.94) : (this.isMobileAudio ? 0.72 : 0.80),
      rate: isMassiveFuel ? 0.87 + Math.random() * 0.05 : 0.84 + Math.random() * 0.09,
      maxDuration: isMassiveFuel ? (this.isMobileAudio ? 1.65 : 2.2) : 1.15,
      fadeOut: 0.55,
      highpassHz: 65,
      lowpassHz: airCutoff,
      pan,
      reverb: this.exteriorSend,
    });
    if (!played) {
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.72,
        filterType: 'lowpass',
        freqStart: 740,
        freqEnd: 105,
        q: 0.8,
        volume: 0.52,
        dest: this.saturator,
        reverb: this.exteriorSend,
      });
    }
    // Crépitements réalistes d'obus (2 sur mobile, 4 sur desktop)
    const crackleCount = this.isMobileAudio ? 2 : 4;
    for (let i = 0; i < crackleCount; i++) {
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now + 0.14 + i * 0.15 + Math.random() * 0.05,
        duration: 0.036,
        filterType: 'bandpass',
        freqStart: 1800 + Math.random() * 1200,
        freqEnd: 700,
        q: 1.4,
        volume: 0.13,
        dest: this.weaponsGain,
      });
    }
  }

  // ==================== FOLEY MÉCANIQUE (RECHARGEMENTS, SURCHAUFFE, SÉLECTEUR) ====================

  playOverheat() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Souffle de vapeur / ventilation forcée du bloc Gatling brûlant + double alerte cabine sobre
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now,
      duration: 0.75,
      filterType: 'bandpass',
      freqStart: 3600,
      freqEnd: 1350,
      q: 2.0,
      volume: 0.24,
      dest: this.weaponsGain,
      reverb: this.reverbSend,
    });
    this.playTone(980, 980, 0.09, 0.09, 'sine', now);
    this.playTone(980, 980, 0.09, 0.09, 'sine', now + 0.15);
  }

  playReload(weaponId) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (weaponId === '105mm') {
      // Séquence mécanique authentique Shadow Company du servant 105 mm :
      // 1) Déverrouillage lourd de la culasse + chute de l'énorme douille laiton sur le plancher
      this.playSteelClank(now + 0.12, 410, 0.14, 0.24);
      this.playBrassCasingDrop(now + 0.42, 1180, 0.14, 0.095);
      this.playBrassCasingDrop(now + 0.58, 1320, 0.10, 0.065);
      // 2) Glissement métallique de l'obus de 15 kg dans la chambre rayée ("SHHHH-THUNK")
      this.playFilteredNoise({
        buffer: this.pinkNoiseBuffer,
        start: now + 0.92,
        duration: 0.44,
        filterType: 'bandpass',
        freqStart: 620,
        freqEnd: 1180,
        q: 2.8,
        volume: 0.16,
        dest: this.weaponsGain,
        reverb: this.reverbSend,
      });
      this.playSteelClank(now + 1.44, 310, 0.14, 0.28);
    } else {
      // Insertion ferme d'une lame-chargeur Bofors 40 mm
      this.playSteelClank(now + 0.06, 860, 0.07, 0.18);
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now + 0.28,
        duration: 0.14,
        filterType: 'bandpass',
        freqStart: 1200,
        freqEnd: 780,
        q: 2.2,
        volume: 0.09,
        dest: this.weaponsGain,
      });
      this.playSteelClank(now + 0.48, 620, 0.08, 0.20);
    }
  }

  playReloadComplete(weaponId) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Verrouillage mécanique franc de la culasse (zéro mélodie arcade !)
    if (weaponId === '105mm') {
      this.playSteelClank(now, 360, 0.14, 0.28);
      this.playSteelClank(now + 0.08, 640, 0.09, 0.18);
      // Discret bip de validation panneau FCO "CLEAR HOT"
      this.playTone(1180, 1180, 0.055, 0.055, 'sine', now + 0.16);
    } else {
      this.playSteelClank(now, 680, 0.08, 0.22);
      this.playTone(1040, 1040, 0.045, 0.045, 'sine', now + 0.09);
    }
  }

  playWeaponSwitch(weaponId = '25mm') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Son mécanique distinct par calibre (servomoteur tourelle AC-130 Shadow Company)
    if (weaponId === '25mm') {
      this.playSteelClank(now, 1650, 0.03, 0.12);
      this.playFilteredNoise({
        buffer: this.pinkNoiseBuffer,
        start: now + 0.02,
        duration: 0.16,
        filterType: 'bandpass',
        freqStart: 310,
        freqEnd: 740,
        q: 4.2,
        volume: 0.12,
        dest: this.masterGain,
      });
    } else if (weaponId === '30mm') {
      this.playSteelClank(now, 1220, 0.05, 0.16);
      this.playSteelClank(now + 0.05, 860, 0.045, 0.13);
    } else if (weaponId === '40mm') {
      this.playSteelClank(now, 920, 0.06, 0.18);
      this.playSteelClank(now + 0.06, 610, 0.055, 0.14);
    } else if (weaponId === '105mm') {
      this.playSteelClank(now, 480, 0.10, 0.22);
      this.playTone(880, 1180, 0.055, 0.06, 'sine', now + 0.08);
    } else if (weaponId === 'gbu39') {
      // Verrouillage calculateur GPS/SDB de soute d'aile
      this.playSteelClank(now, 360, 0.11, 0.22);
      this.playTone(660, 990, 0.06, 0.065, 'sine', now + 0.07);
      this.playTone(990, 1320, 0.06, 0.055, 'sine', now + 0.14);
    } else {
      this.playSteelClank(now, 1450, 0.032, 0.13);
    }
  }

  playFlirToggle() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.playSteelClank(now, 1800, 0.028, 0.09);
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now,
      duration: 0.05,
      filterType: 'bandpass',
      freqStart: 2400,
      freqEnd: 1100,
      q: 1.8,
      volume: 0.08,
      dest: this.masterGain,
    });
  }

  playZoom() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Servomoteur de lentille optique FLIR
    this.playFilteredNoise({
      buffer: this.pinkNoiseBuffer,
      start: now,
      duration: 0.095,
      filterType: 'bandpass',
      freqStart: 580,
      freqEnd: 1120,
      q: 4.5,
      volume: 0.10,
      dest: this.masterGain,
    });
    this.playSteelClank(now + 0.065, 1650, 0.026, 0.06);
  }

  playAlertBeep() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(1420, 1420, 0.07, 0.085, 'sine', now);
    this.playTone(1420, 1420, 0.07, 0.085, 'sine', now + 0.11);
  }

  // ==================== CONTRE-MESURES, MISSILE AGM-114 & ALERTES ====================

  /**
   * Salve pyrotechnique des leurres infrarouges "Angel of Death"
   */
  playFlareVolley() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const count = this.isMobileAudio ? 4 : 8;
    const step = this.isMobileAudio ? 0.12 : 0.072;
    for (let i = 0; i < count; i++) {
      const t = now + i * step + Math.random() * 0.015;
      const pan = i % 2 === 0 ? -0.45 : 0.45;
      const dest = this.isMobileAudio ? this.weaponsGain : this.createSpatialTarget(this.weaponsGain, pan);
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: t,
        duration: 0.065,
        filterType: 'bandpass',
        freqStart: 1850,
        freqEnd: 520,
        q: 1.0,
        volume: 0.24,
        dest,
      });
      this.playTone(230 + Math.random() * 50, 68, 0.055, 0.20, 'sine', t);
    }
    // Crépitement magnésium incandescent
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now + 0.08,
      duration: this.isMobileAudio ? 0.9 : 1.3,
      filterType: 'highpass',
      freqStart: 3000,
      freqEnd: 2000,
      q: 0.7,
      volume: 0.12,
      dest: this.masterGain,
    });
  }

  /**
   * Lancement Missile Guidé Laser AGM-114 (décrochage rail pylône + rugissement propulseur solide réaliste)
   */
  playLaserMissileLaunch() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.duckEngine(0.24, 0.45);

    // 1. Décrochage pyrotechnique du rail sous l'aile
    this.playSteelClank(now, 520, 0.08, 0.26);
    this.playSample('impact_40mm', {
      now,
      volume: 0.42,
      rate: 2.2,
      maxDuration: 0.14,
      fadeOut: 0.08,
      highpassHz: 180,
      lowpassHz: 2400,
      pan: 0.2,
    });

    // 2. Rugissement large bande du moteur-fusée solide qui s'éloigne (Effet Doppler)
    this.playFilteredNoise({
      buffer: this.brownNoiseBuffer,
      start: now + 0.02,
      duration: 1.65,
      filterType: 'bandpass',
      freqStart: 420,
      freqEnd: 165,
      q: 0.85,
      volume: 0.62,
      dest: this.saturator,
      reverb: this.exteriorSend,
    });
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now + 0.01,
      duration: 1.75,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 680,
      q: 0.85,
      volume: 0.36,
      dest: this.weaponsGain,
      reverb: this.exteriorSend,
    });
  }

  playRwrLock() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.11;
      this.playTone(i % 2 === 0 ? 1820 : 2280, i % 2 === 0 ? 1820 : 2280, 0.075, 0.13, 'square', t);
    }
  }

  playSamLaunch() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.playFilteredNoise({
      buffer: this.pinkNoiseBuffer,
      start: now,
      duration: 0.9,
      filterType: 'bandpass',
      freqStart: 880,
      freqEnd: 2500,
      q: 1.1,
      volume: 0.30,
      dest: this.weaponsGain,
      reverb: this.exteriorSend,
    });
  }

  playSamIntercept() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const played = this.playSample('impact_40mm', {
      now,
      volume: 0.72,
      rate: 1.45,
      maxDuration: 0.75,
      fadeOut: 0.3,
      highpassHz: 180,
      reverb: this.exteriorSend,
    });
    if (!played) {
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.24,
        filterType: 'bandpass',
        freqStart: 1300,
        freqEnd: 280,
        q: 0.8,
        volume: 0.36,
        dest: this.saturator,
        reverb: this.exteriorSend,
      });
    }
  }

  playGunshipHit() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.duckEngine(0.65, 0.9);
    this.playSample('impact_40mm', { now, volume: 1.15, rate: 0.92, maxDuration: 1.2, fadeOut: 0.4 });
    this.playSteelClank(now + 0.04, 380, 0.25, 0.32);
    this.playTone(940, 740, 0.16, 0.13, 'square', now + 0.26);
    this.playTone(940, 740, 0.16, 0.13, 'square', now + 0.48);
  }

  playAutotrackLock(locked = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (locked) {
      this.playTone(1120, 1480, 0.055, 0.075, 'sine', now);
      this.playTone(1480, 1480, 0.045, 0.06, 'sine', now + 0.065);
    } else {
      this.playTone(880, 600, 0.06, 0.06, 'sine', now);
    }
  }

  /**
   * Ricochet réaliste d'obus 25 mm sur blindage lourd (sifflement métallique rapide avec grain + écho vallée)
   */
  playRicochet() {
    if (!this.ctx || this.muted) return;
    if (!this._canSpawnVoice(false)) return;
    const now = this._safeTime();
    const f0 = 2800 + Math.random() * 1100;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.36, now + 0.17);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    osc.connect(g);
    g.connect(this.weaponsGain);
    if (this.exteriorSend) g.connect(this.exteriorSend);
    this._bindAutoCleanup(osc, [g]);
    osc.start(now);
    osc.stop(now + 0.2);

    if (!this.isMobileAudio) {
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.045,
        filterType: 'bandpass',
        freqStart: f0,
        freqEnd: f0 * 0.6,
        q: 6.0,
        volume: 0.11,
        dest: this.weaponsGain,
        reverb: this.exteriorSend,
      });
    }
  }

  playBossKlaxon() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.48;
      this.playTone(360, 275, 0.36, 0.20, 'sawtooth', t);
      this.playTone(180, 138, 0.36, 0.18, 'triangle', t);
    }
  }

  playMedalUnlocked() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(660, 660, 0.09, 0.10, 'triangle', now);
    this.playTone(880, 880, 0.11, 0.11, 'triangle', now + 0.09);
    this.playTone(1320, 1320, 0.22, 0.12, 'triangle', now + 0.19);
  }

  playUiClick() {
    if (!this.ctx || this.muted) return;
    this.playSteelClank(this.ctx.currentTime, 1650, 0.022, 0.065);
  }

  /**
   * Bip tactique du désignateur FCO lorsqu'un ennemi est montré à l'écran par la voix
   */
  playFcoTargetPing(urgent = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (urgent) {
      this.playTone(1380, 1760, 0.06, 0.10, 'triangle', now);
      this.playTone(1760, 1760, 0.07, 0.10, 'triangle', now + 0.085);
    } else {
      this.playTone(1180, 1520, 0.055, 0.085, 'sine', now);
      this.playTone(1520, 1520, 0.045, 0.065, 'sine', now + 0.07);
    }
  }

  /**
   * Transmission radio VHF réaliste + voix française FCO (Officier de Contrôle de Tir)
   * Compatible PC et APK mobile, avec gestion de priorité, anti-chevauchement et squelch PTT.
   */
  playRadioTransmission(spokenText = null, { urgent = false, isSpotter = false } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Squelch VHF d'ouverture + bip crypté
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now,
      duration: 0.075,
      filterType: 'bandpass',
      freqStart: 2050,
      freqEnd: 1620,
      q: 2.8,
      volume: 0.11,
      dest: this.masterGain,
    });
    if (isSpotter) {
      this.playFcoTargetPing(urgent);
    } else {
      this.playTone(urgent ? 1660 : 1480, urgent ? 1660 : 1480, 0.038, 0.06, 'sine', now + 0.028);
    }

    // 2. Synthèse vocale française FCO :
    //    - Priorité 1 : Moteur natif Android TextToSpeech (pont window.DiambarTTS dans l'APK — 100 % hors-ligne !)
    //    - Priorité 2 : Web SpeechSynthesis API (navigateurs PC / Chrome mobile)
    if (spokenText && this.voiceEnabled && typeof window !== 'undefined') {
      const tsMs = performance.now();
      const minGapMs = urgent ? 1200 : 3400;
      const cleanSpeech = String(spokenText)
        .replace(/\[[A-Z0-9]+\]/g, '')
        .replace(/\b25\s*mm\b/gi, '25 millimètres')
        .replace(/\b40\s*mm\b/gi, '40 millimètres')
        .replace(/\b105\s*mm\b/gi, '105 millimètres')
        .replace(/\bSAM\b/g, 'missile sol air')
        .replace(/\bRWR\b/g, 'alerte radar')
        .replace(/\bchar\s+MBT\b/gi, 'char lourd')
        .replace(/\bMBT\b/g, 'char lourd')
        .replace(/\bVCI\b/g, 'blindé')
        .replace(/\bMLRS\b/g, 'lance roquettes')
        .replace(/\bLZ\b/g, 'zone d\'atterrissage')
        .replace(/\s+/g, ' ')
        .trim();

      const nativeTts = window.Capacitor?.Plugins?.DiambarTTS || window.DiambarTTS;
      if (nativeTts && typeof nativeTts.speak === 'function') {
        try {
          if (!urgent && tsMs - this._lastVoiceAt < minGapMs) {
            return;
          }
          this._lastVoiceAt = tsMs;
          const rate = urgent ? 1.08 : 1.02;
          const pitch = 0.90;
          const vol = Math.min(1.0, Math.max(0.55, this.masterVolume));
          this.duckEngine(0.32, 1.8);
          // Plugin Capacitor (objet options) — 100 % natif Android TextToSpeech hors-ligne
          Promise.resolve(
            nativeTts.speak({ text: cleanSpeech, urgent: Boolean(urgent), rate, pitch, volume: vol })
          ).catch(() => {});
          return;
        } catch {
          // Repli sur Web SpeechSynthesis si le pont natif échoue
        }
      }

      if ('speechSynthesis' in window) {
        try {
          const synth = window.speechSynthesis;
          if (!urgent && (synth.speaking || tsMs - this._lastVoiceAt < minGapMs)) {
            return;
          }
          if (urgent && synth.speaking) {
            synth.cancel();
          }
          this._lastVoiceAt = tsMs;
          if (!this._frVoice) this._initVoicePicker();

          const utter = new SpeechSynthesisUtterance(cleanSpeech);
          utter.lang = 'fr-FR';
          if (this._frVoice) utter.voice = this._frVoice;
          utter.rate = urgent ? 1.12 : 1.06;
          utter.pitch = 0.88;
          utter.volume = Math.min(0.92, Math.max(0.45, this.masterVolume * 0.92));

          this.duckEngine(0.32, 1.5);

          const finishRadio = () => {
            if (!this.ctx || this.muted) return;
            if (this.ctx.state === 'suspended') {
              this.ctx.resume().catch(() => {});
            }
            this.playFilteredNoise({
              buffer: this.noiseBuffer,
              start: this.ctx.currentTime,
              duration: 0.055,
              filterType: 'bandpass',
              freqStart: 2250,
              freqEnd: 1450,
              q: 3.0,
              volume: 0.085,
              dest: this.masterGain,
            });
          };
          utter.onend = finishRadio;
          utter.onerror = () => {
            if (this.ctx && this.ctx.state === 'suspended') {
              this.ctx.resume().catch(() => {});
            }
          };
          synth.speak(utter);
        } catch {
          // Ignorer si TTS non supporté par le navigateur
        }
      }
    }
  }

  // ==================== BRIQUES ACOUSTIQUES PHYSIQUES ====================

  /**
   * Impact métallique d'acier inharmonique (culasses, verrous, rails) — bruit filtré + 2 partiels non harmoniques
   */
  playSteelClank(startTime, baseFreq, duration, volume) {
    if (!this.ctx || !this._canSpawnVoice(false)) return;
    const t0 = this._safeTime(startTime);
    // Transitoire mécanique de choc
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: t0,
      duration: Math.min(0.05, duration * 0.7),
      filterType: 'bandpass',
      freqStart: baseFreq * 2.1,
      freqEnd: baseFreq * 0.9,
      q: 3.2,
      volume: volume * 0.9,
      dest: this.weaponsGain,
      reverb: this.reverbSend,
    });
    // Résonances métalliques inharmoniques (1 sur mobile, 2 sur desktop)
    const partials = this.isMobileAudio ? [baseFreq] : [baseFreq, baseFreq * 1.73];
    partials.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.91, t0 + duration);
      g.gain.setValueAtTime(volume * (idx === 0 ? 0.42 : 0.25), t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
      osc.connect(g);
      g.connect(this.weaponsGain);
      if (this.reverbSend) g.connect(this.reverbSend);
      this._bindAutoCleanup(osc, [g]);
      osc.start(t0);
      osc.stop(t0 + duration + 0.015);
    });
  }

  /**
   * Son réaliste d'une douille en laiton qui tombe sur le plancher aluminium
   */
  playBrassCasingDrop(startTime, freq, duration, volume) {
    if (!this.ctx || !this._canSpawnVoice(false)) return;
    const t0 = this._safeTime(startTime);
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: t0,
      duration: duration * 0.6,
      filterType: 'bandpass',
      freqStart: freq,
      freqEnd: freq * 0.95,
      q: 14.0,
      volume: volume * 1.4,
      dest: this.weaponsGain,
      reverb: this.reverbSend,
    });
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.18, t0);
    g.gain.setValueAtTime(volume * 0.45, t0);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + duration);
    osc.connect(g);
    g.connect(this.weaponsGain);
    this._bindAutoCleanup(osc, [g]);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  playTone(fStart, fEnd, duration, volume, type = 'sine', startTime = null) {
    if (!this.ctx || !this._canSpawnVoice(false)) return;
    const t0 = this._safeTime(startTime);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(15, fStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(15, fEnd), t0 + duration);
    g.gain.setValueAtTime(Math.max(0.001, volume), t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    this._bindAutoCleanup(osc, [g]);
    osc.start(t0);
    osc.stop(t0 + duration + 0.015);
  }

  playFilteredNoise({ buffer, start, duration, filterType, freqStart, freqEnd, q, volume, dest, reverb = null }) {
    if (!this.ctx || !buffer || !this._canSpawnVoice(false)) return;
    const t0 = this._safeTime(start);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd && freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    }
    filter.Q.value = q ?? 1.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, volume), t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest || this.masterGain);
    if (reverb) g.connect(reverb);

    this._bindAutoCleanup(src, [filter, g]);
    const maxOffset = Math.max(0, buffer.duration - duration - 0.1);
    src.start(t0, Math.random() * maxOffset, duration + 0.02);
  }
}
