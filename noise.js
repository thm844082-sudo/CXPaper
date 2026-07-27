// noise.js
// Self-contained 2D/3D simplex-ish noise (Perlin-improved, classic implementation
// pattern by Stefan Gustavson / Ashima, adapted to plain JS, no external packages).
// Used on the CPU side for terrain heightfields and scatter placement.
// (Shader-side noise for GPU effects is written directly inline in the GLSL files.)

export class SimpleNoise {
  constructor(seed = 1337) {
    this.perm = new Uint8Array(512);
    this.p = new Uint8Array(256);
    let s = seed >>> 0;
    const rand = () => {
      // xorshift32
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return (s >>> 0) / 4294967296;
    };
    for (let i = 0; i < 256; i++) this.p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = this.p[i]; this.p[i] = this.p[j]; this.p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = this.p[i & 255];
  }

  static fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  static lerp(a, b, t) { return a + t * (b - a); }

  static grad(hash, x, y, z) {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : (h === 12 || h === 14 ? x : z);
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  noise3(x, y, z) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = SimpleNoise.fade(x), v = SimpleNoise.fade(y), w = SimpleNoise.fade(z);
    const p = this.perm;
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z;
    const B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;

    return SimpleNoise.lerp(
      SimpleNoise.lerp(
        SimpleNoise.lerp(SimpleNoise.grad(p[AA], x, y, z), SimpleNoise.grad(p[BA], x - 1, y, z), u),
        SimpleNoise.lerp(SimpleNoise.grad(p[AB], x, y - 1, z), SimpleNoise.grad(p[BB], x - 1, y - 1, z), u), v),
      SimpleNoise.lerp(
        SimpleNoise.lerp(SimpleNoise.grad(p[AA + 1], x, y, z - 1), SimpleNoise.grad(p[BA + 1], x - 1, y, z - 1), u),
        SimpleNoise.lerp(SimpleNoise.grad(p[AB + 1], x, y - 1, z - 1), SimpleNoise.grad(p[BB + 1], x - 1, y - 1, z - 1), u), v),
      w);
  }

  noise2(x, y) { return this.noise3(x, y, 0); }

  // Fractal Brownian Motion helper
  fbm2(x, y, octaves = 5, lacunarity = 2.0, gain = 0.5) {
    let sum = 0, amp = 0.5, freq = 1.0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise2(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}
