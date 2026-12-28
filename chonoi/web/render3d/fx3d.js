import * as THREE from "../vendor/three.module.min.js";

/**
 * Hệ thống hạt 3D bằng InstancedMesh (1 draw call duy nhất, giới hạn cứng <= 96 hạt).
 * Mọi cập nhật tính theo dt (giây) để nhất quán trên màn 30 / 60 / 120 Hz.
 */

const MAX_PARTICLES = 96;
const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

export class ParticleFX3D {
  constructor(scene) {
    this.items = [];
    const geo = new THREE.IcosahedronGeometry(0.14, 0);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Khởi tạo màu instance mặc định
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.mesh.setColorAt(i, tmpColor.setHex(0xffffff));
    }
    scene.add(this.mesh);
  }

  clear() {
    this.items.length = 0;
    this.mesh.count = 0;
  }

  spawn({ x, y, z, vx = 0, vy = 0, vz = 0, size = 1, color = 0xffffff, life = 0.6, kind = "bubble" }) {
    if (this.items.length >= MAX_PARTICLES) {
      if (kind === "bubble" || kind === "steam" || kind === "leaf") return;
      const idx = this.items.findIndex((p) => p.kind === "bubble" || p.kind === "steam" || p.kind === "leaf");
      if (idx < 0) return;
      this.items.splice(idx, 1);
    }
    this.items.push({
      x, y, z, vx, vy, vz,
      size,
      color,
      life,
      maxLife: Math.max(0.05, life),
      kind,
      rot: Math.random() * Math.PI * 2,
    });
  }

  burst(x, y, z, count, color, speed = 3.2, life = 0.45, kind = "sparkle", size = 0.85) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const elev = (Math.random() - 0.35) * 1.4;
      const spd = speed * (0.55 + Math.random() * 0.65);
      this.spawn({
        x, y, z,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.7 + Math.abs(elev) * 1.2,
        vz: (Math.random() - 0.5) * spd * 0.6,
        size: size * (0.7 + Math.random() * 0.5),
        color,
        life: life * (0.75 + Math.random() * 0.4),
        kind,
      });
    }
  }

  update(dt) {
    const step = Math.max(0, Math.min(dt, 0.05));
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= step;
      if (p.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;
      if (p.kind === "bubble") {
        p.vy += 0.9 * step;
        p.x += Math.sin(p.life * 8 + p.rot) * 0.35 * step;
        if (p.y >= 0) p.life = 0;
      } else if (p.kind === "steam") {
        p.size += 0.45 * step;
        p.vx *= Math.pow(0.5, step);
        p.vz *= Math.pow(0.5, step);
      } else if (p.kind === "splash") {
        p.vy -= 9.5 * step;
      } else if (p.kind === "coin") {
        p.vy -= 5.2 * step;
        p.vx *= Math.pow(0.45, step);
        p.vz *= Math.pow(0.45, step);
      } else if (p.kind === "sparkle") {
        p.vx *= Math.pow(0.18, step);
        p.vy *= Math.pow(0.18, step);
        p.vz *= Math.pow(0.18, step);
      }
      p.rot += (p.kind === "coin" ? 7.5 : 2.4) * step;
    }

    const n = this.items.length;
    this.mesh.count = n;
    for (let i = 0; i < n; i++) {
      const p = this.items[i];
      const frac = Math.max(0, p.life / p.maxLife);
      const popIn = Math.min(1, (1 - frac) * 7.5);
      const scale = p.size * (p.kind === "steam"
        ? (0.4 + (1 - frac) * 0.8) * frac
        : Math.min(1, frac * 1.8) * (0.55 + 0.45 * popIn));
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rot, p.rot * 0.7, 0);
      if (p.kind === "coin") {
        dummy.scale.set(scale * 1.2, scale * 1.2, scale * 0.32);
      } else {
        dummy.scale.set(
          scale * (p.kind === "leaf" ? 1.8 : 1),
          scale * (p.kind === "leaf" ? 0.35 : 1),
          scale
        );
      }
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      this.mesh.setColorAt(i, tmpColor.setHex(p.color));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
