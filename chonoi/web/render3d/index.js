import * as THREE from "../vendor/three.module.min.js";
import { EffectComposer } from "../vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../vendor/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "../vendor/postprocessing/OutputPass.js";
import { AssetRegistry } from "./asset-registry.js";
import { RiverScene3D } from "./river-scene.js?v=2";
import { QuanScene3D } from "./quan-scene.js";
import { ThumbnailBaker3D } from "./thumbnail-baker.js";
import { PortraitRenderer3D } from "./portrait-3d.js";
import { createPastelEnvMap } from "./lighting.js";
import { makeFocusPass } from "./river-focus.js";
import { SceneDissolve } from "./scene-dissolve.js";

/**
 * Bộ điều phối Full-3D chuẩn Petit Planet cho Quán Ăn Chợ Nổi:
 * - Khởi tạo 1 WebGLRenderer duy nhất dùng chung cho cảnh Sông, cảnh Quán, Thumbnail Baker và Chân dung 3D.
 * - Hỗ trợ Post-Processing Soft Bloom (EffectComposer + UnrealBloomPass + OutputPass + MSAA) trên preset "high" (3D Cao),
 *   và render trực tiếp siêu nhẹ trên "low" (3D Nhẹ).
 * - Gắn API projectSim / camera peek-orbit / metrics GPU.
 */

export async function createWorld3D(canvas, opts = {}) {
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
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Let requests overlap the environment maps. Construct each scene only
  // once, after we know exactly which entries need a procedural fallback.
  const registry = new AssetRegistry(opts.onProgress);
  const riverEnvRT = createPastelEnvMap(renderer, false);
  const quanEnvRT = createPastelEnvMap(renderer, true);
  await registry.readyPromise;
  const river = new RiverScene3D(registry, quality === "high");
  const quan = new QuanScene3D(registry, quality === "high");
  // Tắt PMREM PBR mềm trên cảnh chính để Hard Cel-Shading tách mảng sáng–tối dứt khoát chuẩn hoạt hình!
  river.scene.environment = null;
  quan.scene.environment = null;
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
  const dissolve = new SceneDissolve();
  composer.addPass(renderPass);
  composer.addPass(focusPass);
  composer.addPass(bloomPass);
  composer.addPass(dissolve);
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
    dissolve.reset();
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
    dissolve.reset();
    quality = nextQuality === "low" ? "low" : "high";
    const isHigh = quality === "high";
    renderer.shadowMap.enabled = isHigh;
    river.setQuality(isHigh);
    quan.setQuality(isHigh);
    applyPixelRatio();
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
  }

  function renderWithPipeline(scene, camera, isNight, shot, dt, reducedMotion) {
    if (scene === river.scene) river.renderReflection(renderer);
    if (quality === "high") {
      renderPass.scene = scene;
      renderPass.camera = camera;
      // Hậu kỳ gọn sắc nét chuẩn Ghibli: giữ mảng màu cel-shading trong trẻo, chỉ bloom nhẹ đèn lồng & nắng gắt
      const story = !isNight && river.storyGroup.visible;
      const focus = isNight ? quan.focusDistance : story ? camera.position.z + 2 : 0;
      focusPass.prepare(camera, focus, isNight, width, height);
      bloomPass.strength = isNight ? 0.18 : story ? 0.08 : 0.06;
      bloomPass.radius = isNight ? 0.38 : 0.28;
      bloomPass.threshold = isNight ? 0.90 : 0.98;
      dissolve.prepare(renderer, shot, dt, reducedMotion);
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

  function renderShowcase(mode, dt, reducedMotion, story) {
    if (activeKind === 'quan') quan.students.clear();
    activeKind = "river";
    river.updateShowcase(dt, mode, reducedMotion, story, width, height);
    const shot = mode === 'album' ? 'album/'+story.album.index : mode;
    renderWithPipeline(river.scene, river.camera, false, shot, dt, reducedMotion);
  }

  function renderGameplay(phase, snap, dt, optsState) {
    if (phase === "quan") {
      activeKind = "quan";
      quan.update(snap, dt, optsState);
      const shot = optsState.closeUp || 'quan';
      renderWithPipeline(quan.scene, quan.camera, true, shot, dt, optsState.reducedMotion);
    } else {
      if (activeKind === 'quan') quan.students.clear();
      activeKind = "river";
      river.update(snap, dt, optsState);
      renderWithPipeline(river.scene, river.camera, false, 'gather', dt, optsState.reducedMotion);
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
    dissolve.dispose();
    outputPass.dispose();
    riverEnvRT.dispose();
    quanEnvRT.dispose();
    river.dispose();
    quan.dispose();
    thumbnails.dispose();
    portrait.dispose();
    renderer.dispose();
  }

  // Compile matching programs in parallel while the loading screen is still
  // visible. The render target changes Three's tone mapping and colour space
  // defines, so it must match the actual pass, including on the low preset.
  if (typeof renderer.compileAsync === "function") {
    const jobs = [];
    try {
      renderer.setRenderTarget(quality === "high" ? composer.readBuffer : null);
      jobs.push(renderer.compileAsync(river.scene, river.camera));
      jobs.push(renderer.compileAsync(quan.scene, quan.camera));
      renderer.setRenderTarget(portrait.target);
      jobs.push(renderer.compileAsync(portrait.scene, portrait.camera));
    } finally {
      renderer.setRenderTarget(null);
    }
    await Promise.allSettled(jobs);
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
    getHeadshot: id => portrait.headshot(id),
    getMetrics,
    dispose,
  };
}
