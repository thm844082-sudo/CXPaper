// terrain.js
// Builds the ground mesh: large-scale mountains via layered fbm noise,
// a carved lake basin, a winding dirt/gravel road, and exposes a height
// query + "keep-out" mask so vegetation/particles avoid water and road.

import * as THREE from "three";
import { SimpleNoise } from "./noise.js";

export const WORLD_SIZE = 900;
export const LAKE_CENTER = new THREE.Vector2(-140, 60);
export const LAKE_RADIUS = 95;

const noise = new SimpleNoise(9137);

// Road path: a hand-authored spline of control points across the world,
// used both for the visible road mesh and as a keep-out zone for scatter.
export const ROAD_POINTS = [
  new THREE.Vector2(-420, -380),
  new THREE.Vector2(-260, -230),
  new THREE.Vector2(-90, -160),
  new THREE.Vector2(60, -40),
  new THREE.Vector2(120, 90),
  new THREE.Vector2(180, 230),
  new THREE.Vector2(300, 380),
];
const roadCurve = new THREE.CatmullRomCurve3(
  ROAD_POINTS.map((p) => new THREE.Vector3(p.x, 0, p.y))
);

function distanceToRoad(x, z, samples = 40) {
  let minDist = Infinity;
  for (let i = 0; i <= samples; i++) {
    const p = roadCurve.getPoint(i / samples);
    const dx = p.x - x, dz = p.z - z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function distanceToLake(x, z) {
  const dx = x - LAKE_CENTER.x, dz = z - LAKE_CENTER.y;
  return Math.sqrt(dx * dx + dz * dz) - LAKE_RADIUS;
}

// Base heightfield function shared by terrain mesh generation and scatter queries.
export function terrainHeight(x, z) {
  const nx = x * 0.0028, nz = z * 0.0028;
  let mountains = noise.fbm2(nx, nz, 5, 2.05, 0.52);
  mountains = Math.pow(Math.max(mountains + 0.5, 0.0001), 1.7) * 90;

  const hills = noise.fbm2(x * 0.01 + 50, z * 0.01 + 50, 4, 2.0, 0.5) * 8;
  const micro = noise.fbm2(x * 0.06, z * 0.06, 2, 2.0, 0.5) * 1.2;

  let h = mountains * 0.6 + hills + micro;

  // Push mountains higher toward the world edges, keep a broad valley in the middle
  const distFromCenter = Math.sqrt(x * x + z * z);
  const edgeBoost = THREE.MathUtils.smoothstep(distFromCenter, 220, 700) * 140;
  h += edgeBoost;

  // Carve the lake basin down to a flat waterbed
  const lakeD = distanceToLake(x, z);
  if (lakeD < 40) {
    const basin = THREE.MathUtils.smoothstep(lakeD, 40, -20);
    h = THREE.MathUtils.lerp(h, -3.2, basin);
  }

  // Flatten a corridor around the road
  const roadD = distanceToRoad(x, z);
  if (roadD < 16) {
    const flatten = THREE.MathUtils.smoothstep(roadD, 16, 2);
    const roadHeight = h; // road follows terrain but smoothed
    h = THREE.MathUtils.lerp(h, roadHeight * 0.3 + 2, flatten * 0.7);
  }

  return h;
}

export function isKeepOut(x, z) {
  if (distanceToLake(x, z) < 6) return true;
  if (distanceToRoad(x, z) < 7) return true;
  return false;
}

export function buildTerrain(segments) {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grassColorLow = new THREE.Color(0x3d5a34);
  const grassColorHigh = new THREE.Color(0x6b7a52);
  const rockColor = new THREE.Color(0x6a6459);
  const snowColor = new THREE.Color(0xf3f6fa);
  const sandColor = new THREE.Color(0x9c8a63);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);

    const lakeD = distanceToLake(x, z);
    const c = new THREE.Color();
    if (lakeD < 4) {
      c.copy(sandColor);
    } else if (h > 62) {
      const snowMix = THREE.MathUtils.smoothstep(h, 62, 95);
      c.copy(rockColor).lerp(snowColor, snowMix);
    } else if (h > 30) {
      c.copy(grassColorHigh).lerp(rockColor, THREE.MathUtils.smoothstep(h, 30, 62));
    } else {
      const slopeNoise = noise.fbm2(x * 0.05, z * 0.05, 3, 2, 0.5);
      c.copy(grassColorLow).lerp(grassColorHigh, (slopeNoise + 1) * 0.5);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = "terrain";

  // --- Road mesh: a ribbon following the spline, laid slightly above terrain ---
  const roadSegments = 200;
  const roadWidth = 6.5;
  const roadPositions = [];
  const roadUvs = [];
  const roadIndices = [];
  for (let i = 0; i <= roadSegments; i++) {
    const u = i / roadSegments;
    const p = roadCurve.getPoint(u);
    const tangent = roadCurve.getTangent(u);
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const y = terrainHeight(p.x, p.z) + 0.12;
    const left = new THREE.Vector3(p.x - normal.x * roadWidth, y, p.z - normal.z * roadWidth);
    const right = new THREE.Vector3(p.x + normal.x * roadWidth, y, p.z + normal.z * roadWidth);
    roadPositions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    roadUvs.push(0, u * 40, 1, u * 40);
    if (i < roadSegments) {
      const a = i * 2, b = i * 2 + 1, c2 = i * 2 + 2, d = i * 2 + 3;
      roadIndices.push(a, c2, b, b, c2, d);
    }
  }
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute("position", new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeometry.setIndex(roadIndices);
  roadGeometry.computeVertexNormals();
  const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x5b5346, roughness: 1.0 });
  const roadMesh = new THREE.Mesh(roadGeometry, roadMaterial);
  roadMesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(mesh, roadMesh);
  group.name = "terrainGroup";
  return group;
}
