// settings.js
// Detects rough GPU capability and produces a tiered quality profile.
// Tiers: low, medium, high, ultra. Also exposes URL/property overrides
// so Wallpaper Engine / Lively users (or ?quality=low in a browser) can force a tier.

function readWallpaperProperty(name, fallback) {
  // Wallpaper Engine injects a global `window.wallpaperPropertyListener` at runtime.
  // We also support plain URL params for browser/GitHub Pages testing.
  try {
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get(name);
    if (fromUrl) return fromUrl;
  } catch (e) { /* ignore */ }
  return fallback;
}

function detectGpuTier(renderer) {
  const gl = renderer.getContext();
  let rendererString = "unknown";
  try {
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (dbg) rendererString = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || rendererString;
  } catch (e) { /* ignore, some browsers block this */ }

  const str = String(rendererString).toLowerCase();
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
  const dpr = window.devicePixelRatio || 1;
  const cores = navigator.hardwareConcurrency || 4;

  let score = 0;

  // Heuristics: integrated / mobile / software renderers score low.
  if (/(intel|mesa|llvmpipe|swiftshader|software|apple gpu|adreno 3|adreno 4|mali-4|mali-t)/.test(str)) score -= 2;
  if (/(nvidia|geforce|rtx|gtx|radeon|amd|apple m[1-9]|adreno 6|adreno 7|mali-g7|mali-g9)/.test(str)) score += 2;
  if (maxTextureSize >= 16384) score += 1;
  if (cores >= 8) score += 1;
  if (cores <= 2) score -= 1;
  if (dpr > 2) score -= 1; // very high-density displays are expensive to fill

  if (score <= -2) return "low";
  if (score <= 0) return "medium";
  if (score <= 2) return "high";
  return "ultra";
}

const TIER_PROFILES = {
  low: {
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    shadowsEnabled: false,
    terrainSegments: 96,
    grassInstances: 3000,
    treeInstances: 220,
    flowerInstances: 400,
    dustCount: 250,
    fireflyCount: 60,
    rainCount: 900,
    snowCount: 700,
    leafCount: 60,
    butterflyCount: 4,
    birdCount: 4,
    cloudLayers: 1,
    bloomEnabled: false,
    volumetricFogLayers: 2,
    filmGrain: true,
    chromaticAberration: false,
    waterResolution: 64,
    starCount: 1200,
  },
  medium: {
    pixelRatioCap: 1.25,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    terrainSegments: 160,
    grassInstances: 9000,
    treeInstances: 420,
    flowerInstances: 900,
    dustCount: 600,
    fireflyCount: 140,
    rainCount: 2200,
    snowCount: 1600,
    leafCount: 140,
    butterflyCount: 8,
    birdCount: 8,
    cloudLayers: 2,
    bloomEnabled: true,
    volumetricFogLayers: 4,
    filmGrain: true,
    chromaticAberration: true,
    waterResolution: 128,
    starCount: 2600,
  },
  high: {
    pixelRatioCap: 1.6,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    terrainSegments: 240,
    grassInstances: 18000,
    treeInstances: 650,
    flowerInstances: 1600,
    dustCount: 1100,
    fireflyCount: 260,
    rainCount: 4200,
    snowCount: 3000,
    leafCount: 260,
    butterflyCount: 14,
    birdCount: 12,
    cloudLayers: 3,
    bloomEnabled: true,
    volumetricFogLayers: 6,
    filmGrain: true,
    chromaticAberration: true,
    waterResolution: 256,
    starCount: 4200,
  },
  ultra: {
    pixelRatioCap: 2.0,
    shadowMapSize: 4096,
    shadowsEnabled: true,
    terrainSegments: 320,
    grassInstances: 32000,
    treeInstances: 900,
    flowerInstances: 2600,
    dustCount: 1800,
    fireflyCount: 420,
    rainCount: 7000,
    snowCount: 5000,
    leafCount: 420,
    butterflyCount: 20,
    birdCount: 16,
    cloudLayers: 4,
    bloomEnabled: true,
    volumetricFogLayers: 8,
    filmGrain: true,
    chromaticAberration: true,
    waterResolution: 512,
    starCount: 6000,
  },
};

export function createSettings(renderer) {
  const forced = readWallpaperProperty("quality", "auto");
  const tier = (forced !== "auto" && TIER_PROFILES[forced]) ? forced : detectGpuTier(renderer);
  const profile = { tier, ...TIER_PROFILES[tier] };

  const timeSpeedMinutes = parseFloat(readWallpaperProperty("timeSpeed", "6")) || 6;
  const weatherLock = readWallpaperProperty("weatherLock", "auto");
  const parallax = readWallpaperProperty("parallax", "true") !== "false";

  profile.dayLengthSeconds = Math.max(30, timeSpeedMinutes * 60);
  profile.weatherLock = weatherLock;
  profile.parallaxEnabled = parallax;

  return profile;
}

export function applyRendererQuality(renderer, settings) {
  const dpr = Math.min(window.devicePixelRatio || 1, settings.pixelRatioCap);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = settings.shadowsEnabled;
  if (settings.shadowsEnabled) {
    renderer.shadowMap.type = 2; // THREE.PCFSoftShadowMap constant value
  }
}
