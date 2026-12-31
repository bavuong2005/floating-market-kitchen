import * as THREE from '../vendor/three.module.min.js';
import { Pass, FullScreenQuad } from '../vendor/postprocessing/Pass.js';

// Fade between distant cameras without rendering two worlds on every frame.
// Capture the last post-bloom image directly on the GPU at the cut. Blend
// before tone mapping, leaving the 2D canvas sharp and immediately clickable.
export class SceneDissolve extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.duration = .21;
    this.elapsed = this.duration;
    this.quad = new FullScreenQuad(new THREE.MeshBasicMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }));
  }

  reset() {
    this.last = null;
    this.shot = null;
    this.elapsed = this.duration;
  }

  prepare(renderer, shot, dt, reduced) {
    // RAF's frame timestamp may slightly precede a performance.now() sampled
    // while scheduling its first callback. It must not start a fade before
    // an outgoing frame has ever been captured.
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (reduced) this.reset();
    if (this.last && this.shot !== shot) {
      const { width, height } = this.last.image;
      const scale = Math.min(1, 1080/Math.max(width,height));
      this.still ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
      this.still.setSize(Math.max(1, Math.round(width*scale)), Math.max(1, Math.round(height*scale)));
      const prior = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(this.still);
        this.quad.material.map = this.last;
        this.quad.material.opacity = 1;
        this.quad.render(renderer);
      } finally {
        renderer.setRenderTarget(prior);
      }
      this.elapsed = 0;
    }
    this.elapsed = Math.min(this.duration, this.elapsed + delta);
    this.shot = shot;
  }

  render(renderer, writeBuffer, readBuffer) {
    this.last = readBuffer.texture;
    if (!this.still || !Number.isFinite(this.elapsed) || this.elapsed < 0 || this.elapsed >= this.duration) return;
    const clear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(readBuffer);
      this.quad.material.map = this.still.texture;
      this.quad.material.opacity = 1-THREE.MathUtils.smoothstep(this.elapsed, 0, this.duration);
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = clear;
    }
  }

  dispose() {
    this.still?.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}
