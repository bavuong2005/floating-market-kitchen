import * as THREE from "../vendor/three.module.min.js";

/**
 * 3D Thumbnail Baker:
 * Chụp ảnh icon nền trong suốt góc 3/4 trực tiếp từ chính model 3D trong AssetRegistry
 * (7 món ăn + 6 nguyên liệu) dùng chung WebGLRenderer chính qua WebGLRenderTarget.
 */

export const THUMBNAIL_IDS = [
  // 6 nguyên liệu
  "ca_loc", "ca_linh", "ca_keo", "bong_dien_dien", "bong_sung", "keo_neo",
  // 7 món ăn
  "ca_loc_nuong_trui", "goi_bong_sung", "lau_ca_linh_dien_dien",
  "canh_chua_ca_loc", "ca_keo_nuong", "lau_mam", "chao_trang",
];

const SIZE = 128;
const LINEAR_TO_SRGB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

export class ThumbnailBaker3D {
  constructor(renderer, registry) {
    this.renderer = renderer;
    this.registry = registry;
    this.cache = new Map();
    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    this.pixels = new Uint8Array(SIZE * SIZE * 4);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);

    const hemi = new THREE.HemisphereLight(0xfff9ee, 0x5c6d74, 1.85);
    const key = new THREE.DirectionalLight(0xfff0d4, 2.05);
    key.position.set(2.5, 4.2, 3.6);
    const rim = new THREE.DirectionalLight(0xa8e8f0, 0.85);
    rim.position.set(-2.5, 1.5, -2.5);
    this.scene.add(hemi, key, rim);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    this.unsubscribe = registry.onUpdate((assetId) => {
      if (assetId === "*") this.cache.clear();
      else this.cache.delete(assetId);
    });
  }

  bakeOne(assetId) {
    while (this.pivot.children.length) this.pivot.remove(this.pivot.children[0]);
    const mesh = this.registry.create(assetId);
    // Căn chỉnh góc chụp đẹp theo từng nhóm (cá nghiêng nhẹ khoe thân, món ăn nhìn 3/4 trên xuống)
    const isFish = assetId === "ca_loc" || assetId === "ca_linh" || assetId === "ca_keo";
    const isPlant = assetId === "bong_dien_dien" || assetId === "bong_sung" || assetId === "keo_neo";
    if (isFish) {
      mesh.rotation.set(0.12, -0.35, 0.14);
    } else if (isPlant) {
      mesh.rotation.set(0.18, 0.55, 0);
    } else {
      mesh.rotation.set(0.28, 0.55, 0);
    }
    this.pivot.add(mesh);

    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    mesh.position.sub(center);

    const radius = Math.max(size.length() * 0.5, 0.25);
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * 1.05;
    if (isFish) {
      this.camera.position.set(0, dist * 0.18, dist * 0.98);
    } else {
      this.camera.position.set(0, dist * 0.62, dist * 0.78);
    }
    this.camera.lookAt(0, 0, 0);

    const prevTarget = this.renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();

    this.renderer.setRenderTarget(this.target);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(this.target, 0, 0, SIZE, SIZE, this.pixels);

    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(prevClearColor, prevClearAlpha);

    // Lật trục Y + chuyển Linear -> sRGB chuẩn màu cho icon giỏ đồ & món ăn
    const out = document.createElement("canvas");
    out.width = SIZE;
    out.height = SIZE;
    const ctx2d = out.getContext("2d");
    const imgData = ctx2d.createImageData(SIZE, SIZE);
    const dst = imgData.data;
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
    ctx2d.putImageData(imgData, 0, 0);
    // Trim the transparent space left by a model's bounding sphere. Hidden rig
    // parts such as the fish warning marker can otherwise dwarf a small icon.
    let left = SIZE, top = SIZE, right = -1, bottom = -1;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (dst[(y * SIZE + x) * 4 + 3] < 80) continue;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    if (right < left) return;
    const icon = document.createElement("canvas");
    icon.width = icon.height = SIZE;
    const crop = Math.max(right - left, bottom - top) + 5;
    icon.getContext("2d").drawImage(out, (left + right + 1 - crop) / 2, (top + bottom + 1 - crop) / 2,
      crop, crop, 0, 0, SIZE, SIZE);
    this.cache.set(assetId, icon);
  }

  get(assetId) {
    // Reading pixels synchronizes CPU and GPU. Avoid all 13 readbacks on
    // the title screen, and never bake two versions of the same ingredient.
    if (!this.cache.has(assetId) && THUMBNAIL_IDS.includes(assetId)) this.bakeOne(assetId);
    return this.cache.get(assetId) || null;
  }

  dispose() {
    if (this.unsubscribe) this.unsubscribe();
    this.target.dispose();
  }
}
