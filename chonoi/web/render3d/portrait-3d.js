import { poseDock } from "./character-motion.js";
import * as THREE from "../vendor/three.module.min.js";
import { getFaceTexture } from "./painted-textures.js";
import { actorHeight } from './character-rig.js';

/**
 * 3D Live Portrait Bust cho khung hội thoại Bà Tư & Út Vy:
 * Dùng chính mô hình điêu khắc .glb, 3-point lighting ấm áp và đổi trực tiếp
 * Face Texture 512px theo biểu cảm ('neutral' | 'happy' | 'worried').
 */

const SIZE = 256;
const LINEAR_TO_SRGB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

export class PortraitRenderer3D {
  constructor(renderer, registry) {
    this.renderer = renderer;
    this.registry = registry;
    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    });
    this.pixels = new Uint8Array(SIZE * SIZE * 4);
    this.canvas = document.createElement("canvas");
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.ctx2d = this.canvas.getContext("2d");
    this.imgData = this.ctx2d.createImageData(SIZE, SIZE);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x224945);
    this.camera = new THREE.PerspectiveCamera(27, 1, 0.1, 20);
    this.camera.position.set(0.14, 1.24, 1.56);
    this.camera.lookAt(0, 1.15, 0);

    // 3-point portrait studio lighting ấm sáng chuẩn Petit Planet
    const hemi = new THREE.HemisphereLight(0xfff9ee, 0x5c7f7c, 1.55);
    const key = new THREE.DirectionalLight(0xfff0d6, 1.65);
    key.position.set(1.2, 2.0, 3.2);
    const fill = new THREE.DirectionalLight(0xbbeee6, 0.78);
    fill.position.set(-2.2, 1.2, 1.8);
    const rim = new THREE.DirectionalLight(0xffd78c, 0.85);
    rim.position.set(-1.5, 2.2, -2.0);
    this.scene.add(hemi, key, fill, rim);

    this.headshots = new Map();
    this.actors = { elder: null, vy: null };
    this._buildActors();
    this.unsubscribe = registry.onUpdate((id) => {
      if (id === "ba_tu" || id === "ut_vy_quan" || id === "*") this._buildActors();
    });
    this.lastRenderAt = 0;
  }

  _buildActors() {
    if (this.actors.elder) this.scene.remove(this.actors.elder);
    if (this.actors.vy) this.scene.remove(this.actors.vy);

    this.actors.elder = this.registry.create("ba_tu");
    this.actors.vy = this.registry.create("ut_vy_quan");
    this.actors.elder.rotation.y = 0.16;
    this.actors.vy.rotation.y = this.actors.vy.userData.parts?.marketRig ? -0.23 : this.actors.vy.userData.isExternal ? 0.04 : -0.20;

    // Clone riêng faceMaterial để đổi biểu cảm không ảnh hưởng bản trong thế giới game
    for (const actor of [this.actors.elder, this.actors.vy]) {
      const fm = actor.userData?.parts?.faceMesh;
      if (fm && fm.material) {
        fm.material = fm.material.clone();
      }
    }
    this.lastPose = null;
    this.headshots.clear();
    this.scene.add(this.actors.elder, this.actors.vy);
  }

  _applyExpression(actor, charKey, expr, time, speaking, reducedMotion) {
    const parts = actor.userData?.parts || {};
    if (parts.marketRig) {
      poseDock(parts, time, reducedMotion, { elder: charKey === "batu", expression: expr, speaking });
      return;
    }
    const head = parts.head;
    if (head) {
      const talkBob = speaking && !reducedMotion ? Math.sin(time * 15) * 0.045 : 0;
      const idleSway = reducedMotion ? 0 : Math.sin(time * 1.8) * 0.055;
      head.rotation.x = talkBob + (expr === "worried" ? 0.05 : 0);
      head.rotation.y = idleSway;
    }
    if (parts.hasSkinnedMesh) {
      if (parts.leftArm) parts.leftArm.rotation.z = 0.54;
      if (parts.rightArm) parts.rightArm.rotation.z = -0.54;
    }
    if (parts.faceMesh && parts.faceMesh.material) {
      const nextTex = getFaceTexture(charKey, expr);
      if (parts.faceMesh.material.map !== nextTex) {
        parts.faceMesh.material.map = nextTex;
        parts.faceMesh.material.needsUpdate = true;
      }
    }
  }

  headshot(id) {
    if (!this.registry.ready || !this.registry.hasGlb(id)) return null;
    if (this.headshots.has(id)) return this.headshots.get(id);
    const actor = this.registry.create(id);
    actor.rotation.y = .13;
    this.actors.elder.visible = this.actors.vy.visible = false;
    this.scene.add(actor);
    this.scene.background = null;
    const rig=actor.userData.parts?.rig;
    const height=rig ? actorHeight(actor) : actor.children[0].scale.y;
    const y = rig ? rig.sockets.portrait.getWorldPosition(new THREE.Vector3()).y : height * .746;
    this.camera.fov = height * 9.8;
    this.camera.position.set(0, y+.035, 3.56);
    this.camera.lookAt(0, y, 0);
    this.camera.updateProjectionMatrix();
    this._draw();
    const image = document.createElement('canvas');
    image.width = image.height = 144;
    image.getContext('2d').drawImage(this.canvas, 0, 0, image.width, image.height);
    this.scene.remove(actor);
    const mesh = actor.getObjectByName('MarketCharacter');
    if (mesh) {
      mesh.skeleton.dispose();
      if (actor.userData.parts.expression) mesh.material.dispose();
    }
    this.lastPose = null;
    this.headshots.set(id, image);
    return image;
  }

  render(isElder, expression = "neutral", time = 0, speaking = false, reducedMotion = false) {
    const pose = [isElder, expression, speaking, reducedMotion].join("/");
    const age = time - this.lastRenderAt;
    if (this.lastPose === pose && (reducedMotion || (age >= 0 && age < 1/30 - 1e-6))) return this.canvas;
    this.lastPose = pose;
    this.lastRenderAt = time;

    this.actors.elder.visible = !!isElder;
    this.actors.vy.visible = !isElder;
    const active = isElder ? this.actors.elder : this.actors.vy;
    const charKey = isElder ? "batu" : "vy";
    this.scene.background = null;
    // A long lens keeps the eyes in proportion. Allow extra room for the scarf.
    const paintedVy = !isElder && active.userData.isExternal;
    const marketRig = active.userData.parts?.marketRig;
    const rig=active.userData.parts?.rig;
    active.updateMatrixWorld(true);
    const focusY = rig ? rig.sockets.portrait.getWorldPosition(new THREE.Vector3()).y : marketRig ? 1.125 : paintedVy ? 1.11 : 1.147;
    this.camera.fov = marketRig ? (isElder ? 12.2 : 13.6) : paintedVy ? 13.8 : 15;
    this.camera.position.set(0.14, focusY + 0.04, paintedVy ? 3.54 : 3.44);
    this.camera.lookAt(0, focusY, 0);
    this.camera.updateProjectionMatrix();
    this._applyExpression(active, charKey, expression, time, speaking, reducedMotion);

    return this._draw();
  }

  _draw() {
    const prevTarget = this.renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();

    this.renderer.setRenderTarget(this.target);
    this.renderer.setClearColor(0, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(this.target, 0, 0, SIZE, SIZE, this.pixels);

    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(prevClearColor, prevClearAlpha);

    // Lật trục Y + chuyển Linear -> sRGB chuẩn màu sáng tươi
    const dst = this.imgData.data;
    for (let y = 0; y < SIZE; y++) {
      const srcRow = (SIZE - 1 - y) * SIZE * 4;
      const dstRow = y * SIZE * 4;
      for (let x = 0; x < SIZE * 4; x += 4) {
        dst[dstRow + x] = LINEAR_TO_SRGB[this.pixels[srcRow + x]];
        dst[dstRow + x + 1] = LINEAR_TO_SRGB[this.pixels[srcRow + x + 1]];
        dst[dstRow + x + 2] = LINEAR_TO_SRGB[this.pixels[srcRow + x + 2]];
        dst[dstRow + x + 3] = this.pixels[srcRow + x + 3];
      }
    }
    this.ctx2d.putImageData(this.imgData, 0, 0);
    return this.canvas;
  }

  dispose() {
    if (this.unsubscribe) this.unsubscribe();
    this.target.dispose();
  }
}
