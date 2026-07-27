// weather.js
// Randomized weather engine. Every so often it picks a new weather type
// (weighted, avoiding immediate repeats) and smoothly blends all dependent
// parameters (fog density, cloud coverage, precipitation, wind, sky dimming)
// toward the new target over a slow transition window.

const WEATHER_TYPES = {
  sunny:        { cloudCoverage: 0.12, cloudDensityMul: 0.7, fogDensity: 0.10, groundFog: 0.05, rain: 0, snow: 0, windStrength: 0.25, skyDim: 0.0, weight: 5 },
  cloudy:       { cloudCoverage: 0.55, cloudDensityMul: 1.0, fogDensity: 0.16, groundFog: 0.08, rain: 0, snow: 0, windStrength: 0.4, skyDim: 0.1, weight: 4 },
  overcast:     { cloudCoverage: 0.85, cloudDensityMul: 1.2, fogDensity: 0.22, groundFog: 0.12, rain: 0, snow: 0, windStrength: 0.5, skyDim: 0.25, weight: 3 },
  lightFog:     { cloudCoverage: 0.5,  cloudDensityMul: 0.9, fogDensity: 0.55, groundFog: 0.45, rain: 0, snow: 0, windStrength: 0.15, skyDim: 0.2, weight: 2.5 },
  heavyFog:     { cloudCoverage: 0.6,  cloudDensityMul: 0.8, fogDensity: 1.4,  groundFog: 1.1,  rain: 0, snow: 0, windStrength: 0.08, skyDim: 0.35, weight: 1.5 },
  rain:         { cloudCoverage: 0.8,  cloudDensityMul: 1.2, fogDensity: 0.3,  groundFog: 0.18, rain: 0.6, snow: 0, windStrength: 0.6, skyDim: 0.4, weight: 2.5 },
  heavyRain:    { cloudCoverage: 0.92, cloudDensityMul: 1.4, fogDensity: 0.4,  groundFog: 0.25, rain: 1.0, snow: 0, windStrength: 0.85, skyDim: 0.55, weight: 1.5 },
  thunderstorm: { cloudCoverage: 0.97, cloudDensityMul: 1.6, fogDensity: 0.45, groundFog: 0.2,  rain: 1.0, snow: 0, windStrength: 1.0, skyDim: 0.7, weight: 1.0, lightning: true },
  lightSnow:    { cloudCoverage: 0.7,  cloudDensityMul: 1.0, fogDensity: 0.35, groundFog: 0.3,  rain: 0, snow: 0.5, windStrength: 0.3, skyDim: 0.3, weight: 1.2 },
  heavySnow:    { cloudCoverage: 0.9,  cloudDensityMul: 1.2, fogDensity: 0.6,  groundFog: 0.5,  rain: 0, snow: 1.0, windStrength: 0.55, skyDim: 0.45, weight: 0.8 },
  windy:        { cloudCoverage: 0.4,  cloudDensityMul: 1.0, fogDensity: 0.12, groundFog: 0.06, rain: 0, snow: 0, windStrength: 1.3, skyDim: 0.08, weight: 2.0 },
};

const TYPE_KEYS = Object.keys(WEATHER_TYPES);

function pickWeighted(excludeKey) {
  const candidates = TYPE_KEYS.filter((k) => k !== excludeKey);
  const total = candidates.reduce((s, k) => s + WEATHER_TYPES[k].weight, 0);
  let r = Math.random() * total;
  for (const k of candidates) {
    r -= WEATHER_TYPES[k].weight;
    if (r <= 0) return k;
  }
  return candidates[0];
}

export class WeatherSystem {
  constructor(settings) {
    this.settings = settings;
    this.currentKey = "sunny";
    this.current = { ...WEATHER_TYPES.sunny };
    this.target = { ...WEATHER_TYPES.sunny };
    this.blend = 1.0;
    this.transitionDuration = 45; // seconds, slow & cinematic
    this.timeUntilChange = 70 + Math.random() * 60;
    this.lightningFlash = 0.0;
    this._lightningTimer = 4 + Math.random() * 6;

    if (settings.weatherLock && settings.weatherLock !== "auto") {
      const map = { clear: "sunny", cloudy: "cloudy", rain: "rain", storm: "thunderstorm", snow: "lightSnow", fog: "lightFog" };
      const forced = map[settings.weatherLock];
      if (forced && WEATHER_TYPES[forced]) {
        this.currentKey = forced;
        this.current = { ...WEATHER_TYPES[forced] };
        this.target = { ...WEATHER_TYPES[forced] };
        this.locked = true;
      }
    }

    // exposed, continuously blended params consumed by other systems
    this.cloudCoverage = this.current.cloudCoverage;
    this.cloudDensityMul = this.current.cloudDensityMul;
    this.fogDensity = this.current.fogDensity;
    this.groundFog = this.current.groundFog;
    this.rain = this.current.rain;
    this.snow = this.current.snow;
    this.windStrength = this.current.windStrength;
    this.skyDim = this.current.skyDim;
  }

  get label() {
    const map = {
      sunny: "Clear", cloudy: "Cloudy", overcast: "Overcast", lightFog: "Light Fog",
      heavyFog: "Heavy Fog", rain: "Rain", heavyRain: "Heavy Rain", thunderstorm: "Thunderstorm",
      lightSnow: "Light Snow", heavySnow: "Heavy Snow", windy: "Windy",
    };
    return map[this.currentKey] || "Clear";
  }

  update(dt) {
    if (!this.locked) {
      this.timeUntilChange -= dt;
      if (this.timeUntilChange <= 0) {
        const nextKey = pickWeighted(this.currentKey);
        this.target = { ...WEATHER_TYPES[nextKey] };
        this.pendingKey = nextKey;
        this.blend = 0;
        this.timeUntilChange = 90 + Math.random() * 90;
      }
    }

    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.transitionDuration);
      const s = this.blend * this.blend * (3 - 2 * this.blend); // smoothstep easing
      for (const key of ["cloudCoverage", "cloudDensityMul", "fogDensity", "groundFog", "rain", "snow", "windStrength", "skyDim"]) {
        this.current[key] = this.current[key] + (this.target[key] - this.current[key]) * s * 0.06 + (this.target[key] - this.current[key]) * (dt / this.transitionDuration);
        this[key] = this.current[key];
      }
      if (this.blend >= 1 && this.pendingKey) {
        this.currentKey = this.pendingKey;
        this.pendingKey = null;
      }
    }

    // Lightning flashes during thunderstorms
    if (this.currentKey === "thunderstorm" || this.pendingKey === "thunderstorm") {
      this._lightningTimer -= dt;
      if (this._lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this._lightningTimer = 3 + Math.random() * 9;
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.2);
  }
}
