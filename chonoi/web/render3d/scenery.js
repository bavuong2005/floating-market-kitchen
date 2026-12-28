import * as THREE from "../vendor/three.module.min.js";

// Repeated props share geometry, material and one draw per visible stretch of river.
export class DetailBatch {
  constructor(geometry, material, span = Infinity) {
    this.geometry = geometry;
    this.material = material;
    this.span = span;
    this.cells = new Map();
    this.obj = new THREE.Object3D();
  }

  place(x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    const key = Math.floor(x / this.span);
    if (!this.cells.has(key)) this.cells.set(key, []);
    const obj = this.obj;
    obj.position.set(x, y, z);
    obj.scale.set(sx, sy, sz);
    obj.rotation.set(rx, ry, rz, 'YXZ');
    obj.updateMatrix();
    this.cells.get(key).push([obj.matrix.clone(), new THREE.Color(color)]);
  }

  addTo(group, shadows = false) {
    for (const items of this.cells.values()) {
      const mesh = new THREE.InstancedMesh(this.geometry, this.material, items.length);
      items.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.cells.clear();
  }
}

// Curved leaf with a raised centre vein. Local origin is the stem, +Y points to the tip.
export function blade(bend = 0.48, curl = 0.12, fullness = 0.75, segments = 7) {
  const positions = [], colors = [], indices = [];
  for (let j = 0; j <= segments; j++) {
    const t = j / segments;
    const w = Math.pow(Math.max(0, Math.sin(Math.PI * t)), fullness) * (0.66 + t * 0.58);
    const b = bend * t * t;
    for (let k = -1; k <= 1; k++) {
      positions.push(w * k, t - curl * t * t * t, b - Math.abs(k) * w * 0.078);
      const shade = (0.23 + 0.85 * t) * (k === 0 ? 1.22 : k < 0 ? 0.92 : 0.78);
      colors.push(shade * (0.68 + 0.5 * t), shade, shade * (1.12 - 0.35 * t));
    }
    if (j < segments) {
      const a = j * 3;
      indices.push(a, a+1, a+3, a+1, a+4, a+3, a+1, a+2, a+4, a+2, a+5, a+4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Use for self-contained procedural groups only. GLB children and cached maps remain registry-owned.
export function disposeDetails(root) {
  const owned = new Set();
  root.traverse(obj => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) owned.add(obj.geometry);
    if (obj.material) owned.add(obj.material);
  });
  for (const resource of owned) resource.dispose();
  root.removeFromParent();
}

export function glowMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, a] of [[0, 1], [0.12, 0.8], [0.31, 0.42], [0.58, 0.12], [1, 0]]) {
    gradient.addColorStop(r, 'rgba(255,255,255,' + a + ')');
  }
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function glowMaterial(map, color, opacity) {
  return new THREE.MeshBasicMaterial({ map, color, opacity, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
}

