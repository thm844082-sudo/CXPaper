// lighting.js
// Drives the full day/night cycle: sun & moon position, directional/hemisphere
// light color+intensity curves, fog color, and named period labels
// (morning, noon, afternoon, golden hour, sunset, blue hour, night, late night, sunrise).

import * as THREE from "three";

function lerpColor(out, a, b, t) {
  out.copy(a).lerp(b, t);
  return out;
}

// Keyframes across a 0..1 day cycle (0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset)
const KEYFRAMES = [
  { t: 0.00, name: "Late Night", zenith: 0x040611, horizon: 0x0a0f1c, ground: 0x05060a, sunDisc: 0x88a6ff, ambient: 0x11172a, hemiSky: 0x1c2438, hemiGround: 0x05060a, fog: 0x0a0e18, sunIntensity: 0.02, ambientIntensity: 0.06, exposure: 0.55 },
  { t: 0.20, name: "Sunrise",    zenith: 0x1c3866, horizon: 0xffb27a, ground: 0x2a2015, sunDisc: 0xffb35e, ambient: 0x3a3040, hemiSky: 0x88a0c8, hemiGround: 0x3a2c1a, fog: 0xd9a874, sunIntensity: 1.3, ambientIntensity: 0.35, exposure: 0.9 },
  { t: 0.28, name: "Morning",    zenith: 0x3d78c2, horizon: 0xdcebf5, ground: 0x3c4a35, sunDisc: 0xfff3d6, ambient: 0x6f83a0, hemiSky: 0xafcbe8, hemiGround: 0x4a5a3a, fog: 0xcfe0ee, sunIntensity: 2.2, ambientIntensity: 0.55, exposure: 1.05 },
  { t: 0.45, name: "Noon",       zenith: 0x2f7ad1, horizon: 0xeaf4fb, ground: 0x46543c, sunDisc: 0xffffff, ambient: 0x8ea3bd, hemiSky: 0xbfe0ff, hemiGround: 0x596b44, fog: 0xdff0fb, sunIntensity: 3.0, ambientIntensity: 0.65, exposure: 1.15 },
  { t: 0.55, name: "Afternoon",  zenith: 0x3179c9, horizon: 0xe7eef8, ground: 0x445238, sunDisc: 0xfff6e0, ambient: 0x89a0ba, hemiSky: 0xb6d8fa, hemiGround: 0x566842, fog: 0xdae8f4, sunIntensity: 2.6, ambientIntensity: 0.6, exposure: 1.1 },
  { t: 0.68, name: "Golden Hour",zenith: 0x3f5f9c, horizon: 0xffa259, ground: 0x4a3a24, sunDisc: 0xff9d4d, ambient: 0x7a5a4a, hemiSky: 0xd8a06c, hemiGround: 0x4a3a24, fog: 0xf0a868, sunIntensity: 1.8, ambientIntensity: 0.45, exposure: 1.0 },
  { t: 0.76, name: "Sunset",     zenith: 0x2c3a66, horizon: 0xff6b4a, ground: 0x2c2018, sunDisc: 0xff5e3a, ambient: 0x5a3c48, hemiSky: 0xaa6a70, hemiGround: 0x2c2018, fog: 0xdd6e52, sunIntensity: 0.9, ambientIntensity: 0.3, exposure: 0.85 },
  { t: 0.82, name: "Blue Hour",  zenith: 0x151c40, horizon: 0x4a4a78, ground: 0x0e0f18, sunDisc: 0x6a5aa0, ambient: 0x232a4a, hemiSky: 0x2c3a68, hemiGround: 0x0e0f18, fog: 0x30365c, sunIntensity: 0.15, ambientIntensity: 0.18, exposure: 0.7 },
  { t: 0.90, name: "Night",      zenith: 0x060a18, horizon: 0x0d1226, ground: 0x05060a, sunDisc: 0x8896d8, ambient: 0x141a30, hemiSky: 0x1a2140, hemiGround: 0x05060a, fog: 0x0b0e1a, sunIntensity: 0.03, ambientIntensity: 0.09, exposure: 0.58 },
  { t: 1.00, name: "Late Night", zenith: 0x040611, horizon: 0x0a0f1c, ground: 0x05060a, sunDisc: 0x88a6ff, ambient: 0x11172a, hemiSky: 0x1c2438, hemiGround: 0x05060a, fog: 0x0a0e18, sunIntensity: 0.02, ambientIntensity: 0.06, exposure: 0.55 },
];

for (const k of KEYFRAMES) {
  k.zenithC = new THREE.Color(k.zenith);
  k.horizonC = new THREE.Color(k.horizon);
  k.groundC = new THREE.Color(k.ground);
  k.sunDiscC = new THREE.Color(k.sunDisc);
  k.ambientC = new THREE.Color(k.ambient);
  k.hemiSkyC = new THREE.Color(k.hemiSky);
  k.hemiGroundC = new THREE.Color(k.hemiGround);
  k.fogC = new THREE.Color(k.fog);
}

function findSegment(t) {
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (t >= KEYFRAMES[i].t && t <= KEYFRAMES[i + 1].t) {
      const span = KEYFRAMES[i + 1].t - KEYFRAMES[i].t;
      const local = span > 0 ? (t - KEYFRAMES[i].t) / span : 0;
      return { a: KEYFRAMES[i], b: KEYFRAMES[i + 1], local };
    }
  }
  return { a: KEYFRAMES[0], b: KEYFRAMES[1], local: 0 };
}

