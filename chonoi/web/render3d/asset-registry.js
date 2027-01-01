import { bindFace } from "./character-face.js";
import { dressCharacter } from "./character-details.js";
import { dressRiverCreature } from "./river-creatures.js";
import { dressDiningProp } from "./quan-art.js";
import * as THREE from "../vendor/three.module.min.js";
import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { PROCEDURAL_BUILDERS, PALETTE } from "./procedural-models.js";
import { enhanceGlbMaterials } from "./painted-textures.js";
import { captureSourceNodes, buildRig, validateRigHeader, validateRigDocument, sha256, RIG_CONTRACT } from './character-rig.js';

/**
 * Hệ thống nạp mô hình 3D chuyên nghiệp (Hướng 1 — Commercial GLB Pipeline):
 * - Nạp toàn bộ mô hình .glb từ assets3d/manifest.json qua GLTFLoader.
 * - Hỗ trợ song song cả model điêu khắc nội bộ lẫn model xuất từ Tripo3D / Meshy / Hunyuan3D / Blender / Mixamo:
 *   + Clone chuẩn SkinnedMesh + Bone skeleton (cloneWithSkeleton) không vỡ khung xương!
 *   + Tự động giữ nguyên texture PBR nhúng của họa sĩ (Albedo/Normal/Roughness/AO).
 *   + Tự động gắn THREE.AnimationMixer cho mọi clip nhúng (idle/walk/swim/sit/eat/bite...) với cross-fade mượt.
 *   + Rơi êm về animation thủ tục nếu model tĩnh hoặc chưa có clip tương ứng.
 */

export function cloneWithSkeleton(source) {
  const sourceLookup = new Map();
  const cloneLookup = new Map();
  const clone = source.clone(true);

  const parallelTraverse = (a, b) => {
    sourceLookup.set(b, a);
    cloneLookup.set(a, b);
    const ac = a.children;
    const bc = b.children;
    for (let i = 0; i < ac.length && i < bc.length; i++) {
      parallelTraverse(ac[i], bc[i]);
    }
  };
  parallelTraverse(source, clone);

  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const srcMesh = sourceLookup.get(node);
    if (!srcMesh || !srcMesh.skeleton) return;
    const clonedBones = srcMesh.skeleton.bones.map((bone) => cloneLookup.get(bone) || bone);
    node.bind(new THREE.Skeleton(clonedBones, srcMesh.skeleton.boneInverses), srcMesh.bindMatrix.clone());
  });

  return clone;
}

function createAnimController(root, clips) {
  if (!clips || !clips.length) return null;
  const mixer = new THREE.AnimationMixer(root);
  const actions = clips.map((clip) => ({
    name: (clip.name || "").toLowerCase(),
    clip,
    action: mixer.clipAction(clip),
  }));
  let current = null;

  function findAction(keywords) {
    for (const kw of keywords) {
      const hit = actions.find((a) => a.name.includes(kw));
      if (hit) return hit;
    }
    return actions[0];
  }

  return {
    mixer,
    clips,
    hasClips: true,
    setState(stateName) {
      const map = {
        idle: ["idle", "stand", "breath", "wait"],
        walk: ["walk", "run", "move", "stride"],
        swim: ["swim", "dive", "float", "glide", "walk"],
        sit: ["sit", "idle"],
        eat: ["eat", "chew", "sit", "idle"],
        chase: ["attack", "bite", "run", "swim"],
      };
      const target = findAction(map[stateName] || [stateName, "idle"]);
      if (!target || target === current) return;
      target.action.reset().fadeIn(0.18).play();
      if (current) current.action.fadeOut(0.18);
      current = target;
    },
    update(dt, stateName) {
      if (stateName) this.setState(stateName);
      mixer.update(dt);
    },
  };
}

