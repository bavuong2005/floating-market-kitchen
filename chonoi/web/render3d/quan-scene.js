import * as THREE from "../vendor/three.module.min.js";
import { createQuanLighting } from "./lighting.js";
import { buildQuanArt, createDeckTexture, makeQuanFireflies } from "./quan-art.js";
import { ParticleFX3D } from "./fx3d.js";
import { TraumaShake3D, SquashPop } from "./feel3d.js";
import { PALETTE, mat } from "./procedural-models.js";
import {
  getWoodPlankTexture,
  getBambooWallTexture,
  getContactShadowTexture,
  getSoftGlowSpriteTexture,
} from "./painted-textures.js";
import {
  createPetitWaterMaterial,
  createPetitSkyMaterial,
  applyPetitMaterial,
  updatePetitGlobals,
} from "./petit-shaders.js";

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function dishIdOf(obj) {
  if (!obj) return null;
  if (typeof obj === "string") return obj;
  return obj.dish_id || obj.dish || null;
}

const VY_SCALE = 1.24;

export class QuanScene3D {
  constructor(registry, highQuality = true) {
    this.registry = registry;
    this.highQuality = highQuality;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.2, 180);
    this.lighting = createQuanLighting(this.scene, highQuality);
    this.fx = new ParticleFX3D(this.scene);

    this.time = 0;
    this.boundsZ = 10;
    this.currentDayVisual = 0;

    // Camera Peek-Orbit (mặc định góc 3/4 nhìn trọn quán)
    this.zoomScale = 1.0;
    this.targetZoomScale = 1.0;
    this.peekYaw = 0;
    this.targetPeekYaw = 0;
    this.peekPitch = 0;
    this.targetPeekPitch = 0;
    this.peeking = false;
    this.traumaShake = new TraumaShake3D({ decay: 2.4, maxOffset: 0.28, maxRoll: 0.015 });
    this.playerPop = new SquashPop();
    this._lookCenter = new THREE.Vector3(8.0, 0.55, 4.9);
    this._tmpVec = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._popOut = { sx: 1, sy: 1, sz: 1 };

    this.houseRoot = new THREE.Group();
    this.scene.add(this.houseRoot);
    this.playerMesh = null;
    this.playerState = { x: 8, z: 5, yaw: 0, stride: 0, moving: false, initialized: false, handDish: null, servicePose: null };
    this.stoveEntries = new Map();
    this.tableEntries = new Map();
    this.counterEntry = null;
    this.coolerMesh = null;
    this.deliveryDishes = [];

    this._buildRiverNight();
    this._buildFloatingHouse();
    this._buildDynamicProps();
    this.fireflies = makeQuanFireflies();
    this.scene.add(this.fireflies);
    this._buildPlayer();
    this._buildIndicators();