export class DayNightSystem {
  constructor(scene, settings) {
    this.settings = settings;
    this.t = 0.30; // start mid-morning
    this.sunDirection = new THREE.Vector3(0, 1, 0);
    this.moonDirection = new THREE.Vector3(0, -1, 0);
    this.zenithColor = new THREE.Color();
    this.horizonColor = new THREE.Color();
    this.groundColor = new THREE.Color();
    this.sunDiscColor = new THREE.Color();
    this.fogColor = new THREE.Color();
    this.cloudColorTop = new THREE.Color(0xffffff);
    this.cloudColorBottom = new THREE.Color(0xaab6c8);
    this.starVisibility = 0;
    this.periodName = "Morning";
    this.exposure = 1.0;

    this.sunLight = new THREE.DirectionalLight(0xffffff, 2.0);
    this.sunLight.castShadow = settings.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
    this.sunLight.shadow.camera.left = -180;
    this.sunLight.shadow.camera.right = 180;
    this.sunLight.shadow.camera.top = 180;
    this.sunLight.shadow.camera.bottom = -180;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 900;
    this.sunLight.shadow.bias = -0.0018;
    this.sunLight.shadow.normalBias = 0.4;

    this.moonLight = new THREE.DirectionalLight(0x8fa5d8, 0.0);

    this.hemiLight = new THREE.HemisphereLight(0xbfe0ff, 0x596b44, 0.6);
    this.ambientLight = new THREE.AmbientLight(0x8ea3bd, 0.3);

    scene.add(this.sunLight, this.sunLight.target, this.moonLight, this.moonLight.target, this.hemiLight, this.ambientLight);
  }

  setNormalizedTime(t) {
    this.t = ((t % 1) + 1) % 1;
  }

  advance(dt) {
    this.t += dt / this.settings.dayLengthSeconds;
    if (this.t >= 1) this.t -= 1;
    this._recompute();
  }

  _recompute() {
    const { a, b, local } = findSegment(this.t);

    lerpColor(this.zenithColor, a.zenithC, b.zenithC, local);
    lerpColor(this.horizonColor, a.horizonC, b.horizonC, local);
    lerpColor(this.groundColor, a.groundC, b.groundC, local);
    lerpColor(this.sunDiscColor, a.sunDiscC, b.sunDiscC, local);
    lerpColor(this.fogColor, a.fogC, b.fogC, local);

    const ambientColor = lerpColor(new THREE.Color(), a.ambientC, b.ambientC, local);
    const hemiSky = lerpColor(new THREE.Color(), a.hemiSkyC, b.hemiSkyC, local);
    const hemiGround = lerpColor(new THREE.Color(), a.hemiGroundC, b.hemiGroundC, local);

    const sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, local);
    const ambientIntensity = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, local);
    this.exposure = THREE.MathUtils.lerp(a.exposure, b.exposure, local);
    this.periodName = local < 0.5 ? a.name : b.name;

    // Sun travels a tilted arc; angle 0 at t=0.25 sunrise (east) through t=0.75 sunset (west)
    const sunAngle = (this.t - 0.25) * Math.PI * 2.0;
    const tilt = THREE.MathUtils.degToRad(22);
    this.sunDirection.set(Math.cos(sunAngle), Math.sin(sunAngle) * Math.cos(tilt), Math.sin(sunAngle) * Math.sin(tilt)).normalize();
    // Moon is roughly opposite the sun, on a slightly different tilt
    this.moonDirection.set(-Math.cos(sunAngle), -Math.sin(sunAngle) * Math.cos(tilt * 0.8) , -Math.sin(sunAngle) * Math.sin(tilt * 0.8)).normalize();

    // Star visibility ramps up once the sun dips below horizon
    const sunHeight = this.sunDirection.y;
    this.starVisibility = THREE.MathUtils.clamp(THREE.MathUtils.smoothstep(0.05, -0.25, sunHeight), 0, 1);

    // Cloud colors shift warm at golden hour/sunset, cool/blue at night
    const warmth = THREE.MathUtils.clamp(1.0 - Math.abs(this.t - 0.72) * 6.0, 0, 1);
    this.cloudColorTop.copy(this.horizonColor).lerp(new THREE.Color(0xffffff), 0.3);
    this.cloudColorBottom.copy(this.horizonColor).lerp(new THREE.Color(0x3a3a55), this.starVisibility * 0.7);
    if (warmth > 0) this.cloudColorTop.lerp(new THREE.Color(0xffb15c), warmth * 0.5);

    // Update real lights
    const sunElevation = Math.max(this.sunDirection.y, 0);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(260);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.intensity = sunIntensity;
    this.sunLight.color.copy(this.sunDiscColor);

    const moonElevation = Math.max(this.moonDirection.y, 0);
    this.moonLight.position.copy(this.moonDirection).multiplyScalar(260);
    this.moonLight.target.position.set(0, 0, 0);
    this.moonLight.intensity = moonElevation * 0.35 * this.starVisibility;

    this.hemiLight.color.copy(hemiSky);
    this.hemiLight.groundColor.copy(hemiGround);
    this.hemiLight.intensity = ambientIntensity;

    this.ambientLight.color.copy(ambientColor);
    this.ambientLight.intensity = ambientIntensity * 0.4;
  }

  formatClock() {
    const totalMinutes = this.t * 24 * 60;
    let hh = Math.floor(totalMinutes / 60) % 24;
    let mm = Math.floor(totalMinutes % 60);
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
}