function bindRigParts(assetId, root, clips, descriptor) {
  // Must precede the initial arm pose and face/accessory binding.
  const rig = descriptor ? buildRig(root, descriptor.metadata, descriptor.source) : null;
  const byName = {};
  let faceMesh = null;
  let hasSkinnedMesh = false;
  root.traverse((obj) => {
    if (obj.name) byName[obj.name] = obj;
    if (obj.isSkinnedMesh) {
      hasSkinnedMesh = true;
      obj.frustumCulled = false;
    }
    if (obj.isMesh && obj.material?.name?.endsWith("_face")) {
      faceMesh = obj;
    }
  });
  if (rig) for (const name of ['MarketCharacter', ...Object.keys(rig.metadata.joints)]) byName[name] = rig.resolve(name);
  if (rig) {
    byName.HandAnchor = descriptor.source.some(n=>n.name==='HandAnchor') ? rig.resolve('HandAnchor') : null;
    if (byName.HandAnchor && byName.HandAnchor.parent !== byName.Body) throw new Error('Character rig: HandAnchor parent');
  }

  const parts = {
    rig,
    assetId,
    hips: byName.Hips || null,
    bodyPivot: byName.Body || null,
    head: byName.Head || null,
    leftArm: byName.ArmL || null,
    rightArm: byName.ArmR || null,
    forearmL: byName.ForearmL || null,
    forearmR: byName.ForearmR || null,
    leftLeg: byName.LegL || null,
    rightLeg: byName.LegR || null,
    shinL: byName.ShinL || null,
    shinR: byName.ShinR || null,
    marketRig: !!byName.MarketCharacter?.isSkinnedMesh,
    handL: byName.HandL,
    handR: byName.HandR,
    fingersL: byName.FingersL,
    fingersR: byName.FingersR,
    tipsL: byName.TipsL,
    tipsR: byName.TipsR,
    footL: byName.FootL,
    footR: byName.FootR,
    hairL: byName.HairL,
    hairR: byName.HairR,
    apronFront: byName.ApronFront,
    apronBack: byName.ApronBack,
    handAnchor: byName.HandAnchor || null,
    basket: byName.Basket || null,
    oxyTank: byName.OxyTank || null,
    tailPivot: byName.Tail || null,
    jawPivot: byName.Jaw || null,
    alertMark: byName.AlertMark || null,
    bloomGroup: byName.Bloom || null,
    ember: byName.Ember || null,
    potGroup: byName.Pot || null,
    lid: byName.Lid || null,
    flames: byName.Flames || null,
    dishAnchor: byName.DishAnchor || null,
    upgradeSeat: byName.UpgradeSeat || null,
    dirtyGroup: byName.DirtyDishes || null,
    seatAnchor: byName.SeatAnchor || null,
    faceMesh,
    hasSkinnedMesh,
  };

  if (parts.marketRig) {
    if (rig) {
      parts.blendBones = [...rig.mesh.skeleton.bones];
      // Keep exported bytes/template intact. Three.slerp and angleTo require
      // unit quaternions even on a freshly created, still unposed clone.
      for (const [bone, rest] of rig.rest) bone.quaternion.copy(rest.rotation);
      for (const socket of Object.values(rig.sockets)) socket.quaternion.normalize();
    }
    parts.expression = bindFace(byName.MarketCharacter, parts);
    parts.heightAtRest = parts.hips.position.y;
    parts.leftArm.rotation.z = 0.56;
    parts.rightArm.rotation.z = -0.56;
    parts.forearmL.rotation.x = parts.forearmR.rotation.x = -0.16;
  }
  if (byName.SlotAnchor0 || byName.SlotAnchor1) {
    parts.slotAnchors = [byName.SlotAnchor0, byName.SlotAnchor1].filter(Boolean);
  }
  if (parts.alertMark) parts.alertMark.visible = false;
  if (parts.oxyTank) parts.oxyTank.visible = false;
  if (parts.ember) parts.ember.visible = false;
  if (parts.flames) parts.flames.visible = false;
  if (parts.upgradeSeat) parts.upgradeSeat.visible = false;
  if (parts.dirtyGroup) parts.dirtyGroup.visible = false;

  // Nếu là model ngoại lai (Tripo/Meshy/Blender) chưa đặt HandAnchor -> tự tạo điểm gắn đĩa/món ăn ở ngực trước
  if (!parts.handAnchor && (assetId === "ut_vy_quan" || assetId === "ut_vy_river")) {
    const anchor = new THREE.Group();
    anchor.position.set(0, 0.69, 0.43);
    (rig ? parts.bodyPivot : root).add(anchor);
    parts.handAnchor = anchor;
  }

  // Bếp cần thêm vòng sáng readyHalo riêng mỗi thực thể để báo món chín / lật cá độc lập
  if (assetId === "stove_basic" || assetId === "stove_upgraded") {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.048, 8, 22),
      new THREE.MeshBasicMaterial({ color: PALETTE.lampGold, transparent: true, opacity: 0.92 })
    );
    halo.position.set(0, 1.42, 0);
    halo.rotation.x = Math.PI / 2;
    halo.visible = false;
    root.add(halo);
    parts.readyHalo = halo;
  }

  root.userData.parts = parts;
  root.userData.anim = rig ? null : createAnimController(root, clips);
  return root;
}

