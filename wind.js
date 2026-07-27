// wind.js
// A single shared wind field. Direction drifts slowly; strength is driven by
// the current weather (windy/storms push it much higher) plus gust noise.

import * as THREE from "three";

export class WindField {
  constructor() {
    this.direction = new THREE.Vector2(1, 0.3).normalize();
    this.baseAngle = Math.random() * Math.PI * 2;
    this.strength = 0.3;
    this.gust = 0;
    this._elapsed = 0;
  }

  update(dt, weather) {
    this._elapsed += dt;
    this.baseAngle += dt * 0.015;
    this.direction.set(Math.cos(this.baseAngle), Math.sin(this.baseAngle));

    const targetStrength = 0.15 + weather.windStrength * 0.9;
    this.strength += (targetStrength - this.strength) * Math.min(1, dt * 0.5);

    // layered gust noise for natural puffs of wind
    this.gust =
      Math.sin(this._elapsed * 0.9) * 0.5 +
      Math.sin(this._elapsed * 2.3 + 1.7) * 0.3 +
      Math.sin(this._elapsed * 5.1 + 4.2) * 0.2;
    this.gust = this.gust * 0.5 + 0.5; // 0..1
  }

  get effectiveStrength() {
    return this.strength * (0.6 + this.gust * 0.4);
  }
}
