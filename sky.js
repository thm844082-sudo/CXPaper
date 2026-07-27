// sky.js
// Procedural sky dome: physically-inspired gradient, sun & moon discs,
// twinkling stars that fade in with night, and multi-layer scrolling
// procedural clouds that shift color across the day/night cycle.

import * as THREE from "three";

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec3 vWorldPos;

  uniform vec3 sunDirection;
  uniform vec3 moonDirection;
  uniform vec3 zenithColor;
  uniform vec3 horizonColor;
  uniform vec3 groundColor;
  uniform vec3 sunColor;
  uniform vec3 moonGlowColor;
  uniform float starVisibility;
  uniform float time;
  uniform float cloudCoverage;
  uniform float cloudDensityMul;
  uniform vec3 cloudColorTop;
  uniform vec3 cloudColorBottom;
  uniform float windOffset;

  // hash + value noise for stars and clouds
  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }

  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += amp * noise2(p);
      p *= 2.02;
      amp *= 0.5;
    }
    return sum;
  }

  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = clamp(dir.y, -1.0, 1.0);

    // sky gradient: ground / horizon / zenith
    float horizonMix = smoothstep(-0.02, 0.35, h);
    vec3 sky = mix(horizonColor, zenithColor, horizonMix);
    float groundMix = smoothstep(0.02, -0.15, h);
    sky = mix(sky, groundColor, groundMix);

    // stars (only visible above horizon, faded in at night)
    if (starVisibility > 0.001 && h > 0.0) {
      vec2 starUv = dir.xz / (dir.y + 0.15) * 1.6;
      float sn = hash21(floor(starUv * 220.0));
      float twinkle = 0.6 + 0.4 * sin(time * 3.0 + sn * 62.0);
      float starMask = smoothstep(0.9925, 0.999, sn) * twinkle;
      sky += vec3(1.0, 0.98, 0.92) * starMask * starVisibility * smoothstep(0.0, 0.25, h);
    }

    // sun disc + glow
    float sunDot = dot(dir, sunDirection);
    float sunDisc = smoothstep(0.9994, 0.9998, sunDot);
    float sunGlow = pow(clamp(sunDot, 0.0, 1.0), 380.0) * 0.6 + pow(clamp(sunDot, 0.0, 1.0), 12.0) * 0.25;
    sky += sunColor * sunGlow;
    sky = mix(sky, sunColor * 1.4, sunDisc);

    // moon disc + soft glow
    float moonDot = dot(dir, moonDirection);
    float moonDisc = smoothstep(0.9990, 0.9997, moonDot);
    float moonGlow = pow(clamp(moonDot, 0.0, 1.0), 260.0) * 0.35;
    sky += moonGlowColor * moonGlow * starVisibility;
    sky = mix(sky, vec3(0.92, 0.93, 0.98), moonDisc * starVisibility);

    // procedural clouds projected onto a virtual plane above the camera
    if (h > -0.05) {
      float t = 2200.0 / max(h + 0.08, 0.08);
      vec2 cloudUv = dir.xz * t * 0.00065 + vec2(windOffset * 0.02, windOffset * 0.008);
      float base = fbm(cloudUv * 2.0);
      float detail = fbm(cloudUv * 5.3 + 11.0);
      float density = base * 0.7 + detail * 0.3;
      density = smoothstep(0.52 - cloudCoverage * 0.42, 0.85, density) * cloudDensityMul;
      density *= smoothstep(-0.05, 0.12, h);
      vec3 cloudCol = mix(cloudColorBottom, cloudColorTop, clamp(density + 0.25, 0.0, 1.0));
      // clouds lit by sun proximity (brighter/warmer near sun)
      float sunProx = pow(clamp(sunDot, 0.0, 1.0), 6.0);
      cloudCol += sunColor * sunProx * density * 0.5;
      sky = mix(sky, cloudCol, clamp(density, 0.0, 1.0));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export class ProceduralSky {
  constructor(settings) {
    this.settings = settings;
    const geometry = new THREE.SphereGeometry(4000, 32, 24);

    this.uniforms = {
      sunDirection: { value: new THREE.Vector3(0, 1, 0) },
      moonDirection: { value: new THREE.Vector3(0, -1, 0) },
      zenithColor: { value: new THREE.Color(0x2a5fb0) },
      horizonColor: { value: new THREE.Color(0xbfd8e8) },
      groundColor: { value: new THREE.Color(0x1b2430) },
      sunColor: { value: new THREE.Color(0xfff2d0) },
      moonGlowColor: { value: new THREE.Color(0x8fa5d8) },
      starVisibility: { value: 0.0 },
      time: { value: 0.0 },
      cloudCoverage: { value: 0.35 },
      cloudDensityMul: { value: 1.0 },
      cloudColorTop: { value: new THREE.Color(0xffffff) },
      cloudColorBottom: { value: new THREE.Color(0xaab6c8) },
      windOffset: { value: 0.0 },
    };

    const material = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  update(dt, elapsed, dayNight, weather, wind) {
    this.uniforms.time.value = elapsed;
    this.uniforms.sunDirection.value.copy(dayNight.sunDirection);
    this.uniforms.moonDirection.value.copy(dayNight.moonDirection);
    this.uniforms.zenithColor.value.copy(dayNight.zenithColor);
    this.uniforms.horizonColor.value.copy(dayNight.horizonColor);
    this.uniforms.groundColor.value.copy(dayNight.groundColor);
    this.uniforms.sunColor.value.copy(dayNight.sunDiscColor);
    this.uniforms.starVisibility.value = dayNight.starVisibility;
    this.uniforms.cloudCoverage.value = weather.cloudCoverage;
    this.uniforms.cloudDensityMul.value = weather.cloudDensityMul;
    this.uniforms.cloudColorTop.value.copy(dayNight.cloudColorTop);
    this.uniforms.cloudColorBottom.value.copy(dayNight.cloudColorBottom);
    this.uniforms.windOffset.value += dt * (0.6 + wind.strength * 1.4);
  }
}