export class AssetRegistry {
  constructor(onProgress, options = {}) {
    this.options = options;
    this.loader = new GLTFLoader();
    this.glbTemplates = new Map();
    this.glbClips = new Map();
    this.glbRigs = new Map();
    this.errors = new Map();
    this.manifest = { version: 3, models: {} };
    this.listeners = new Set();
    this.ready = false;
    this.readyPromise = this._loadManifest(onProgress);
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify(assetId) {
    this.listeners.forEach((fn) => {
      try { fn(assetId); } catch (_) { /* ignore */ }
    });
  }

  async _loadManifest(onProgress) {
    try {
      const response = await fetch("assets3d/manifest.json", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (!data || typeof data.models !== "object") return;
      this.manifest = { ...data, models: {...data.models, ...this.options.overrides} };
      const entries = Object.entries(this.manifest.models).filter(([, spec]) => spec && typeof spec.file === "string" && spec.file.trim());
      // Publish the batch once. A per-file notification re-created the entire
      // market and baked thumbnails again before the next model had arrived.
      // Vy shares one geometry and atlas on land and in the river. Each use
      // still needs its own skeleton, origin and accessories.
      const sources = new Map();
      let done = 0;
      await Promise.allSettled(entries.map(([id, spec]) => this._loadGlb(id, spec, sources)
        .catch(error => { this.errors.set(id, error); })
        .finally(() => onProgress?.(++done, entries.length))));
    } catch (_) {
      // Fallback êm về Procedural
    } finally {
      this.ready = true;
      this._notify("*");
    }
  }

  async _loadGlb(assetId, spec, sources) {
    const url = "assets3d/" + spec.file.replace(/^\/+/, "");
    let descriptor = null;
    if (spec.rig) {
      if (spec.rig.contract !== RIG_CONTRACT || spec.rig.schema !== 2 || !spec.rig.metadata) throw new Error('Character rig: unsupported manifest rig');
      if (!['ut_vy_quan','ut_vy_river'].includes(assetId)) throw new Error('Character rig: schema2 is limited to Vy');
      const readBytes = this.options.readBytes ?? (async path => {
        const response=await fetch(path);if(!response.ok)throw new Error('Character rig: fetch '+path+' '+response.status);return response.arrayBuffer();
      });
      const bytes = await readBytes(url);
      const metadataBytes = await readBytes('assets3d/'+spec.rig.metadata);
      const metadata = JSON.parse(new TextDecoder().decode(metadataBytes));
      validateRigHeader(metadata, await sha256(bytes), spec.file);
      if (metadata.budgets?.bytes !== bytes.byteLength) throw new Error('Character rig: actual byte count');
      if (!spec.preservePivot || spec.targetHeight !== 1.5 || (assetId === 'ut_vy_river' && spec.yOffset !== -.78)) throw new Error('Character rig: Vy manifest scale/pivot');
      if (bytes.byteLength > 2*1024*1024) throw new Error('Character rig: GLB exceeds 2 MiB');
      if (!sources.has(url)) sources.set(url,this.loader.parseAsync(bytes,url.slice(0,url.lastIndexOf('/')+1)));
      const parsed=await sources.get(url);
      validateRigDocument(parsed.parser.json);
      validateRigHeader(metadata,await sha256(bytes),spec.file,parsed.animations);
      descriptor={metadata,source:captureSourceNodes(parsed)};
      // Validate the unmodified parsed template, including exact rest/bind.
      buildRig(parsed.scene,metadata,descriptor.source);
    } else if (!sources.has(url)) sources.set(url, this.loader.loadAsync(url));
    const gltf = await sources.get(url);
    const wrapper = new THREE.Group();
    const model = cloneWithSkeleton(gltf.scene);
    const modelRig = descriptor ? buildRig(model, descriptor.metadata, descriptor.source) : null;
    let hasEmbeddedTex = false;
    model.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        if (node.isSkinnedMesh) node.frustumCulled = false;
        if (node.material?.map) hasEmbeddedTex = true;
      }
    });
    const isExternal = !!spec.external || hasEmbeddedTex;
    enhanceGlbMaterials(model, { isExternal, assetId });

