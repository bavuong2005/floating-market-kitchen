import * as THREE from "../vendor/three.module.min.js";

/**
 * Hệ thống hạt 3D bằng InstancedMesh (1 draw call duy nhất, giới hạn cứng <= 96 hạt).
 * Mọi cập nhật tính theo dt (giây) để nhất quán trên màn 30 / 60 / 120 Hz.
 */

const MAX_PARTICLES = 96;
const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

const KIND = { sparkle: 0, bubble: 1, steam: 2, coin: 3, splash: 4, leaf: 5 };

// Camera-facing quads share one program. Soft edges also keep the little
// glints and bubbles legible when the camera gets close to the actors.
function particleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec2 effect;
      varying vec2 vPoint, vEffect;
      varying vec3 vTint;
      void main() {
        vTint = instanceColor;
        vEffect = effect;
        vPoint = uv*2.-1.;
        vec4 pivot = modelViewMatrix * instanceMatrix[3];
        pivot.xy += (instanceMatrix * vec4(position,0.)).xy;
        gl_Position = projectionMatrix * pivot;
      }`,
    fragmentShader: `
      varying vec2 vPoint, vEffect;
      varying vec3 vTint;
      void main() {
        float k = vEffect.x;
        vec2 p = vPoint;
        float d = length(p);
        float aa = clamp(fwidth(d)*.5,.014,.25);
        float a = 1.-smoothstep(.82-aa,.82+aa,d);
        vec3 col = vTint;
        if (k < .5) {
          vec2 arms = sqrt(abs(p)*vec2(1.34,1.));
          float star = 1.-smoothstep(.89-aa, .89+aa, arms.x+arms.y);
          a = min(1.,star+.38*exp(-6.*d*d));
          col *= 1.25+.52*star;
        } else if (k < 1.5) {
          float shine = 1.-smoothstep(.09,.23,length(p-vec2(-.32,.39)));
          a *= .1+.61*smoothstep(.55-aa,.79,d)+shine;
          col += shine*.65;
        } else if (k < 2.5) {
          a = .48*exp(-3.6*d*d)*(1.-smoothstep(.76,1.,d));
        } else if (k < 3.5) {
          float rim = smoothstep(.49-aa,.6+aa,d);
          float cut = 1.-smoothstep(.22-aa,.22+aa,abs(p.x)+abs(p.y));
          col *= (1.-.66*cut) * (1.18+.21*p.y+rim*(.52*p.y-.24));
        } else if (k < 4.5) {
          float drop = length(vec2(p.x*(1.3+.6*p.y),p.y));
          a = (1.-smoothstep(.78-aa,.78+aa,drop))*(.68+.25*p.y);
        } else {
          a = 1.-smoothstep(.9-aa,.9+aa,length(p)+.3*abs(p.y));
          col *= .83+.32*smoothstep(-aa,aa,p.y);
        }
        gl_FragColor = vec4(col,clamp(a*vEffect.y,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export class ParticleFX3D {
  constructor(scene) {
    this.items = [];
    const geo = new THREE.PlaneGeometry(.32, .32);
    this.effects = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES*2), 2);
    this.effects.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('effect',this.effects);
    this.mesh = new THREE.InstancedMesh(geo, particleMaterial(), MAX_PARTICLES);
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

  update(dt, reducedMotion = false) {
    if (reducedMotion) return this.clear();
    if (!this.items.length && !this.mesh.count) return;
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
      this.effects.setXY(i, KIND[p.kind] ?? 0, Math.min(.95,frac*3));
      dummy.rotation.set(0, 0, p.kind === 'coin' ? .12 : p.kind === 'bubble' ? 0 : p.rot);
      if (p.kind === 'coin') {
        dummy.scale.set(scale*(.19 + Math.abs(Math.cos(p.rot))),scale*1.14,1);
      } else if (p.kind === 'steam') {
        dummy.scale.set(scale*1.7,scale*2.2,1);
      } else if (p.kind === 'leaf') {
        dummy.scale.set(scale*1.8,scale*.63,1);
      } else {
        dummy.scale.set(scale,scale,1);
      }
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      this.mesh.setColorAt(i, tmpColor.setHex(p.color));
    }
    this.effects.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
