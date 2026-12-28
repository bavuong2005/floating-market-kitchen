import * as THREE from "../vendor/three.module.min.js";
import { EffectComposer } from "../vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../vendor/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "../vendor/postprocessing/OutputPass.js";
import { AssetRegistry } from "./asset-registry.js";
import { RiverScene3D } from "./river-scene.js";
import { QuanScene3D } from "./quan-scene.js";
import { ThumbnailBaker3D } from "./thumbnail-baker.js";
import { PortraitRenderer3D } from "./portrait-3d.js";
import { createPastelEnvMap } from "./lighting.js";
import { makeFocusPass } from "./river-focus.js";

/**
 * Bộ điều phối Full-3D chuẩn Petit Planet cho Quán Ăn Chợ Nổi:
 * - Khởi tạo 1 WebGLRenderer duy nhất dùng chung cho cảnh Sông, cảnh Quán, Thumbnail Baker và Chân dung 3D.
 * - Hỗ trợ Post-Processing Soft Bloom (EffectComposer + UnrealBloomPass + OutputPass + MSAA) trên preset "high" (3D Cao),
 *   và render trực tiếp siêu nhẹ trên "low" (3D Nhẹ).
 * - Gắn API projectSim / camera peek-orbit / metrics GPU.
 */

export function createWorld3D(canvas, opts = {}) {
  let quality = opts.quality === "low" ? "low" : "high";
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality === "high",
      powerPreference: "high-performance",
      alpha: false,
    });
  } catch (err) {
    return { supported: false, error: String(err) };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.00;
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const registry = new AssetRegistry();
  const riverEnvRT = createPastelEnvMap(renderer, false);
  const quanEnvRT = createPastelEnvMap(renderer, true);
  const river = new RiverScene3D(registry, quality === "high");
  const quan = new QuanScene3D(registry, quality === "high");
  river.scene.environment = riverEnvRT.texture;
  quan.scene.environment = quanEnvRT.texture;
  const thumbnails = new ThumbnailBaker3D(renderer, registry);
  const portrait = new PortraitRenderer3D(renderer, registry);
  portrait.scene.environment = riverEnvRT.texture;

  let width = 1280;
  let height = 720;
  let activeKind = "river";
  let lastSceneCalls = 0;
  let lastSceneTriangles = 0;

  // Hậu kỳ Soft Bloom (ánh nắng mặt nước, đèn lồng, đom đóm lung linh kiểu Petit Planet!)
  const composerRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  });
  const composer = new EffectComposer(renderer, composerRT);
  const renderPass = new RenderPass(river.scene, river.camera);
  const origRenderPass = renderPass.render.bind(renderPass);
  renderPass.render = (r, wb, rb, dt, ma) => {
    origRenderPass(r, wb, rb, dt, ma);
    lastSceneCalls = r.info.render.calls;
    lastSceneTriangles = r.info.render.triangles;
  };
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.55, 0.88);
  const outputPass = new OutputPass();
  const focusPass = makeFocusPass(composer);
  composer.addPass(renderPass);
  composer.addPass(focusPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  function applyPixelRatio() {
    const cap = quality === "high" ? 2 : 1;
    // The half-float MSAA targets and bloom pyramid grow with physical pixels.
    // Keep UI text at native resolution and limit only the 3D drawing buffer.
    const pixelBudget = quality === "high" ? 3_200_000 : 1_600_000;
    const pr = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(pixelBudget / (width * height)));
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
    river.viewHeight = height * pr;
  }

  function resize(w, h) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    applyPixelRatio();
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloomPass.resolution.set(width, height);
    const aspect = width / height;
    river.camera.aspect = aspect;
    river.camera.updateProjectionMatrix();
    quan.camera.aspect = aspect;
    quan.camera.updateProjectionMatrix();
  }

  function setQuality(nextQuality) {
    quality = nextQuality === "low" ? "low" : "high";
    const isHigh = quality === "high";
    renderer.shadowMap.enabled = isHigh;
    river.setQuality(isHigh);
    quan.setQuality(isHigh);
    applyPixelRatio();
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
  }

  function renderWithPipeline(scene, camera, isNight) {
    if (scene === river.scene) river.renderReflection(renderer);
    if (quality === "high") {
      renderPass.scene = scene;
      renderPass.camera = camera;
      // Ban đêm (Quán) tăng nhẹ bloom cho đèn lồng & đom đóm; ban ngày dịu nhẹ giữ sắc pastel trong trẻo
      const story = !isNight && river.storyGroup.visible;
      focusPass.prepare(camera, story ? camera.position.z + 2 : 0, isNight, width, height);
      bloomPass.strength = isNight ? 0.36 : story ? 0.29 : 0.17;
      bloomPass.radius = isNight ? 0.62 : 0.50;
      bloomPass.threshold = isNight ? 0.82 : 0.90;
      composer.render();
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      lastSceneCalls = renderer.info.render.calls;
      lastSceneTriangles = renderer.info.render.triangles;
    }
  }

  function handleEvents(phase, events, snap, reducedMotion) {
    if (phase === "quan") quan.handleEvents(events, snap, reducedMotion);
    else river.handleEvents(events, snap, reducedMotion);
  }

  function clearDynamic() {
    river.clearDynamic();
    quan.clearDynamic();
  }

  function renderShowcase(mode, dt, reducedMotion) {
    activeKind = "river";
    river.updateShowcase(dt, mode, reducedMotion);
    renderWithPipeline(river.scene, river.camera, false);
  }

  function renderGameplay(phase, snap, dt, optsState) {
    if (phase === "quan") {
      activeKind = "quan";
      quan.update(snap, dt, optsState);
      renderWithPipeline(quan.scene, quan.camera, true);
    } else {
      activeKind = "river";
      river.update(snap, dt, optsState);
      renderWithPipeline(river.scene, river.camera, false);
    }
  }

  function projectSim(phase, a, b, offsetY = 0) {
    if (phase === "quan") return quan.projectSim(a, b, width, height, offsetY);
    return river.projectSim(a, b, width, height, offsetY);
  }

  function adjustZoom(delta) {
    if (activeKind === "quan") quan.adjustZoom(delta);
    else river.adjustZoom(delta);
  }

  function setPeekDrag(active, dx, dy) {
    if (activeKind === "quan") quan.setPeekDrag(active, dx, dy);
  }

  function snapCameraBack() {
    quan.snapCameraBack();
  }

  function resetCamera() {
    river.resetCamera();
    quan.resetCamera();
  }

  function getThumbnail(assetId) {
    return thumbnails.get(assetId);
  }

  function getPortrait(isElder, expression, time, speaking, reducedMotion) {
    return portrait.render(isElder, expression, time, speaking, reducedMotion);
  }

  function getMetrics() {
    return {
      quality,
      calls: lastSceneCalls || renderer.info.render.calls,
      triangles: lastSceneTriangles || renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
    };
  }

  function dispose() {
    composer.dispose();
    focusPass.dispose();
    bloomPass.dispose();
    outputPass.dispose();
    riverEnvRT.dispose();
    quanEnvRT.dispose();
    river.dispose();
    quan.dispose();
    thumbnails.dispose();
    portrait.dispose();
    renderer.dispose();
  }

  return {
    supported: true,
    registry,
    get quality() { return quality; },
    resize,
    setQuality,
    handleEvents,
    clearDynamic,
    renderShowcase,
    renderGameplay,
    projectSim,
    projectQuanFaces: () => quan.projectFaces(width, height),
    adjustZoom,
    setPeekDrag,
    snapCameraBack,
    resetCamera,
    getThumbnail,
    getPortrait,
    getMetrics,
    dispose,
  };
}
