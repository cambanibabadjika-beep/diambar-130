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

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Compresseur dynamique master type intercom/caméra militaire
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -13;
      this.compressor.knee.value = 16;
      this.compressor.ratio.value = 6.0;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this.weaponsGain = this.ctx.createGain();
      this.weaponsGain.gain.value = this.weaponsVolume;
      this.weaponsGain.connect(this.masterGain);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Saturation analogique douce (tanh normalisée)
      this.saturator = this.ctx.createWaveShaper();
      this.saturator.curve = this.makeDistortionCurve(2.6);
      this.saturator.oversample = '2x';
      this.saturator.connect(this.weaponsGain);

      // Buffers de bruit blanc, rose et brun
      this.noiseBuffer = this.createWhiteNoiseBuffer(3.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(3.0);
      this.brownNoiseBuffer = this.createBrownNoiseBuffer(3.0);

      // Réverbération courte métallique (soute pressurisée de l'AC-130)
      this.cabinReverb = this.ctx.createConvolver();
      this.cabinReverb.buffer = this.createImpulseResponse(0.38, 4.5, true);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.25;
      this.reverbSend.connect(this.cabinReverb);
      this.cabinReverb.connect(this.masterGain);

      // Réverbération extérieure longue (écho de vallée nocturne)
      this.exteriorReverb = this.ctx.createConvolver();
      this.exteriorReverb.buffer = this.createImpulseResponse(1.75, 2.2, false);
      this.exteriorSend = this.ctx.createGain();
      this.exteriorSend.gain.value = 0.30;
      this.exteriorSend.connect(this.exteriorReverb);
      this.exteriorReverb.connect(this.masterGain);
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
  createSpatialTarget(dest, pan = 0, lowpassHz = null) {
    let head = dest;
    if (this.ctx.createStereoPanner && Math.abs(pan) > 0.02) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(head);
      head = panner;
    }
    if (lowpassHz && lowpassHz < 18000) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      lp.Q.value = 0.65;
      lp.connect(head);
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
    const t0 = now ?? this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.value = rate;

    // startAt : position absolue dans le fichier (variantes de coups) ; sinon départ au premier front
    const startOff = startAt != null
      ? Math.max(0, Math.min(sample.buffer.duration - 0.05, startAt))
      : Math.min(sample.buffer.duration - 0.05, sample.trimStart + offsetExtra);
    const availableRealDur = Math.max(0.04, (sample.buffer.duration - startOff) / rate);
    const dur = maxDuration ? Math.min(maxDuration, availableRealDur) : Math.min(sample.duration / rate, availableRealDur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    const fo = Math.min(fadeOut, dur * 0.65);
    if (dur > fo + 0.015) {
      gain.gain.setValueAtTime(volume, t0 + dur - fo);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    } else {
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    }

    let node = src;
    if (highpassHz > 20) {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = highpassHz;
      node.connect(hp);
      node = hp;
    }
    if (lowpassHz > 100) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      node.connect(lp);
      node = lp;
    }

    const target = this.createSpatialTarget(dest || this.weaponsGain, pan);
    node.connect(gain);
    gain.connect(target);
    if (reverb) gain.connect(reverb);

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
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
    if (this.muted && window.speechSynthesis) {
      window.speechSynthesis.cancel();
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
        this.masterGain.gain.setTargetAtTime(this.masterVolume, t, 0.05);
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

    // 4 turbopropulseurs Allison T56 + battement synchrophasé lent
    const freqs = [57.4, 58.2, 115.2, 172.8];
    const types = ['sawtooth', 'sawtooth', 'triangle', 'sine'];
    const vols = [0.30, 0.27, 0.22, 0.09];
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

    const propBeat = this.ctx.createOscillator();
    propBeat.frequency.value = 0.42;
    const beatGain = this.ctx.createGain();
    beatGain.gain.value = 0.024;
    propBeat.connect(beatGain);
    beatGain.connect(this.engineGain.gain);
    propBeat.start(now);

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
    } else if (weaponId === '40mm') {
      this.play40mmBoforsShot(now);
    } else if (weaponId === '105mm') {
      this.play105mmHowitzerShot(now, flightTime);
    }
  }

  /**
   * GAU-12/U 25 mm (Gatling 5 tubes) :
   * Transitoire de poudre réel découpé + martèlement mécanique rotatif + moteur d'entraînement + pluie de douilles
   */
  play25mmGatlingShot(now) {
    const jitter = 0.95 + Math.random() * 0.1;
    this._burst25Count = (now - this._last25Time < 0.19) ? this._burst25Count + 1 : 1;
    this._last25Time = now;

    // 1. Coup RÉEL de mitrailleuse Gatling (field recording CC0 « Gatling Gun Close »).
    //    Tranche de 135 ms prélevée sur un coup isolé, tirée au hasard parmi 12 coups différents.
    //    Rate 0,84-0,92 : le GAU-12 de 25 mm est plus lourd et plus grave que l'arme enregistrée.
    const variant = this.pickVariant('gatling');
    const usedReal = this.playSample('gatling', {
      now,
      startAt: variant,
      volume: 0.44,
      rate: 0.88 + Math.random() * 0.08,
      maxDuration: 0.135,
      fadeOut: 0.062,
      highpassHz: 85,
      lowpassHz: 6800,
      pan: -0.18, // canon bâbord gauche
      reverb: this.exteriorSend,
    });

    // Repli si l'échantillon n'est pas encore décodé : ancienne synthèse transitoire
    if (!usedReal) {
      this.playSample('impact_40mm', {
        now,
        volume: 0.58,
        rate: 2.65 + Math.random() * 0.42,
        maxDuration: 0.095,
        fadeOut: 0.045,
        highpassHz: 150,
        lowpassHz: 5200,
        pan: -0.18,
        reverb: this.reverbSend,
      });
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.022,
        filterType: 'bandpass',
        freqStart: 3400 * jitter,
        freqEnd: 1400,
        q: 0.65,
        volume: 0.42,
        dest: this.saturator,
      });
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.009,
        filterType: 'bandpass',
        freqStart: 5400 * jitter,
        freqEnd: 3600,
        q: 1.1,
        volume: 0.20,
        dest: this.weaponsGain,
      });
    }

    // 2. Onde de choc transmise à la cellule (poussée basse très courte, jamais un bourdonnement)
    const hull = this.ctx.createOscillator();
    const hullG = this.ctx.createGain();
    hull.type = 'sine';
    hull.frequency.setValueAtTime(150 * jitter, now);
    hull.frequency.exponentialRampToValueAtTime(52, now + 0.034);
    hullG.gain.setValueAtTime(usedReal ? 0.09 : 0.30, now);
    hullG.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    hull.connect(hullG);
    hullG.connect(this.saturator);
    hull.start(now);
    hull.stop(now + 0.052);

    // 3. Cliquetis d'alimentation maillon acier (discret : l'enregistrement porte déjà la mécanique)
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now + 0.006,
      duration: 0.018,
      filterType: 'bandpass',
      freqStart: 4200 * jitter,
      freqEnd: 3100,
      q: 4.5,
      volume: usedReal ? 0.09 : 0.17,
      dest: this.weaponsGain,
    });

    // 4. Vrombissement mécanique continu du bloc rotatif pendant une rafale
    this.pulseGatlingDrive(now);

    // 5. Cascade de douilles en laiton rebondissant sur le plancher aluminium (2 rebonds organiques)
    if (this._burst25Count % 2 === 0) {
      const tDrop = now + 0.16 + Math.random() * 0.14;
      this.playBrassCasingDrop(tDrop, 4600 + Math.random() * 1400, 0.032, 0.026);
      this.playBrassCasingDrop(tDrop + 0.07 + Math.random() * 0.04, 5100 + Math.random() * 1200, 0.025, 0.015);
    }

    // 6. Inertie & décélération lourde du bloc rotatif à l'arrêt de la rafale
    if (this._spinDownTimer) clearTimeout(this._spinDownTimer);
    if (this._burst25Count >= 3) {
      this._spinDownTimer = setTimeout(() => {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        // Bruit de freinage rotatif filtré (souffle mécanique descendant, pas un bip)
        this.playFilteredNoise({
          buffer: this.pinkNoiseBuffer,
          start: t,
          duration: 0.38,
          filterType: 'bandpass',
          freqStart: 840,
          freqEnd: 200,
          q: 3.0,
          volume: 0.11,
          dest: this.weaponsGain,
          reverb: this.reverbSend,
        });
        this.playBrassCasingDrop(t + 0.06, 4800, 0.04, 0.024);
        this.playBrassCasingDrop(t + 0.15, 5300, 0.03, 0.014);
      }, 135);
    }
  }

  pulseGatlingDrive(now) {
    if (!this.ctx) return;
    if (!this._gatlingNodes) {
      // Deux étages en parallèle :
      //  - grave (bruit rose ~300 Hz) : la masse du bloc qui tourne ;
      //  - médium (bruit blanc ~1500 Hz) : le « rrr » mécanique du barillet.
      // Un seul étage grave donnait une rafale sourde et sans texture.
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
      this._gatlingNodes = {
        low: makeChain(this.pinkNoiseBuffer, 300, 2.2),
        mid: makeChain(this.noiseBuffer, 1500, 1.15),
      };
    }
    const { low, mid } = this._gatlingNodes;
    // Niveaux baissés : le coup réel porte désormais le corps du son, le drive ne fait que lier la rafale
    for (const [chain, level] of [[low, 0.07], [mid, 0.042]]) {
      const { g } = chain;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(level, now, 0.022);
      g.gain.setTargetAtTime(0.0001, now + 0.11, 0.05);
    }
  }

  /**
   * L/60 Bofors 40 mm :
   * Le véritable "KA-THOOM... CLACK-CHUNK !" — transitoire réel de canon + culasse acier + grosse douille
   */
  play40mmBoforsShot(now) {
    const jitter = 0.96 + Math.random() * 0.08;
    this.duckEngine(0.28, 0.28);

    // 1. Coup RÉEL de canon automatique (CC0 « Autocannon Three Shot Burst » — 25 mm Bushmaster).
    //    Trois coups distincts dans l'enregistrement, tirés au hasard à chaque salve.
    //    Rate 0,78-0,84 : le Bofors 40 mm est plus lourd et plus grave que le canon enregistré.
    const variant = this.pickVariant('autocannon');
    const rate = 0.78 + Math.random() * 0.06;
    const usedReal = this.playSample('autocannon', {
      now,
      startAt: variant,
      volume: 1.60,
      rate,
      maxDuration: 0.26,
      fadeOut: 0.11,
      highpassHz: 45,
      lowpassHz: 7000,
      pan: -0.22,
      reverb: this.exteriorSend,
    });

    // 2. Échos de vallée : deux réflexions discrètes, de plus en plus feutrées et alternées droite/gauche
    if (usedReal) {
      this.playValleyEcho(now + 0.31, 'autocannon', variant, { rate, volume: 0.22, lowpassHz: 1700, pan: 0.38, maxDuration: 0.24, fadeOut: 0.12 });
      this.playValleyEcho(now + 0.64, 'autocannon', variant, { rate: rate * 0.97, volume: 0.11, lowpassHz: 950, pan: -0.5, maxDuration: 0.24, fadeOut: 0.12 });
    }

    // 3. Coup de pression grave de culasse dans la soute aluminium
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(124 * jitter, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    subG.gain.setValueAtTime(usedReal ? 0.34 : 0.72, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
    sub.connect(subG);
    subG.connect(this.saturator);
    subG.connect(this.reverbSend);
    sub.start(now);
    sub.stop(now + 0.23);

    // 3 bis. « THOOM » de poitrine (150-500 Hz) : ce qui reste audible sur haut-parleur de portable
    this.playFilteredNoise({
      buffer: this.brownNoiseBuffer,
      start: now,
      duration: 0.17,
      filterType: 'lowpass',
      freqStart: 560,
      freqEnd: 150,
      q: 0.85,
      volume: usedReal ? 0.46 : 0.72,
      dest: this.saturator,
      reverb: this.reverbSend,
    });

    // Repli si l'échantillon n'est pas encore décodé : ancienne synthèse (impact + souffle + claquement)
    if (!usedReal) {
      this.playSample('impact_40mm', {
        now,
        volume: 0.72,
        rate: 0.95 + Math.random() * 0.11,
        maxDuration: 0.42,
        fadeOut: 0.16,
        highpassHz: 70,
        lowpassHz: 5200,
        pan: -0.22,
        reverb: this.reverbSend,
      });
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.26,
        filterType: 'lowpass',
        freqStart: 950,
        freqEnd: 160,
        q: 0.8,
        volume: 0.72,
        dest: this.saturator,
        reverb: this.reverbSend,
      });
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.048,
        filterType: 'bandpass',
        freqStart: 2600 * jitter,
        freqEnd: 900,
        q: 0.7,
        volume: 0.40,
        dest: this.saturator,
      });
    }

    // 3 ter. Résonance du tube de 40 mm (deux partiels métalliques très courts, discrets avec l'échantillon réel)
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

    // 4. Mécanique lourde du chargeur automatique Bofors (recul + retour culasse acier, zéro bip tonal)
    this.playSteelClank(now + 0.075, 760 * jitter, 0.065, 0.24);
    this.playSteelClank(now + 0.165, 490 * jitter, 0.085, 0.22);

    // 5. Éjection de la grosse douille de 40 mm dans la goulotte métallique (3 rebonds)
    this.playBrassCasingDrop(now + 0.28, 2100 + Math.random() * 240, 0.09, 0.065);
    this.playBrassCasingDrop(now + 0.38, 2380 + Math.random() * 180, 0.07, 0.042);
    this.playBrassCasingDrop(now + 0.46, 2240, 0.055, 0.024);
  }

  /**
   * M102 105 mm :
   * Vrai coup d'obusier de campagne 105 mm (CC0 « 69th Field Artillery Gun ») + échos de vallée,
   * infra-pression cabine, ducking moteurs et déchirement aérodynamique de l'obus.
   */
  play105mmHowitzerShot(now, flightTime = 6.5) {
    this.duckEngine(0.55, 0.68);

    // 1. Enregistrement RÉEL d'un obusier de 105 mm : coup unique et sec.
    //    (L'ancien fichier 105mm.mp3 contenait DEUX tirs — le second à 0,9 s — donc deux départs
    //    pour un seul obus. Le nouveau fichier ne contient qu'un seul coup.)
    const rate = 0.94 + Math.random() * 0.06;
    const played = this.playSample('howitzer', {
      now,
      volume: 1.04,
      rate,
      maxDuration: 1.15,
      fadeOut: 0.45,
      highpassHz: 28,
      lowpassHz: 9000,
      pan: -0.25,
      reverb: this.exteriorSend,
    });

    // 2. Échos de vallée : trois réflexions discrètes, de plus en plus lointaines et feutrées
    if (played) {
      this.playValleyEcho(now + 0.45, 'howitzer', null, { rate, volume: 0.30, lowpassHz: 2200, pan: 0.42, maxDuration: 1.1, fadeOut: 0.5 });
      this.playValleyEcho(now + 0.94, 'howitzer', null, { rate: rate * 0.97, volume: 0.17, lowpassHz: 1300, pan: -0.5, maxDuration: 1.1, fadeOut: 0.5 });
      this.playValleyEcho(now + 1.52, 'howitzer', null, { rate: rate * 0.94, volume: 0.09, lowpassHz: 800, pan: 0.55, maxDuration: 1.1, fadeOut: 0.5 });
    }

    // 3. Renfort infra-basse physique très court (ressenti dans la carlingue)
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(86, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.36);
    subG.gain.setValueAtTime(played ? 0.30 : 0.90, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(subG);
    subG.connect(this.saturator);
    sub.start(now);
    sub.stop(now + 0.46);

    // 4. Étai médium-grave (115-440 Hz) : le « BOUM » qu'on entend sur enceinte de portable.
    this.playFilteredNoise({
      buffer: this.brownNoiseBuffer,
      start: now,
      duration: 0.30,
      filterType: 'lowpass',
      freqStart: 440,
      freqEnd: 115,
      q: 0.8,
      volume: played ? 0.42 : 0.62,
      dest: this.saturator,
      reverb: this.reverbSend,
    });

    // 5. La cellule vibre après le souffle : trois micro-chocs métalliques étouffés
    // (structure de l'appareil), très bas niveau, juste pour la matière.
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

    // Repli si l'échantillon n'est pas encore décodé
    if (!played) {
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.62,
        filterType: 'lowpass',
        freqStart: 620,
        freqEnd: 90,
        q: 0.7,
        volume: 0.92,
        dest: this.saturator,
        reverb: this.reverbSend,
      });
      this.playSteelClank(now + 0.35, 420, 0.14, 0.24);
    }

    // 6. Déchirement aérodynamique réaliste de l'obus de 15 kg fendant l'air (bruit filtré Q élevé, pas un sifflet sinusoïdal)
    const airStart = now + Math.max(0.22, flightTime - 0.62);
    const airDur = Math.max(0.22, now + flightTime - 0.03 - airStart);
    this.playFilteredNoise({
      buffer: this.pinkNoiseBuffer,
      start: airStart,
      duration: airDur,
      filterType: 'bandpass',
      freqStart: 1080,
      freqEnd: 340,
      q: 9.5,
      volume: 0.17,
      dest: this.weaponsGain,
      reverb: this.exteriorSend,
    });
  }

  // ==================== IMPACTS DÉCALÉS AU SOL (STÉRÉO 3D + ZOOM ACOUSTIQUE) ====================

  playImpact(weaponId, { pan = 0, zoomFactor = 1 } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Absorption atmosphérique réaliste : plus net et proche en zoom 4X, plus feutré en vue large 1X
    const airCutoff = zoomFactor >= 4 ? 11500 : zoomFactor >= 2 ? 6800 : 4200;

    if (weaponId === '25mm') {
      // Impact HEI 25mm : tranche ultra-courte d'explosion réelle pitchée ~2.35x (claquement sec "POP-CRACK")
      // Rate 2.1 -> 2.35 et lowpass 3600 -> 5200 : l'impact se lisait comme un « poc » sourd
      // alors qu'une charge HEI de 25 mm pète avec un éclat net et des gravillons.
      const played = this.playSample('impact_40mm', {
        now,
        volume: 0.46,
        rate: 2.35 + Math.random() * 0.42,
        maxDuration: 0.2,
        fadeOut: 0.085,
        highpassHz: 260,
        lowpassHz: Math.min(airCutoff, 5200),
        pan,
        reverb: this.exteriorSend,
      });
      const dest = this.createSpatialTarget(this.weaponsGain, pan, airCutoff);
      if (!played) {
        this.playFilteredNoise({
          buffer: this.noiseBuffer,
          start: now,
          duration: 0.075,
          filterType: 'bandpass',
          freqStart: 1800,
          freqEnd: 420,
          q: 0.9,
          volume: 0.26,
          dest,
          reverb: this.exteriorSend,
        });
      }
      // Éclat sec (systématique) + gerbe de terre/gravillons qui retombent
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.032,
        filterType: 'bandpass',
        freqStart: 2100,
        freqEnd: 800,
        q: 0.9,
        volume: 0.16,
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
    } else if (weaponId === '40mm') {
      // Durée plafonnée à 0,85 s : le sample complet tenait 3,3 s avec une queue
      // quasi plate (RMS 0,27 à 250 ms) — un impact isolé qui écrasait le tir lui-même.
      const played = this.playSample('impact_40mm', {
        now,
        volume: 0.78,
        rate: 0.95 + Math.random() * 0.11,
        maxDuration: 0.85,
        fadeOut: 0.38,
        highpassHz: 38,
        lowpassHz: airCutoff,
        pan,
      });
      // Épaule médium-grave (130-620 Hz) pour les petits haut-parleurs
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.26,
        filterType: 'lowpass',
        freqStart: 620,
        freqEnd: 130,
        q: 0.85,
        volume: 0.38,
        dest: this.createSpatialTarget(this.saturator, pan, airCutoff),
        reverb: this.exteriorSend,
      });
      if (!played) {
        const dest = this.createSpatialTarget(this.saturator, pan, airCutoff);
        this.playFilteredNoise({
          buffer: this.brownNoiseBuffer,
          start: now,
          duration: 0.45,
          filterType: 'lowpass',
          freqStart: 640,
          freqEnd: 110,
          q: 0.7,
          volume: 0.65,
          dest,
          reverb: this.exteriorSend,
        });
      }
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
    } else if (weaponId === '105mm' || weaponId === 'laser') {
      const isLaser = weaponId === 'laser';
      this.duckEngine(0.32, 0.5);
      // Queue plafonnée (2,3 s au lieu de 6,4 s) : l'ancien impact tenait 1,8 s à RMS 0,27,
      // soit trois fois le niveau du tir de 105 mm lui-même.
      const played = this.playSample('impact_105mm', {
        now,
        volume: isLaser ? 0.72 : 0.68,
        rate: isLaser ? 1.04 + Math.random() * 0.05 : 0.96 + Math.random() * 0.06,
        maxDuration: isLaser ? 1.5 : 2.3,
        fadeOut: 0.8,
        // Coupe l'infra-grave (< 46 Hz) : 56 % de l'énergie du sample était sous 80 Hz,
        // inaudible sur la plupart des haut-parleurs mais mangeait toute la marge.
        highpassHz: 78,
        lowpassHz: Math.min(14000, airCutoff * 1.35),
        pan,
      });
      // Épaule médium-grave de l'explosion (95-520 Hz) : le souffle audible hors casque
      this.playFilteredNoise({
        buffer: this.brownNoiseBuffer,
        start: now,
        duration: 0.5,
        filterType: 'lowpass',
        freqStart: 520,
        freqEnd: 95,
        q: 0.8,
        volume: 0.42,
        dest: this.createSpatialTarget(this.saturator, pan, airCutoff),
        reverb: this.exteriorSend,
      });
      // Corps médium (220-340 Hz, décroissance rapide) : donne du « crunch » à l'impact
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now,
        duration: 0.16,
        filterType: 'bandpass',
        freqStart: 340,
        freqEnd: 190,
        q: 1.1,
        volume: 0.2,
        dest: this.createSpatialTarget(this.weaponsGain, pan, airCutoff),
        reverb: this.exteriorSend,
      });
      if (!played) {
        const dest = this.createSpatialTarget(this.saturator, pan, airCutoff);
        this.playFilteredNoise({
          buffer: this.brownNoiseBuffer,
          start: now,
          duration: 1.35,
          filterType: 'lowpass',
          freqStart: 520,
          freqEnd: 70,
          q: 0.65,
          volume: 0.95,
          dest,
          reverb: this.exteriorSend,
        });
      }
      // Retombées : morceaux et poussière qui pleuvent après le souffle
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
          volume: 0.05,
          dest,
        });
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
      volume: isMassiveFuel ? 1.20 : 0.88,
      rate: isMassiveFuel ? 0.87 + Math.random() * 0.05 : 0.84 + Math.random() * 0.09,
      maxDuration: isMassiveFuel ? 2.2 : 1.2,
      fadeOut: 0.6,
      lowpassHz: airCutoff,
      pan,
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
        volume: 0.58,
        dest: this.saturator,
        reverb: this.exteriorSend,
      });
    }
    // Crépitements réalistes d'obus qui détonent dans l'épave en feu
    const dest = this.createSpatialTarget(this.weaponsGain, pan, airCutoff);
    for (let i = 0; i < 4; i++) {
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: now + 0.14 + i * 0.13 + Math.random() * 0.06,
        duration: 0.038,
        filterType: 'bandpass',
        freqStart: 1800 + Math.random() * 1200,
        freqEnd: 700,
        q: 1.4,
        volume: 0.15,
        dest,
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
      // Séquence mécanique authentique du servant 105 mm :
      // 1) Ouverture lourde du bloc culasse acier
      this.playSteelClank(now + 0.12, 410, 0.14, 0.22);
      // 2) Glissement métallique de l'obus de 15 kg dans la chambre rayée ("SHHHH-THUNK")
      this.playFilteredNoise({
        buffer: this.pinkNoiseBuffer,
        start: now + 0.85,
        duration: 0.42,
        filterType: 'bandpass',
        freqStart: 620,
        freqEnd: 1180,
        q: 2.8,
        volume: 0.14,
        dest: this.weaponsGain,
        reverb: this.reverbSend,
      });
      this.playSteelClank(now + 1.32, 320, 0.12, 0.26);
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

  playWeaponSwitch() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Commutateur rotatif lourd militaire (bruit sec + clic métallique)
    this.playSteelClank(now, 1450, 0.032, 0.13);
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now,
      duration: 0.022,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 1400,
      q: 2.0,
      volume: 0.09,
      dest: this.masterGain,
    });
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
    for (let i = 0; i < 8; i++) {
      const t = now + i * 0.072 + Math.random() * 0.015;
      const pan = i % 2 === 0 ? -0.45 : 0.45;
      const dest = this.createSpatialTarget(this.weaponsGain, pan);
      this.playFilteredNoise({
        buffer: this.noiseBuffer,
        start: t,
        duration: 0.065,
        filterType: 'bandpass',
        freqStart: 1850,
        freqEnd: 520,
        q: 1.0,
        volume: 0.26,
        dest,
      });
      this.playTone(230 + Math.random() * 50, 68, 0.055, 0.22, 'sine', t);
    }
    // Crépitement magnésium incandescent
    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now + 0.08,
      duration: 1.3,
      filterType: 'highpass',
      freqStart: 3000,
      freqEnd: 2000,
      q: 0.7,
      volume: 0.13,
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
    const now = this.ctx.currentTime;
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
    g.connect(this.exteriorSend);
    osc.start(now);
    osc.stop(now + 0.2);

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
   * Transmission radio VHF réaliste (squelch PTT + bip crypté + voix française optionnelle)
   */
  playRadioTransmission(spokenText = null) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    this.playFilteredNoise({
      buffer: this.noiseBuffer,
      start: now,
      duration: 0.085,
      filterType: 'bandpass',
      freqStart: 1950,
      freqEnd: 1650,
      q: 2.8,
      volume: 0.12,
      dest: this.masterGain,
    });
    this.playTone(1480, 1480, 0.035, 0.055, 'sine', now + 0.032);

    if (spokenText && this.voiceEnabled && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking) return;
        const utter = new SpeechSynthesisUtterance(spokenText);
        utter.lang = 'fr-FR';
        utter.rate = 1.14;
        utter.pitch = 0.85;
        utter.volume = 0.48;
        utter.onend = () => {
          if (!this.ctx || this.muted) return;
          this.playFilteredNoise({
            buffer: this.noiseBuffer,
            start: this.ctx.currentTime,
            duration: 0.055,
            filterType: 'bandpass',
            freqStart: 2200,
            freqEnd: 1500,
            q: 3.0,
            volume: 0.08,
            dest: this.masterGain,
          });
        };
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignorer si TTS non supporté
      }
    }
  }

  // ==================== BRIQUES ACOUSTIQUES PHYSIQUES ====================

  /**
   * Impact métallique d'acier inharmonique (culasses, verrous, rails) — bruit filtré + 2 partiels non harmoniques
   */
  playSteelClank(startTime, baseFreq, duration, volume) {
    if (!this.ctx) return;
    const t0 = startTime ?? this.ctx.currentTime;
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
    // Deux résonances métalliques inharmoniques (rapport 1 : 1.73 typique d'une pièce d'acier)
    [baseFreq, baseFreq * 1.73].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.91, t0 + duration);
      g.gain.setValueAtTime(volume * (idx === 0 ? 0.42 : 0.25), t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
      osc.connect(g);
      g.connect(this.weaponsGain);
      g.connect(this.reverbSend);
      osc.start(t0);
      osc.stop(t0 + duration + 0.015);
    });
  }

  /**
   * Son réaliste d'une douille en laiton qui tombe sur le plancher aluminium
   */
  playBrassCasingDrop(startTime, freq, duration, volume) {
    if (!this.ctx) return;
    const t0 = startTime ?? this.ctx.currentTime;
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
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  playTone(fStart, fEnd, duration, volume, type = 'sine', startTime = null) {
    if (!this.ctx) return;
    const t0 = startTime ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(15, fStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(15, fEnd), t0 + duration);
    g.gain.setValueAtTime(volume, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.015);
  }

  playFilteredNoise({ buffer, start, duration, filterType, freqStart, freqEnd, q, volume, dest, reverb = null }) {
    if (!this.ctx || !buffer) return;
    const t0 = start ?? this.ctx.currentTime;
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
    g.gain.setValueAtTime(volume, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest || this.masterGain);
    if (reverb) g.connect(reverb);

    const maxOffset = Math.max(0, buffer.duration - duration - 0.1);
    src.start(t0, Math.random() * maxOffset, duration + 0.02);
  }
}