    model.updateMatrixWorld(true);
    if (!spec.preservePivot) {
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxAxis = Math.max(size.y, size.x, size.z, 0.001);
      const scale = spec.targetHeight ? spec.targetHeight / Math.max(size.y, 0.001) : 1 / maxAxis;
      model.scale.setScalar(scale);
      const yOffset = typeof spec.yOffset === "number" ? spec.yOffset : 0;
      model.position.set(-center.x * scale, -box.min.y * scale + yOffset, -center.z * scale);
    } else if (descriptor) {
      model.scale.setScalar(spec.targetHeight / modelRig.measuredHeight);
    } else if (spec.targetHeight) {
      const box = new THREE.Box3().setFromObject(model);
      const h = box.max.y - box.min.y;
      if (h > 0.05) {
        const s = spec.targetHeight / h;
        model.scale.setScalar(s);
      }
    }
    if (spec.preservePivot && typeof spec.yOffset === "number") model.position.y += spec.yOffset;
    if (typeof spec.rotationY === "number") model.rotation.y += spec.rotationY;
    dressCharacter(model, assetId, modelRig);
    if (!isExternal) {
      dressRiverCreature(model, assetId);
      dressDiningProp(model, assetId);
    }
    wrapper.add(model);
    wrapper.userData.isGlb = true;
    wrapper.userData.isExternal = isExternal;
    this.glbTemplates.set(assetId, wrapper);
    this.glbClips.set(assetId, gltf.animations || []);
    if (descriptor) this.glbRigs.set(assetId, descriptor);
  }

  hasGlb(assetId) {
    return this.glbTemplates.has(assetId);
  }

  create(assetId) {
    if (this.errors.has(assetId) && this.manifest.models[assetId]?.rig) throw this.errors.get(assetId);
    if (this.glbTemplates.has(assetId)) {
      const tpl = this.glbTemplates.get(assetId);
      const clone = cloneWithSkeleton(tpl);
      clone.userData.isGlb = true;
      clone.userData.isExternal = !!tpl.userData.isExternal;
      return bindRigParts(assetId, clone, this.glbClips.get(assetId), this.glbRigs.get(assetId));
    }
    const builder = PROCEDURAL_BUILDERS[assetId];
    if (builder) return builder();
    const fallback = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.8 })
    );
    mesh.position.y = 0.3;
    fallback.add(mesh);
    fallback.userData.parts = {};
    return fallback;
  }
}