    this.unsubscribe = registry.onUpdate((assetId) => this._rebuildAsset(assetId));
  }

  simToWorld(simX, simZ, y = 0, out = null) {
    if (out) return out.set(simX, y, this.boundsZ - simZ);
    return new THREE.Vector3(simX, y, this.boundsZ - simZ);
  }

  _buildRiverNight() {
    // 1. Vòm bầu trời đêm sao trời pastel (Petit Planet night sky dome)
    this.skyMat = createPetitSkyMaterial(true);
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 18), this.skyMat);
    this.skyDome.position.set(8, 0, 5);
    this.scene.add(this.skyDome);

    // 2. Mặt nước sông đêm GLSL Stylized Water Shader (phản chiếu ánh đèn vàng quán + bọt ôm phao!)
    const waterGeo = new THREE.PlaneGeometry(224, 186, 126, 104);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = createPetitWaterMaterial({ isNight: true, opacity: 0.95 });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.set(8, -0.58, -29);
    this.scene.add(this.waterMesh);

    // Ghe chợ nổi xa xa trên sông đêm có đèn vàng nhỏ ấm áp
    this.distantBoats = [];
    for (const [bx, bz, ry] of [[-9, -4, 0.3], [26, -5, -0.35], [-10, 12, 0.2], [27, 13, -0.25]]) {
      const b = this.registry.create("boat");
      b.position.set(bx, -0.52, bz);
      b.rotation.y = ry;
      b.scale.setScalar(0.95);
      const miniLantern = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffd275 })
      );
      miniLantern.position.set(0, 1.05, 0.85);
      b.add(miniLantern);
      this.scene.add(b);
      this.distantBoats.push(b);
    }
  }

  _buildFloatingHouse() {
    const W = 17.2, D = 11.0;
    const cx = 8, cz = 5;
    const woodDarkMat = applyPetitMaterial(
      new THREE.MeshStandardMaterial({ map: getWoodPlankTexture("#643c26", "#3a2114"), roughness: 0.84 }),
      { rimColor: 0xffd796, rimStrength: 0.24, shadowLift: 0x3b2c4c }
    );
    const woodMidMat = applyPetitMaterial(
      new THREE.MeshStandardMaterial({ map: getWoodPlankTexture("#9e643a", "#5c351a"), roughness: 0.80 }),
      { rimColor: 0xffe0a8, rimStrength: 0.26, shadowLift: 0x42304e }
    );
    this.deckTexture = createDeckTexture();
    const deckMat = applyPetitMaterial(
      new THREE.MeshStandardMaterial({ map: this.deckTexture, roughness: 0.72 }),
      { rimColor: 0xffe4ad, rimStrength: 0.22, shadowLift: 0x38334a }
    );
    const bambooMat = applyPetitMaterial(
      new THREE.MeshStandardMaterial({ map: getBambooWallTexture(), roughness: 0.84 }),
      { rimColor: 0xffdca0, rimStrength: 0.22, shadowLift: 0x45334f }
    );
    const floatBlueMat = applyPetitMaterial(mat(0x2e7ab5, { roughness: 0.42, metalness: 0.1, flatShading: false }), { rimColor: 0xa6e4ff });
    const ropeMat = applyPetitMaterial(mat(0xd8b472, { roughness: 0.90, flatShading: false }), { rimColor: 0xffe8b5 });

    // 1. Hàng phao thùng xanh dương kẹp giữa các cọc gỗ buộc dây thừng (đúng quan.png!)
    for (let x = 0.6; x <= 15.6; x += 2.5) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.85, 14), floatBlueMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(x + 0.65, -0.38, 10.35);
      this.houseRoot.add(drum);
      const drumBack = drum.clone();
      drumBack.position.z = -0.35;
      this.houseRoot.add(drumBack);
    }
    for (let x = -0.3; x <= 16.4; x += 2.38) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.15, 10), woodDarkMat);
      post.position.set(x, -0.25, 10.45);
      this.houseRoot.add(post);
      const rope = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.04, 6, 12), ropeMat);
      rope.rotation.x = Math.PI / 2;
      rope.position.set(x, -0.02, 10.45);
      this.houseRoot.add(rope);
    }

    // 2. Khung dầm gỗ & Sàn ván gỗ vàng ấm vân gỗ chi tiết
    const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.35, 0.36, D + 0.35), woodDarkMat);
    frame.position.set(cx, -0.18, cz);
    frame.receiveShadow = true;
    this.houseRoot.add(frame);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.10, D - 0.1), deckMat);
    floor.position.set(cx, 0.0, cz);
    floor.receiveShadow = true;
    this.houseRoot.add(floor);

    // Bậc thang gỗ bước xuống mép nước phía trước bên phải (đúng quan.png!)
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.34), woodMidMat);
      step.position.set(13.8, -0.06 - s * 0.16, 10.55 + s * 0.28);
      this.houseRoot.add(step);
    }

    // 4. Hàng cột gỗ & Vách mành tre đan phía sau (z = -0.35)
    for (let x = -0.45; x <= 16.5; x += 2.82) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.45, 10), woodDarkMat);
      col.position.set(x, 1.72, -0.35);
      col.castShadow = true;
      this.houseRoot.add(col);
    }
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 2.55, 0.12), bambooMat);
    backWall.position.set(cx, 1.42, -0.46);
    backWall.receiveShadow = true;
    this.houseRoot.add(backWall);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 0.7, 0.24, 0.28), woodMidMat);
    beam.position.set(cx, 3.25, -0.15);
    this.houseRoot.add(beam);

    Object.assign(this, buildQuanArt(this.houseRoot, this.scene));

    // Contact AO bóng tiếp xúc mềm dưới hàng cột & vách tre
    this.contactAoMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.contactAoGeo = new THREE.PlaneGeometry(1, 1);
    this.contactAoGeo.rotateX(-Math.PI / 2);
    for (let x = -0.45; x <= 16.5; x += 2.82) {
      const ao = new THREE.Mesh(this.contactAoGeo, this.contactAoMat);
      ao.scale.set(1.1, 1, 1.1);
      ao.position.set(x, 0.062, -0.25);
      this.houseRoot.add(ao);
    }
  }

  _addContactAO(target, sx = 1.6, sz = 1.6) {
    const ao = new THREE.Mesh(this.contactAoGeo, this.contactAoMat);
    ao.scale.set(sx, 1, sz);
    ao.position.y = 0.013;
    target.add(ao);
  }

  _buildDynamicProps() {
    if (this.baTuMesh) this.houseRoot.remove(this.baTuMesh);
    this.baTuMesh = this.registry.create("ba_tu");
    this.baTuMesh.position.set(13.8, 0.05, 0.85);
    this.baTuMesh.rotation.y = -0.35;
    this._addContactAO(this.baTuMesh, 1.05, 1.05);
    this.houseRoot.add(this.baTuMesh);

    if (this.coolerMesh) this.houseRoot.remove(this.coolerMesh);
    this.coolerMesh = this.registry.create("cooler_box");
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 1.05), mat(PALETTE.woodDark));
    shelf.position.set(0, -0.07, 0);
    this.coolerMesh.add(shelf);
    this._addContactAO(this.coolerMesh, 1.85, 1.45);
    this.coolerMesh.position.set(0.75, 0.05, 6.2);
    this.coolerMesh.visible = false;
    this.houseRoot.add(this.coolerMesh);

    if (this.deliveryGroup) this.scene.remove(this.deliveryGroup);
    this.deliveryGroup = new THREE.Group();
    this.deliveryBoat = this.registry.create("boat_delivery");
    this.deliveryBoat.rotation.y = Math.PI / 2;
    this.deliveryGroup.add(this.deliveryBoat);
    this.deliveryGuest = this.registry.create("guest_woman");
    this.deliveryGuest.position.set(0.1, 0.25, -0.55);
    this.deliveryGuest.rotation.y = -Math.PI / 2;
    this.deliveryGroup.add(this.deliveryGuest);
    this.deliveryTrayAnchor = new THREE.Group();
    this.deliveryTrayAnchor.position.set(-0.1, 0.45, 0.55);
    this.deliveryGroup.add(this.deliveryTrayAnchor);
    this.deliveryDishes = [];
    this.deliveryGroup.visible = false;
    this.scene.add(this.deliveryGroup);
  }

  _buildPlayer() {
    if (this.playerMesh) this.houseRoot.remove(this.playerMesh);
    this.playerMesh = this.registry.create("ut_vy_quan");
    this.playerMesh.scale.setScalar(VY_SCALE);
    this._addContactAO(this.playerMesh, 1.18, 1.0);
    this.houseRoot.add(this.playerMesh);
    this.playerState.handDish = null;
  }

  _buildIndicators() {
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.94, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.lampGold, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.visible = false;
    this.houseRoot.add(this.targetRing);
  }

  _rebuildAsset(assetId) {
    if (assetId === "*") {
      this._buildPlayer();
      this._buildDynamicProps();
      for (const [, entry] of this.stoveEntries) this.houseRoot.remove(entry.mesh);
      this.stoveEntries.clear();
      for (const [, entry] of this.tableEntries) this.houseRoot.remove(entry.mesh);
      this.tableEntries.clear();
      if (this.counterEntry) {
        this.houseRoot.remove(this.counterEntry.mesh);
        this.counterEntry = null;
      }
      return;
    }
    if (assetId === "ut_vy_quan") this._buildPlayer();
    if (["ba_tu", "cooler_box", "boat_delivery"].includes(assetId)) {
      this._buildDynamicProps();
    }
  }

  setQuality(high) {
    this.highQuality = !!high;
    this.lighting.setQuality(this.highQuality);
  }

  adjustZoom(delta) {
    this.targetZoomScale = THREE.MathUtils.clamp(this.targetZoomScale + delta * 0.08, 0.78, 1.25);
  }

  setPeekDrag(active, dx = 0, dy = 0) {
    this.peeking = active;
    if (active) {
      this.targetPeekYaw = THREE.MathUtils.clamp(this.targetPeekYaw - dx * 0.0045, -0.48, 0.48);
      this.targetPeekPitch = THREE.MathUtils.clamp(this.targetPeekPitch + dy * 0.0035, -0.22, 0.24);
    } else {
      this.targetPeekYaw = 0;
      this.targetPeekPitch = 0;
    }
  }

  snapCameraBack() {
    this.peeking = false;
    this.traumaShake = new TraumaShake3D({ decay: 2.4, maxOffset: 0.28, maxRoll: 0.015 });
    this.playerPop = new SquashPop();
    this._lookCenter = new THREE.Vector3(8.0, 0.55, 4.9);
    this._tmpVec = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._popOut = { sx: 1, sy: 1, sz: 1 };
    this.targetPeekYaw = 0;
    this.targetPeekPitch = 0;
  }

  resetCamera() {
    this.snapCameraBack();
    this.targetZoomScale = 1.0;
  }

  clearDynamic() {
    this.fx.clear();
    this.traumaShake.reset();
    this.playerPop.reset();
    this.playerState.initialized = false;
  }

  handleEvents(events, snap, reducedMotion) {
    if (!events || !events.length) return;
    for (const e of events) {
      const d = e.data || {};
      if (e.name === "cook_started") {
        const entry = this.stoveEntries.get(d.stove_id);
        if (entry) entry.pop.trigger(1.16, 0.88, 0.20);
        this.playerPop.trigger(1.12, 0.90, 0.16);
      } else if (e.name === "dish_picked") {
        this.playerPop.trigger(1.16, 0.88, 0.18);
      } else if (e.name === "dish_ready") {
        const entry = this.stoveEntries.get(d.stove_id);
        if (entry) entry.pop.trigger(1.22, 0.82, 0.24);
        const st = snap?.stoves?.find((s) => s.id === d.stove_id);
        if (st) {
          const pos = this.simToWorld(st.pos[0], st.pos[1], 1.5, this._tmpVec);
          this.fx.burst(pos.x, pos.y, pos.z, 10, PALETTE.lampGold, 2.8, 0.55, "sparkle", 0.9);
        }
      } else if (e.name === "served" || e.name === "table_cleaned") {
        const tEntry = this.tableEntries.get(d.table_id);
        if (tEntry) tEntry.pop.trigger(1.12, 0.92, 0.20);
        this.playerPop.trigger(1.16, 0.86, 0.20);
        const tb = snap?.tables?.find((t) => t.id === d.table_id);
        if (tb) {
          const pos = this.simToWorld(tb.pos[0], tb.pos[1], 1.1, this._tmpVec);
          this.fx.burst(pos.x, pos.y, pos.z, 8, e.name === "served" ? 0xfff0b3 : 0xa6f0e4, 2.5, 0.45, "sparkle", 0.75);
          this.playerState.servicePose = { kind: e.name, until: performance.now() + 240 };
        }
      } else if (e.name === "paid" || e.name === "boat_paid") {
        const tEntry = this.tableEntries.get(d.table_id);
        if (tEntry) tEntry.pop.trigger(1.14, 0.90, 0.22);
        if (!reducedMotion) this.traumaShake.add(0.18);
        const tb = snap?.tables?.find((t) => t.id === d.table_id);
        const pos = tb ? this.simToWorld(tb.pos[0], tb.pos[1], 1.35, this._tmpVec) : this.simToWorld(15.5, 5, 1.35, this._tmpVec);
        this.fx.burst(pos.x, pos.y, pos.z, 10, 0xffd54f, 3.6, 0.65, "coin", 0.95);
      } else if (e.name === "fish_turned") {
        const entry = this.stoveEntries.get(d.stove_id);
        if (entry) entry.pop.trigger(1.20, 0.84, 0.22);
        this.playerPop.trigger(1.14, 0.88, 0.18);
        if (!reducedMotion) this.traumaShake.add(0.16);
        const st = snap?.stoves?.find((s) => s.id === d.stove_id);
        if (st) {
          const pos = this.simToWorld(st.pos[0], st.pos[1], 1.4, this._tmpVec);
          this.fx.burst(pos.x, pos.y, pos.z, 10, 0xffb74d, 3.2, 0.48, "sparkle", 0.95);
        }
      } else if (e.name === "spoiled" && !reducedMotion) {
        this.traumaShake.add(0.32);
        const pos = this.simToWorld(this.playerState.x, this.playerState.z, 1.4, this._tmpVec);
        this.fx.burst(pos.x, pos.y, pos.z, 6, PALETTE.alertRed, 2.0, 0.4, "sparkle", 0.7);
      }
    }
  }

  _updateDayProgression(day) {
    if (this.currentDayVisual === day) return;
    this.currentDayVisual = day;
    for (const l of this.lanternNodes) {
      l.visible = day >= l.userData.fromDay;
    }
    const lit = day >= 5;
    this.signMat.map = lit ? this.signTexLit : this.signTexDim;
    this.signMat.emissiveMap = this.signMat.map;
    this.signMat.emissiveIntensity = lit ? 0.36 : 0.17 + Math.min(3, Math.max(0, day - 1)) * 0.035;
    this.signMat.needsUpdate = true;
  }

  _syncDishAnchor(anchor, currentKey, nextDishId, scale = 0.92) {
    if (!anchor || currentKey === nextDishId) return currentKey;
    while (anchor.children.length) anchor.remove(anchor.children[0]);
    if (nextDishId) {
      const m = this.registry.create(nextDishId);
      m.scale.setScalar(scale);
      anchor.add(m);
    }
    return nextDishId || null;
  }

  update(snap, dt, { reducedMotion = false, paused = false } = {}) {
    if (!paused) this.time += dt;
    const meta = snap?.meta || {};
    this.boundsZ = meta.bounds?.z?.[1] || 10;
    const day = Number(snap?.day ?? meta.day ?? 1) || 1;
    this._updateDayProgression(day);

    updatePetitGlobals(this.time, reducedMotion);
    if (this.waterMat) this.waterMat.uniforms.uTime.value = reducedMotion ? 0 : this.time;
    if (this.skyMat) this.skyMat.uniforms.uTime.value = reducedMotion ? 0 : this.time;

    if (!reducedMotion) {
      this.houseRoot.position.y = Math.sin(this.time * 1.4) * 0.03;
      this.houseRoot.rotation.z = Math.sin(this.time * 1.05) * 0.003;
      this.distantBoats.forEach((b, i) => {
        b.position.y = -0.52 + Math.sin(this.time * 1.6 + i * 2) * 0.05;
      });

    } else {
      this.houseRoot.position.y = 0;
      this.houseRoot.rotation.z = 0;
    }

    if (this.baTuMesh?.userData.anim) this.baTuMesh.userData.anim.update(dt, "idle");
    if (this.baTuMesh?.userData.parts?.head) {
      this.baTuMesh.userData.parts.head.rotation.y = reducedMotion ? 0 : Math.sin(this.time * 1.1) * 0.16;
      this.baTuMesh.userData.parts.head.rotation.x = -0.23;
    }

    if (this.coolerMesh) this.coolerMesh.visible = !!snap?.active_upgrades?.cooler;

    // Quầy giữ món 2 ô
    if (snap?.counter) {
      if (!this.counterEntry) {
        const mesh = this.registry.create("counter");
        this._addContactAO(mesh, 3.1, 1.55);
        this.houseRoot.add(mesh);
        this.counterEntry = { mesh, slotDishes: [null, null] };
      }
      this.counterEntry.mesh.visible = true;
      const cp = this.simToWorld(snap.counter.pos[0], snap.counter.pos[1], 0.05);
      this.counterEntry.mesh.position.copy(cp);
      const anchors = this.counterEntry.mesh.userData.parts?.slotAnchors || [];
      (snap.counter.slots || []).forEach((slotObj, i) => {
        const dId = dishIdOf(slotObj);
        if (anchors[i]) {
          this.counterEntry.slotDishes[i] = this._syncDishAnchor(anchors[i], this.counterEntry.slotDishes[i], dId);
          const warm = slotObj && typeof slotObj === "object" ? (slotObj.warm !== false && slotObj.cold !== true) : true;
          if (dId && warm && !paused && Math.random() < dt * 2.2) {
            const wp = cp.clone().add(anchors[i].position);
            this.fx.spawn({ x: wp.x, y: wp.y + 0.3, z: wp.z, vy: 0.75, size: 0.45, color: 0xfff5dc, life: 0.9, kind: "steam" });
          }
        }
      });
    } else if (this.counterEntry) {
      this.counterEntry.mesh.visible = false;
    }

    // Bếp lò ông Táo B1 / B2
    let cookingCount = 0;
    const seenStoves = new Set();
    for (const st of snap?.stoves || []) {
      seenStoves.add(st.id);
      const isUpgraded = st.id === "B1" && !!snap?.active_upgrades?.stove;
      let entry = this.stoveEntries.get(st.id);
      if (!entry || entry.upgraded !== isUpgraded) {
        if (entry) this.houseRoot.remove(entry.mesh);
        const mesh = this.registry.create(isUpgraded ? "stove_upgraded" : "stove_basic");
        this._addContactAO(mesh, 1.55, 1.55);
        // Vầng ánh lửa ấm chiếu xuống sàn gỗ quanh bếp khi đang nấu
        const hearthGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(2.6, 2.6),
          new THREE.MeshBasicMaterial({
            color: 0xffa64d,
            map: getSoftGlowSpriteTexture(),
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        hearthGlow.rotation.x = -Math.PI / 2;
        hearthGlow.position.y = 0.025;
        mesh.add(hearthGlow);
        this.houseRoot.add(mesh);
        entry = { mesh, upgraded: isUpgraded, dishKey: null, pop: new SquashPop(), hearthGlow };
        this.stoveEntries.set(st.id, entry);
      }
      const sp = this.simToWorld(st.pos[0], st.pos[1], 0.05, this._tmpVec);
      entry.mesh.position.copy(sp);
      const spPop = entry.pop.sample(dt, reducedMotion, this._popOut);
      entry.mesh.scale.set(spPop.sx, spPop.sy, spPop.sz);
      const parts = entry.mesh.userData.parts || {};
      const cooking = st.state === "cooking";
      const ready = st.state === "ready";
      const needsTurn = !!(st.turn_window_open || st.can_turn || (snap.service_action?.kind === "turn_fish" && snap.service_action?.target === st.id));
      if (cooking) cookingCount++;

      if (entry.hearthGlow) {
        entry.hearthGlow.visible = cooking || ready;
        if (entry.hearthGlow.visible) {
          const flicker = reducedMotion ? 1 : (0.85 + Math.sin(this.time * 13 + sp.x * 2) * 0.15);
          entry.hearthGlow.material.opacity = (cooking ? 0.34 : 0.22) * flicker;
          entry.hearthGlow.material.color.setHex(needsTurn ? 0xff7043 : 0xffa64d);
        }
      }

      if (parts.ember) parts.ember.visible = cooking || ready;
      if (parts.flames) {
        parts.flames.visible = cooking;
        if (cooking) {
          const s = reducedMotion ? 1 : 0.88 + Math.sin(this.time * 18 + sp.x) * 0.16;
          parts.flames.scale.set(1, s, 1);
          parts.flames.rotation.y = this.time * 3;
        }
      }
      if (parts.readyHalo) {
        parts.readyHalo.visible = ready || needsTurn;
        if (parts.readyHalo.visible) {
          parts.readyHalo.material.color.setHex(needsTurn ? 0xff7043 : PALETTE.lampGold);
          parts.readyHalo.position.y = 1.48 + (reducedMotion ? 0 : Math.sin(this.time * 7) * 0.08);
        }
      }
      if (parts.lid) {
        parts.lid.visible = !ready;
        parts.lid.position.y = 0.33 + (cooking && !reducedMotion ? Math.abs(Math.sin(this.time * 11)) * 0.04 : 0);
      }
      if (parts.dishAnchor) {
        entry.dishKey = this._syncDishAnchor(parts.dishAnchor, entry.dishKey, ready ? dishIdOf(st.dish) : null);
      }
      if ((cooking || ready) && !paused && Math.random() < dt * (ready ? 4.0 : 2.6)) {
        this.fx.spawn({
          x: sp.x + (Math.random() - 0.5) * 0.25,
          y: sp.y + 1.4,
          z: sp.z + (Math.random() - 0.5) * 0.25,
          vy: 1.05,
          size: ready ? 0.62 : 0.48,
          color: ready ? 0xffe49e : 0xe8f2f5,
          life: 1.0,
          kind: "steam",
        });
      }
    }
    for (const [id, entry] of this.stoveEntries) {
      if (!seenStoves.has(id)) {
        this.houseRoot.remove(entry.mesh);
        this.stoveEntries.delete(id);
      }
    }

    // 4 Bàn T1..T4 & Khách ngồi
    const byTable = {};
    for (const c of snap?.customers || []) byTable[c.table_id] = c;

    const seenTables = new Set();
    for (const tb of snap?.tables || []) {
      seenTables.add(tb.id);
      let entry = this.tableEntries.get(tb.id);
      if (!entry) {
        const mesh = this.registry.create("table");
        this._addContactAO(mesh, 2.85, 2.35);
        this.houseRoot.add(mesh);
        entry = { mesh, guestMesh: null, guestKind: null, dishKey: null, pop: new SquashPop() };
        this.tableEntries.set(tb.id, entry);
      }
      const tp = this.simToWorld(tb.pos[0], tb.pos[1], 0.05, this._tmpVec);
      entry.mesh.position.copy(tp);
      const tbPop = entry.pop.sample(dt, reducedMotion, this._popOut);
      entry.mesh.scale.set(tbPop.sx, tbPop.sy, tbPop.sz);

      const parts = entry.mesh.userData.parts || {};
      if (parts.upgradeSeat) parts.upgradeSeat.visible = tb.id === "T1" && !!snap?.active_upgrades?.seat;
      if (parts.dirtyGroup) parts.dirtyGroup.visible = !!tb.dirty && !byTable[tb.id];

      const cust = byTable[tb.id];
      if (cust) {
        const spriteKey = cust.guest_sprite || (cust.id && (cust.id.charCodeAt(cust.id.length - 1) % 3 === 0 ? "guest_man" : cust.id.charCodeAt(cust.id.length - 1) % 3 === 1 ? "guest_woman" : "guest_elder")) || "guest_elder";
        if (entry.guestKind !== spriteKey) {
          if (entry.guestMesh && parts.seatAnchor) parts.seatAnchor.remove(entry.guestMesh);
          entry.guestMesh = this.registry.create(spriteKey);
          entry.guestMesh.scale.setScalar(1.14);
          entry.guestKind = spriteKey;
          if (parts.seatAnchor) parts.seatAnchor.add(entry.guestMesh);
        }
        if (entry.guestMesh?.userData.anim) {
          entry.guestMesh.userData.anim.update(dt, cust.state === "eating" ? "eat" : "sit");
        }
        const gp = entry.guestMesh?.userData.parts;
        if (gp?.head) {
          const pLeft = cust.patience_ticks_left ?? cust.patience_ticks;
          const pMax = cust.patience_max_ticks || ((meta.patience_s || 60) * 60);
          const angry = cust.state !== "eating" && pLeft !== undefined && pMax > 0 && pLeft / pMax < 0.25;
          if (cust.state === "eating") {
            gp.head.rotation.x = -0.13 + (reducedMotion ? 0 : Math.sin(this.time * 6) * 0.14);
            gp.head.rotation.y = 0;
            if (gp.rightArm) gp.rightArm.rotation.x = -0.85 + (reducedMotion ? 0 : Math.sin(this.time * 6) * 0.35);
          } else if (angry) {
            gp.head.rotation.y = reducedMotion ? 0 : Math.sin(this.time * 12) * 0.24;
            gp.head.rotation.x = -0.35;
          } else {
            gp.head.rotation.y = reducedMotion ? 0 : Math.sin(this.time * 1.4 + tp.x) * 0.18;
            gp.head.rotation.x = -0.29;
            if (gp.rightArm) gp.rightArm.rotation.x = -0.45;
          }
        }
        entry.dishKey = this._syncDishAnchor(parts.dishAnchor, entry.dishKey, cust.state === "eating" ? dishIdOf(cust) : null);
      } else {
        if (entry.guestMesh && parts.seatAnchor) {
          parts.seatAnchor.remove(entry.guestMesh);
          entry.guestMesh = null;
          entry.guestKind = null;
        }
        entry.dishKey = this._syncDishAnchor(parts.dishAnchor, entry.dishKey, null);
      }
    }
    for (const [id, entry] of this.tableEntries) {
      if (!seenTables.has(id)) {
        this.houseRoot.remove(entry.mesh);
        this.tableEntries.delete(id);
      }
    }

    // Ghe Dì Sáu Ngày 2
    if (snap?.boat && this.deliveryGroup) {
      const boat = snap.boat;
      const atDock = snap.phase_tick >= boat.arrival && snap.phase_tick < boat.departure;
      this.deliveryGroup.visible = atDock;
      if (atDock) {
        const glide = reducedMotion ? 0 : Math.max(
          0,
          1 - (snap.phase_tick - boat.arrival) / 120,
          1 - (boat.departure - snap.phase_tick) / 120
        );
        const bp = this.simToWorld(boat.boat_pos[0], boat.boat_pos[1], -0.45);
        this.deliveryGroup.position.set(bp.x + 2.2 + glide * 4.5, -0.45 + (reducedMotion ? 0 : Math.sin(this.time * 2.1) * 0.06), bp.z);
        const count = boat.delivered || 0;
        while (this.deliveryDishes.length < count) {
          const d = this.registry.create(boat.dish || "ca_keo_nuong");
          d.scale.setScalar(0.78);
          d.position.set(0, 0, this.deliveryDishes.length * 0.55 - 0.25);
          this.deliveryTrayAnchor.add(d);
          this.deliveryDishes.push(d);
        }
        while (this.deliveryDishes.length > count) {
          const d = this.deliveryDishes.pop();
          this.deliveryTrayAnchor.remove(d);
        }
      }
    } else if (this.deliveryGroup) {
      this.deliveryGroup.visible = false;
    }

    // Út Vy bồi bàn
    const p = snap?.player;
    if (p && p.pos && this.playerMesh) {
      const tx = p.pos[0], tz = p.pos[1];
      if (!this.playerState.initialized || Math.hypot(tx - this.playerState.x, tz - this.playerState.z) > 4) {
        this.playerState.x = tx;
        this.playerState.z = tz;
        this.playerState.initialized = true;
      }
      const prevX = this.playerState.x, prevZ = this.playerState.z;
      this.playerState.x = damp(this.playerState.x, tx, 20, dt);
      this.playerState.z = damp(this.playerState.z, tz, 20, dt);
      const dx = this.playerState.x - prevX;
      const dzSim = this.playerState.z - prevZ;
      const moveDist = Math.hypot(dx, dzSim);
      this.playerState.moving = !paused && moveDist > 0.004;

      if (this.playerState.moving) {
        const targetYaw = Math.atan2(dx, -dzSim);
        let diff = targetYaw - this.playerState.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerState.yaw += diff * (1 - Math.exp(-16 * dt));
        this.playerState.stride += moveDist * 9.5;
      }

      const wp = this.simToWorld(this.playerState.x, this.playerState.z, 0.05, this._tmpVec);
      this.playerMesh.position.copy(wp);
      this.playerMesh.rotation.y = this.playerState.yaw;
      const pPop = this.playerPop.sample(dt, reducedMotion, this._popOut);
      this.playerMesh.scale.set(pPop.sx, pPop.sy, pPop.sz).multiplyScalar(VY_SCALE);

      const parts = this.playerMesh.userData.parts || {};
      const handDishId = dishIdOf(snap.hand);
      const swing = this.playerState.moving ? Math.sin(this.playerState.stride) * 0.52 : 0;

      if (this.playerMesh.userData.anim) {
        this.playerMesh.userData.anim.update(dt, this.playerState.moving ? "walk" : "idle");
      } else if (parts.hasSkinnedMesh) {
        if (parts.head) parts.head.rotation.x = -0.19;
        // Model SkinnedMesh 9 xương: hạ tay khỏi A-pose, sải chân bước thật & giơ tay bưng đĩa!
        const hop = this.playerState.moving && !reducedMotion ? Math.abs(Math.sin(this.playerState.stride)) * 0.055 : 0;
        this.playerMesh.position.y += hop;
        this.playerMesh.rotation.z = this.playerState.moving && !reducedMotion ? Math.sin(this.playerState.stride) * 0.045 : 0;
        if (parts.leftLeg) parts.leftLeg.rotation.x = swing;
        if (parts.rightLeg) parts.rightLeg.rotation.x = -swing;
        if (handDishId) {
          if (parts.leftArm) { parts.leftArm.rotation.z = 0.42; parts.leftArm.rotation.x = -0.95; }
          if (parts.rightArm) { parts.rightArm.rotation.z = -0.42; parts.rightArm.rotation.x = -0.95; }
          if (parts.forearmL) parts.forearmL.rotation.x = -0.45;
          if (parts.forearmR) parts.forearmR.rotation.x = -0.45;
        } else if (this.playerState.servicePose && this.playerState.servicePose.until > performance.now()) {
          if (parts.leftArm) { parts.leftArm.rotation.z = 0.45; parts.leftArm.rotation.x = -0.75; }
          if (parts.rightArm) { parts.rightArm.rotation.z = -0.45; parts.rightArm.rotation.x = -0.95 + Math.sin(this.time * 24) * 0.30; }
        } else {
          if (parts.leftArm) { parts.leftArm.rotation.z = 0.54; parts.leftArm.rotation.x = -swing * 0.65; }
          if (parts.rightArm) { parts.rightArm.rotation.z = -0.54; parts.rightArm.rotation.x = swing * 0.65; }
          if (parts.forearmL) parts.forearmL.rotation.x = -0.15;
          if (parts.forearmR) parts.forearmR.rotation.x = -0.15;
        }
      } else {
        if (this.playerMesh.userData.isExternal && !reducedMotion) {
          const hop = this.playerState.moving ? Math.abs(Math.sin(this.playerState.stride)) * 0.11 : Math.sin(this.time * 2.4) * 0.015;
          this.playerMesh.position.y += hop;
          this.playerMesh.rotation.z = this.playerState.moving ? Math.sin(this.playerState.stride) * 0.09 : 0;
        } else {
          this.playerMesh.rotation.z = 0;
        }
        if (parts.leftLeg) parts.leftLeg.rotation.x = swing;
        if (parts.rightLeg) parts.rightLeg.rotation.x = -swing;
        if (parts.bodyPivot) parts.bodyPivot.position.y = this.playerState.moving ? Math.abs(Math.sin(this.playerState.stride)) * 0.06 : 0;

        if (handDishId) {
          if (parts.leftArm) parts.leftArm.rotation.x = -1.15;
          if (parts.rightArm) parts.rightArm.rotation.x = -1.15;
        } else if (this.playerState.servicePose && this.playerState.servicePose.until > performance.now()) {
          if (parts.leftArm) parts.leftArm.rotation.x = -0.9;
          if (parts.rightArm) parts.rightArm.rotation.x = -1.1 + Math.sin(this.time * 24) * 0.35;
        } else {
          if (parts.leftArm) parts.leftArm.rotation.x = -swing * 0.7;
          if (parts.rightArm) parts.rightArm.rotation.x = swing * 0.7;
        }
      }
      this.playerState.handDish = this._syncDishAnchor(parts.handAnchor, this.playerState.handDish, handDishId, 0.58);
    }

    // Vòng sáng chỉ đối tượng tương tác
    this.targetRing.visible = false;
    const act = snap?.service_action;
    if (act && act.target) {
      let targetPos = null;
      if (act.target === "QUAY" && snap.counter) targetPos = this.simToWorld(snap.counter.pos[0], snap.counter.pos[1], 0.08);
      else if (act.kind === "boat_serve" && snap.boat) targetPos = this.simToWorld(snap.boat.boat_pos[0], snap.boat.boat_pos[1], 0.08);
      else {
        const st = snap.stoves?.find((s) => s.id === act.target);
        const tb = snap.tables?.find((t) => t.id === act.target);
        if (st) targetPos = this.simToWorld(st.pos[0], st.pos[1], 0.08);
        else if (tb) targetPos = this.simToWorld(tb.pos[0], tb.pos[1], 0.08);
      }
      if (targetPos) {
        this.targetRing.visible = true;
        this.targetRing.position.copy(targetPos);
        this.targetRing.scale.setScalar(1.15 + (reducedMotion ? 0 : Math.sin(this.time * 6) * 0.06));
        this.targetRing.material.color.setHex(
          act.kind === "wrong_table" || act.kind === "counter_full" ? PALETTE.alertRed : PALETTE.lampGold
        );
      }
    }

    // Camera Peek-Orbit + trauma² shake (cộng offset rung SAU KHI tính vị trí góc máy mượt)
    this.zoomScale = damp(this.zoomScale, this.targetZoomScale, 10, dt);
    this.peekYaw = damp(this.peekYaw, this.targetPeekYaw, this.peeking ? 16 : 7, dt);
    this.peekPitch = damp(this.peekPitch, this.targetPeekPitch, this.peeking ? 16 : 7, dt);

    const lookCenter = this._lookCenter;
    // Fit the entire playable deck at narrower aspect ratios. The floor takes priority over the far roofline.
    const aspectFit = Math.max(0.93, (1.64 / this.camera.aspect) ** 0.72);
    const baseDist = 22.3 * this.zoomScale * aspectFit;
    const baseElev = 0.63 + this.peekPitch;
    const horizDist = Math.cos(baseElev) * baseDist;
    const sh = this.traumaShake.step(dt, reducedMotion);
    this.camera.position.set(
      lookCenter.x + Math.sin(this.peekYaw) * horizDist + sh.x,
      lookCenter.y + Math.sin(baseElev) * baseDist + sh.y,
      lookCenter.z + Math.cos(this.peekYaw) * horizDist
    );
    this.camera.lookAt(lookCenter.x + sh.x * 0.3, lookCenter.y + sh.y * 0.3, lookCenter.z);
    if (sh.roll !== 0) this.camera.rotation.z += sh.roll;

    const durationTicks = (meta.duration_s || 180) * 60;
    const progress = snap?.time_left_ticks !== undefined
      ? 1 - Math.max(0, Math.min(1, snap.time_left_ticks / durationTicks))
      : 0.5;
    this.lighting.update(progress, this.time, Math.min(1, cookingCount * 0.65), reducedMotion, day);
    this.fx.update(dt);
  }

  projectSim(simX, simZ, width, height, offsetY = 1.65) {
    return this._projectPoint(this.simToWorld(simX, simZ, offsetY, this._tmpProj), width, height);
  }

  _projectPoint(point, width, height) {
    point.project(this.camera);
    return {
      x: (point.x * 0.5 + 0.5) * width,
      y: (-point.y * 0.5 + 0.5) * height,
      visible: point.z >= -1 && point.z <= 1,
    };
  }

  projectFaces(width, height) {
    const faces = Object.create(null);
    const add = (id, mesh) => {
      if (!mesh?.parent || !mesh.visible) return;
      const head = mesh.userData.parts?.head;
      const center = this._tmpVec;
      if (head?.isObject3D && !head.isBone) head.getWorldPosition(center);
      else mesh.localToWorld(center.set(0, 1.13, 0));
      const a = this._projectPoint(this._tmpProj.copy(center).addScaledVector(this.camera.up, 0.52), width, height);
      const b = this._projectPoint(this._tmpProj.copy(center).addScaledVector(this.camera.up, -0.49), width, height);
      const r = Math.max(13, Math.abs(b.y - a.y) * 0.6);
      if (a.visible && b.visible && a.x >= -r && a.x <= width + r && b.y >= -r && a.y <= height + r) {
        faces[id] = { x: (a.x + b.x) / 2 - r, y: Math.min(a.y, b.y) - 4, w: r * 2, h: Math.abs(a.y - b.y) + 9 };
      }
    };
    add("player", this.playerMesh);
    add("ba_tu", this.baTuMesh);
    for (const [id, entry] of this.tableEntries) add(id, entry.guestMesh);
    return faces;
  }

  dispose() {
    if (this.unsubscribe) this.unsubscribe();
    this.deckTexture.dispose();
    this.contactAoGeo.dispose();
    this.contactAoMat.dispose();
    this.fireflies.geometry.dispose();
    this.fireflies.material.dispose();
    this.signTexDim.dispose();
    this.signTexLit.dispose();
    this.fx.dispose();
  }
}
