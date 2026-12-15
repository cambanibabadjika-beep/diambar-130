// SPECTRE-130 — Caméra 3D Orbitale AC-130 (orbite circulaire, gimbal libre, zoom x1/x2/x4, recul de fuselage & screen shake)

import * as THREE from '../assets/vendor/three.module.js';
import { ZOOM_LEVELS, WORLD_SCALE } from './config.js';

export class OrbitalCamera {
  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(ZOOM_LEVELS[0].fov, aspect, 10, 2900);

    // Orbite circulaire élargie au-dessus du grand théâtre topographique (2200m)
    this.orbitAngle = 0.55;
    this.orbitSpeed = 0.068;
    this.orbitRadius = 385;
    this.orbitAltitude = 268;
    this.orbitCenter = new THREE.Vector3(0, 0, 0);

    // Cible du gimbal au sol (couvre tout le bassin d'opérations [-390..+390])
    this.gimbalTarget = new THREE.Vector3(0, 0, 0);
    this.desiredGimbal = new THREE.Vector3(0, 0, 0);
    this.maxBounds = 390;

    // Zoom optique (0 = x1, 1 = x2, 2 = x4)
    this.zoomIndex = 0;
    this.currentFov = ZOOM_LEVELS[0].fov;

    this.aircraftPos = new THREE.Vector3();
    this.gunPos = new THREE.Vector3();

    // Secousse caméra + roulis de recul latéral du fuselage (105mm / 40mm)
    this.shakeIntensity = 0;
    this.shakeMultiplier = 1.0;
    this.shakeOffset = new THREE.Vector3();
    this.recoilRoll = 0;
    this.recoilRollVel = 0;
    this.turbulenceTime = 0;

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._tmpVec = new THREE.Vector3();
    this._tmpNdc = new THREE.Vector2();

    // Coordonnées GPS de référence (Dakar / Sénégal par défaut, adaptées par opération)
    this.gpsBase = {
      latDeg: 14,
      latMin: 41,
      latSec: 34,
      latHem: 'N',
      lonDeg: 17,
      lonMin: 26,
      lonSec: 48,
      lonHem: 'W',
    };

    this.update(0);
  }

  setGpsBase(gps) {
    if (gps && typeof gps.latDeg === 'number') {
      this.gpsBase = { ...gps };
    }
  }

  reset(centerX = 0, centerZ = 0) {
    this.orbitAngle = 0.55;
    this.orbitCenter.set(centerX, 0, centerZ);
    this.gimbalTarget.set(centerX, 0, centerZ);
    this.desiredGimbal.set(centerX, 0, centerZ);
    this.zoomIndex = 0;
    this.currentFov = ZOOM_LEVELS[0].fov + 16; // Ouverture cinématique FLIR au démarrage de sortie
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();
    this.shakeIntensity = 0;
    this.recoilRoll = 0;
    this.recoilRollVel = 0;
  }

  setOrbitCenter(x, z) {
    this.orbitCenter.lerp(this._tmpVec.set(x, 0, z), 0.02);
  }

  setAspect(aspect) {
    this.camera.aspect = Math.max(0.2, aspect);
    this.camera.updateProjectionMatrix();
  }

  getZoomConfig() {
    return ZOOM_LEVELS[this.zoomIndex];
  }

  cycleZoom(dir = 1) {
    this.zoomIndex = (this.zoomIndex + dir + ZOOM_LEVELS.length) % ZOOM_LEVELS.length;
    return this.getZoomConfig();
  }

  setZoomIndex(idx) {
    this.zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, idx));
    return this.getZoomConfig();
  }

  panScreenSpace(dxNorm, dyNorm, speedScale = 1.0) {
    const zoom = this.getZoomConfig();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
    forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    const scale = 320 * zoom.sensMult * speedScale;
    this.desiredGimbal.addScaledVector(right, dxNorm * scale);
    this.desiredGimbal.addScaledVector(forward, -dyNorm * scale);

    this.desiredGimbal.x = Math.max(-this.maxBounds, Math.min(this.maxBounds, this.desiredGimbal.x));
    this.desiredGimbal.z = Math.max(-this.maxBounds, Math.min(this.maxBounds, this.desiredGimbal.z));
  }

  focusOnWorldPoint(point) {
    if (!point) return;
    this.desiredGimbal.x = Math.max(-this.maxBounds, Math.min(this.maxBounds, point.x));
    this.desiredGimbal.z = Math.max(-this.maxBounds, Math.min(this.maxBounds, point.z));
  }

  rotateOrbit(deltaRad) {
    this.orbitAngle = (this.orbitAngle + deltaRad) % (Math.PI * 2);
  }

  setShakeMultiplier(mult = 1.0) {
    this.shakeMultiplier = Math.max(0, Math.min(1.5, mult));
  }

  addShake(amount) {
    this.shakeIntensity = Math.min(3.8, Math.max(this.shakeIntensity, amount * this.shakeMultiplier));
  }

  /**
   * Impulsion de roulis latéral de l'avion lors du tir des canons bâbord (105 mm / 40 mm)
   */
  addRecoilRoll(impulseRad) {
    this.recoilRollVel += impulseRad * this.shakeMultiplier;
  }

  /**
   * Temps de vol balistique calibré style Shadow Company AC-130 :
   * proportionnel à la distance oblique réelle avion → cible, mais vif et jouable
   * sur PC & tactile (25 mm ≈ 0,45 s · 40 mm ≈ 0,85 s · 105 mm ≈ 1,60 s).
   */
  computeFlightTime(muzzleVelocity, targetPoint) {
    const distM = this.gunPos.distanceTo(targetPoint) * WORLD_SCALE.metersPerUnit;
    const rawSec = distM / Math.max(1, muzzleVelocity || 1);
    const scale = muzzleVelocity >= 980 ? 0.145 : muzzleVelocity >= 750 ? 0.23 : 0.245;
    return Math.max(0.26, Math.min(2.35, rawSec * scale));
  }

  /** Distance oblique avion → point visé, en mètres (échelle WORLD_SCALE) */
  slantRangeMeters(targetPoint) {
    return this.gunPos.distanceTo(targetPoint) * WORLD_SCALE.metersPerUnit;
  }

  update(dt) {
    this.turbulenceTime += dt;
    this.orbitAngle = (this.orbitAngle + this.orbitSpeed * dt) % (Math.PI * 2);

    // Légère turbulence atmosphérique réaliste (vol à 268 u ≈ 1 822 m ≈ 5 980 ft)
    const altDrift = Math.sin(this.turbulenceTime * 0.65) * 1.6 + Math.cos(this.turbulenceTime * 1.75) * 0.45;
    const ax = this.orbitCenter.x + Math.cos(this.orbitAngle) * this.orbitRadius;
    const az = this.orbitCenter.z + Math.sin(this.orbitAngle) * this.orbitRadius;
    const ay = this.orbitAltitude + altDrift;
    this.aircraftPos.set(ax, ay, az);

    // Décalage latéral des canons sur le flanc bâbord sous le capteur optique
    const tangentX = -Math.sin(this.orbitAngle);
    const tangentZ = Math.cos(this.orbitAngle);
    this.gunPos.set(ax - tangentX * 6.5, ay - 8.0, az - tangentZ * 6.5);

    // Lissage inertiel du gimbal stabilisé
    const smooth = 1 - Math.exp(-9.5 * dt);
    this.gimbalTarget.lerp(this.desiredGimbal, dt > 0 ? smooth : 1);

    // Lissage FOV
    const targetFov = this.getZoomConfig().fov;
    if (Math.abs(this.currentFov - targetFov) > 0.02) {
      this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-13 * dt));
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Secousse caméra décroissante
    if (this.shakeIntensity > 0.005) {
      const s = this.shakeIntensity * (1.25 / Math.sqrt(this.getZoomConfig().factor));
      this.shakeOffset.set(
        (Math.random() - 0.5) * 2.2 * s,
        (Math.random() - 0.5) * 1.4 * s,
        (Math.random() - 0.5) * 2.2 * s
      );
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 4.6);
    } else {
      this.shakeIntensity = 0;
      this.shakeOffset.set(0, 0, 0);
    }

    // Ressort amorti du roulis de recul du fuselage
    if (dt > 0) {
      const spring = -42 * this.recoilRoll - 9.5 * this.recoilRollVel;
      this.recoilRollVel += spring * dt;
      this.recoilRoll += this.recoilRollVel * dt;
      this.recoilRoll = Math.max(-0.045, Math.min(0.045, this.recoilRoll));
    }

    this.camera.position.copy(this.aircraftPos);
    this.camera.up.set(Math.sin(this.recoilRoll), Math.cos(this.recoilRoll), 0);
    this.camera.lookAt(
      this.gimbalTarget.x + this.shakeOffset.x,
      this.gimbalTarget.y + this.shakeOffset.y,
      this.gimbalTarget.z + this.shakeOffset.z
    );
    this.camera.updateMatrixWorld();
  }

  screenToGround(ndcX, ndcY, out = new THREE.Vector3()) {
    this._tmpNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this._tmpNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, out);
    if (!hit) {
      out.copy(this.gimbalTarget);
    }
    out.x = Math.max(-460, Math.min(460, out.x));
    out.z = Math.max(-460, Math.min(460, out.z));
    out.y = 0;
    return out;
  }

  worldToScreen(worldPos, viewWidth, viewHeight) {
    this._tmpVec.copy(worldPos).project(this.camera);
    const visible = this._tmpVec.z >= -1 && this._tmpVec.z <= 1;
    return {
      x: (this._tmpVec.x * 0.5 + 0.5) * viewWidth,
      y: (-this._tmpVec.y * 0.5 + 0.5) * viewHeight,
      visible,
    };
  }

  worldRadiusToScreenPixels(groundPoint, worldRadius, viewWidth, viewHeight) {
    const center = this.worldToScreen(groundPoint, viewWidth, viewHeight);
    const right = new THREE.Vector3();
    right.setFromMatrixColumn(this.camera.matrixWorld, 0);
    right.y = 0;
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    right.normalize();

    const edge = this.worldToScreen(
      new THREE.Vector3(groundPoint.x + right.x * worldRadius, 0, groundPoint.z + right.z * worldRadius),
      viewWidth,
      viewHeight
    );
    return Math.hypot(edge.x - center.x, edge.y - center.y);
  }

  getTelemetry(aimPoint) {
    const headingDeg = ((this.orbitAngle * 180) / Math.PI + 90) % 360;
    const dx = aimPoint.x - this.aircraftPos.x;
    const dz = aimPoint.z - this.aircraftPos.z;
    const horizDist = Math.hypot(dx, dz);
    const pitchDeg = Math.atan2(this.aircraftPos.y, Math.max(1, horizDist)) * (180 / Math.PI);
    const slantRange = Math.hypot(horizDist, this.aircraftPos.y);
    // Télémétrie dérivée de l'échelle unique : plus de constantes divergentes entre ALT, PORTÉE et GPS
    const M = WORLD_SCALE.metersPerUnit;
    const altFeet = Math.round(this.aircraftPos.y * M * WORLD_SCALE.feetPerMeter);
    const slantRangeM = Math.round(slantRange * M);
    const groundRangeM = Math.round(horizDist * M);

    // Coordonnées géographiques tactiques dynamiques du point visé (Théâtre Sénégal)
    // 1 unité = 6,8 m → 0,22" de latitude ; en longitude, 1" vaut 30,87 m × cos(latitude)
    const g = this.gpsBase;
    const secPerUnitLat = M / 30.87;
    const secPerUnitLon = M / (30.87 * Math.cos((g.latDeg * Math.PI) / 180));
    const totalLatSec = g.latMin * 60 + g.latSec + Math.round(-aimPoint.z * secPerUnitLat);
    const totalLonSec = g.lonMin * 60 + g.lonSec + Math.round(-aimPoint.x * secPerUnitLon);
    const latMin = ((Math.floor(totalLatSec / 60) % 60) + 60) % 60;
    const lonMin = ((Math.floor(totalLonSec / 60) % 60) + 60) % 60;
    const sLat = ((totalLatSec % 60) + 60) % 60;
    const sLon = ((totalLonSec % 60) + 60) % 60;
    const coords = `${String(g.latDeg).padStart(2, '0')}°${String(latMin).padStart(2, '0')}'${String(sLat).padStart(2, '0')}"${g.latHem}  0${String(g.lonDeg).padStart(2, '0')}°${String(lonMin).padStart(2, '0')}'${String(sLon).padStart(2, '0')}"${g.lonHem}`;

    return {
      heading: Math.round((headingDeg + 360) % 360),
      pitch: Math.round(pitchDeg),
      altitudeFt: altFeet,
      slantRangeM,
      groundRangeM,
      zoom: this.getZoomConfig(),
      orbitDeg: Math.round(((this.orbitAngle * 180) / Math.PI + 360) % 360),
      orbitRad: this.orbitAngle,
      bankDeg: Math.round(28 + (this.recoilRoll * 180) / Math.PI),
      coords,
    };
  }
}
