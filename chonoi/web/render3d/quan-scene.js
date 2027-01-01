import { actorHeight } from './character-rig.js';
import { DishTransfer } from "./dish-transfer.js";
import { StudentGroup } from "./student-group.js";
import { celebrate, poseDining, poseDock, poseService } from "./character-motion.js";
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

// Ordinary customers keep their look for the whole visit. The simulation owns
// named orders and their timers. Reserve those actors (and Dì Sáu's boat) first.
const GUESTS = ["guest_young_woman", "guest_girl_mai", "guest_elder", "guest_man", "guest_woman"];
const GUEST_NAMES = { guest_young_woman: "Lan", guest_girl_mai: "Bé Mai" };

export function guestLooks(customers, tables, boat, guests = [], day = 1, tickets = []) {
  const looks = new Map();
  const used = new Set();
  if (boat) used.add("guest_woman");
  for (const c of customers) {
    // V4 seats an appointment by buyer id, even before its v2 debut day.
    const sprite = c.guest_sprite || (c.guest_id && guests.find(g => g.id === c.guest_id)?.sprite);
    if (!sprite) continue;
    looks.set(c.table_id, sprite);
    used.add(sprite);
  }
  const booked = new Set(tickets.filter(t => t.kind === 'appointment' && t.status === 'pending').map(t => t.buyer));
  const reserved = guests.filter(g => g.from_day <= day || booked.has(g.id)).map(g => g.sprite);
  for (const c of customers) {
    const prev = tables.get(c.table_id);
    if (looks.has(c.table_id) || !prev?.guestKind || prev.customerId !== c.id || used.has(prev.guestKind)) continue;
    looks.set(c.table_id, prev.guestKind);
    used.add(prev.guestKind);
  }
  // Keep the named guests free for their own order later in this shift.
  const ordinary = GUESTS.filter(id => !reserved.includes(id));
  const number = c => Number(c.id?.match(/\d+$/)?.[0]) || 1;
  for (const c of [...customers].sort((a, b) => number(a) - number(b))) {
    if (looks.has(c.table_id)) continue;
    const start = (number(c) - 1) % (ordinary.length || 1);
    const choices = [...ordinary.slice(start), ...ordinary.slice(0,start), ...reserved];
    for (const key of choices) {
      if (used.has(key)) continue;
      looks.set(c.table_id, key);
      used.add(key);
      break;
    }
  }
  return looks;
}

export function seatGuest(actor, isChild, cushion) {
  const p = actor.userData.parts;
  actor.userData.restScale ??= actor.scale.clone();
  actor.scale.copy(actor.userData.restScale).multiplyScalar(isChild || actor.userData.isExternal ? VY_SCALE : 1.14);
  if (!p?.marketRig) return;
  // SeatAnchor is 8 cm above the floor. Align the back of each thigh with
  // the stool, letting Mai's feet swing freely at the same tabletop.
  const height = p.rig ? actorHeight(actor) : actor.children[0].scale.y * actor.scale.y;
  actor.position.y = .38 - height*.22 + (cushion ? .06 : 0) + (isChild ? .16 : 0);
  actor.position.z = -.045;
  p.motion = null;
  p.tableY = (.80-.08-actor.position.y)/height - (p.hips.position.y+p.bodyPivot.position.y);
  p.seatedHeight = height;
  if (isChild && !p.booster) {
    // A small padded stool topper travels with Mai between tables.
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(.214, .203, .126, 24), mat(0xc34d46));
    seat.position.y = (.38 + .08 + (cushion ? .06 : 0) - actor.position.y) / actor.scale.y;
    const trim = new THREE.Mesh(new THREE.TorusGeometry(.212, .009, 6, 24), mat(0xffcb62));
    trim.rotation.x = Math.PI / 2;
    trim.position.y = .043;
    seat.add(trim);
    p.booster = seat;
    actor.add(seat);
  }
}

export class QuanScene3D {
  constructor(registry, highQuality = true) {
    this.registry = registry;
    this.highQuality = highQuality;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.2, 180);
    this.lighting = createQuanLighting(this.scene, highQuality);
    this.fx = new ParticleFX3D(this.scene);

    this.time = 0;
    this.focusDistance = 0;
    this.focusPoint = new THREE.Vector3();
    this.orbit = 0;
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
    this.guestPool = new Map();
    this.students = new StudentGroup(this, VY_SCALE);
    this.transfers = [];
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
    return ao;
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
    this.coolerMesh.traverse((o) => { if (o.isMesh) { o.receiveShadow = false; } });
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 1.05), mat(PALETTE.woodDark));
    shelf.position.set(0, -0.075, 0);
    this.coolerMesh.add(shelf);
    this._addContactAO(this.coolerMesh, 1.85, 1.45);
    this.coolerMesh.position.set(0.75, 0.06, 6.2);
    this.coolerMesh.visible = false;
    this.houseRoot.add(this.coolerMesh);

    if (this.deliveryGroup) this.scene.remove(this.deliveryGroup);
    this.deliveryGroup = new THREE.Group();
    this.deliveryBoat = this.registry.create("boat_delivery");
    this.deliveryBoat.rotation.y = Math.PI / 2;
    this.deliveryGroup.add(this.deliveryBoat);
    this.deliveryGuest = this.registry.create("guest_woman");
    this.deliveryGuest.position.set(0.1, 0.25, -0.55);
    this.deliveryGuest.rotation.y = -1.08;
    if (this.deliveryGuest.userData.parts?.marketRig) {
      this.deliveryGuest.userData.parts.head.rotation.x = -0.18;
    }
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
      this.guestPool.clear();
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
    this.targetPeekYaw = 0;
    this.targetPeekPitch = 0;
  }

  resetCamera() {
    this.snapCameraBack();
    this.targetZoomScale = 1.0;
  }

  clearDynamic() {
    this.students.clear();
    this.fx.clear();
    this.traumaShake.reset();
    this.playerPop.reset();
    this.playerState.initialized = false;
    this.playerState.yaw = 0;
    this.playerState.servicePose = null;
    this.cheerAt = undefined;
    for (const entry of this.tableEntries.values()) {
      entry.arrivesAt = 0;
      entry.thanksAt = undefined;
    }
    this.transfers.forEach(transfer => transfer.finish());
    this.transfers.length = 0;
    if (this.playerMesh.userData.parts) this.playerMesh.userData.parts.motion = null;
  }

  _serviceGesture(kind, data, snap, reduced) {
    const hand = this.playerMesh.userData.parts?.handAnchor;
    const table = this.tableEntries.get(data.table_id);
    const stove = this.stoveEntries.get(data.stove_id);
    const counter = this.counterEntry?.mesh.userData.parts?.slotAnchors?.[data.slot];
    const boat = kind === "boat_loaded" || kind === "boat_paid";
    const target = boat ? snap?.boat?.boat_pos : counter ? snap?.counter?.pos :
      table ? snap?.tables?.find(t => t.id === data.table_id)?.pos :
        stove ? snap?.stoves?.find(s => s.id === data.stove_id)?.pos : null;
    if (!target) return;
    const [x, z] = this.playerState.initialized ? [this.playerState.x, this.playerState.z] : snap.player.pos;
    const yaw = Math.atan2(target[0]-x, z-target[1]);
    const pose = this.playerState.servicePose = { kind, at: this.time, until: this.time+.38, yaw };
    if (reduced || !hand) return;
    const pickup = kind === "dish_picked" || kind === "counter_picked";
    const source = pickup ? (counter || stove?.mesh.userData.parts?.dishAnchor) : hand;
    const dest = pickup ? hand : counter || table?.mesh.userData.parts?.dishAnchor;
    if (!source?.children.length || (!dest && !boat) || !source.visible) return;
    if (!pickup && !boat && kind !== "served" && kind !== "counter_placed") return;
    const resolve = boat ? () => this.deliveryDishes[data.portions-1] : () => dest.children[0];
    const transfer = new DishTransfer(source.children[0], resolve, this.time, !pickup,
      !pickup && this.playerMesh.userData.parts.marketRig ? hand : null);
    this.transfers.push(transfer);
    if (pickup) pose.receiving = true;
    else pose.releasing = true;
    if (kind === "served") table.arrivesAt = this.time + transfer.duration;
  }

  handleEvents(events, snap, reducedMotion) {
    if (!events || !events.length) return;
    for (const e of events) {
      const d = e.data || {};
      if (e.name === "served") this.students.served(d, snap);
      if (["served", "table_cleaned", "fish_turned", "cook_started", "dish_picked",
          "counter_picked", "counter_placed", "boat_loaded", "boat_paid"].includes(e.name)) {
        this._serviceGesture(e.name, d, snap, reducedMotion);
      }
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
        if (tb && !reducedMotion && !tEntry?.arrivesAt) {
          const pos = this.simToWorld(tb.pos[0], tb.pos[1], .99, this._tmpVec);
          this.fx.burst(pos.x, pos.y, pos.z, 7, e.name === "served" ? 0xfff0b3 : 0xa6f0e4, 2.1, .43, "sparkle", .59);
        }
      } else if (e.name === "paid" || e.name === "boat_paid") {
        if (!reducedMotion && this.cheerAt === undefined) this.cheerAt = this.time;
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

  _returnGuest(entry) {
    if (!entry.guestMesh) return;
    entry.guestMesh.removeFromParent();
    if (!this.guestPool.has(entry.guestKind)) this.guestPool.set(entry.guestKind, []);
    this.guestPool.get(entry.guestKind).push(entry.guestMesh);
    entry.guestMesh = null;
    entry.guestKind = null;
    entry.arrivesAt = 0;
    entry.thanksAt = undefined;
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

  // In the read-only cast scene, frame the same actor already at the table.
  // The camera follows the seat, never the bobbing head or moving wrist.
  _focusGuest(id, orbit, dt, reduced, serving) {
    const host = id === 'ut_vy_quan' ? this.playerMesh : id === 'ba_tu' ? this.baTuMesh : null;
    const boat = id === 'guest_woman';
    const actor = host || (boat ? this.deliveryGuest : [...this.tableEntries.values()].find(e=>e.guestKind === id)?.guestMesh);
    if (!actor) return;
    const center = actor.getWorldPosition(this.focusPoint);
    const child = id === 'guest_girl_mai';
    const height = actor.userData.parts?.rig ? actorHeight(actor) : (this.registry.manifest.models[id]?.targetHeight || 1.5) * actor.scale.y;
    center.y += height * (host || boat ? .55 : child ? .63 : .61);
    if (!host && !boat) center.z += .11;
    const narrow = Math.max(1, .7 / this.camera.aspect);
    const first = this.lastGuest !== id;
    this.orbit = first || reduced ? orbit : damp(this.orbit, orbit, 14, dt);
    this.approach = reduced ? 0 : first ? .135 : damp(this.approach,0,6,dt);
    this.lastGuest = id;
    // Keep the lens on one side of the aisle during the walk. Move the
    // framing towards the table as Vy turns to pass Lan the plate.
    const delivery = serving !== undefined;
    if (delivery) {
      center.x += serving*.65;
      center.z -= serving*.51;
    }
    const azimuth = delivery ? .24+.08*serving : actor.rotation.y + (host ? .24 : boat ? .31 : -.31);
    const angle = azimuth - this.orbit + this.peekYaw;
    const yaw = id === 'ba_tu' ? THREE.MathUtils.clamp(angle,-.35,.27) : angle;
    const pitch = (host ? .12 : boat ? .18 : .22) + this.peekPitch*.57;
    const framing = delivery ? 1 + serving*(.19+.77*Math.max(0,1-this.camera.aspect)) : 1;
    const distance = (host || boat ? height*2.05 : child ? 2.52 : 2.9) * narrow * framing * (this.zoomScale+this.approach);
    const range = distance*Math.cos(pitch);
    this.camera.position.set(center.x + range*Math.sin(yaw),center.y + distance*Math.sin(pitch),center.z + range*Math.cos(yaw));
    this.camera.lookAt(center);
    this.focusDistance = distance;
  }

  update(snap, dt, { reducedMotion = false, paused = false, closeUp = null, orbit = 0, showcase = false, serving } = {}) {
    if (!paused) this.time += dt;
    const meta = snap?.meta || {};
    this.boundsZ = meta.bounds?.z?.[1] || 10;
    const day = Number(snap?.day ?? meta.day ?? 1) || 1;
    this._updateDayProgression(day);

    updatePetitGlobals(this.time, reducedMotion, this._tmpVec.set(0.35, 0.85, 0.42));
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

    // Bà stands in the central aisle for portraits. Keep the in-game station.
    this.baTuMesh.position.x = showcase ? 11 : 13.8;
    if (this.baTuMesh?.userData.anim) this.baTuMesh.userData.anim.update(dt, "idle");
    if (this.baTuMesh?.userData.parts?.marketRig) {
      poseDock(this.baTuMesh.userData.parts, this.time, reducedMotion, { elder: true, pitch: closeUp ? -.1 : -.23, look: closeUp ? .19 : -.17 });
      if (this.cheerAt !== undefined) {
        const elapsed = this.time - this.cheerAt;
        if (reducedMotion || elapsed < 0 || elapsed >= 2.4) this.cheerAt = undefined;
        else celebrate(this.baTuMesh.userData.parts, elapsed, false);
      }
    } else if (this.baTuMesh?.userData.parts?.head) {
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
    const looks = guestLooks(snap?.customers || [], this.tableEntries, snap?.boat, meta.vision?.guests, day, snap?.depth_v4?.tickets);
    // Detach departing guests before filling seats, irrespective of table order.
    for (const [id, entry] of this.tableEntries) {
      if (entry.customerId !== byTable[id]?.id || entry.guestKind !== looks.get(id)) this._returnGuest(entry);
    }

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
      // Keep seated people from stretching whenever their table reacts.
      const accent = byTable[tb.id] ? .17 : 1;
      entry.mesh.scale.set(lerp(1, tbPop.sx, accent), lerp(1, tbPop.sy, accent), lerp(1, tbPop.sz, accent));

      const parts = entry.mesh.userData.parts || {};
      if (parts.upgradeSeat) parts.upgradeSeat.visible = tb.id === "T1" && !!snap?.active_upgrades?.seat;
      if (parts.dirtyGroup) parts.dirtyGroup.visible = !!tb.dirty && !byTable[tb.id];

      const cust = byTable[tb.id];
      if (entry.arrivesAt && (reducedMotion || this.time >= entry.arrivesAt)) {
        if (!reducedMotion && cust?.state === "eating") {
          entry.thanksAt = entry.arrivesAt;
          this.fx.burst(tp.x, 1.03, tp.z+.16, 7, 0xffe79b, 1.9, .47, "sparkle", .55);
        }
        entry.arrivesAt = 0;
      }
      if (cust) {
        const spriteKey = looks.get(tb.id) || "guest_elder";
        entry.customerId = cust.id;
        const child = spriteKey === "guest_girl_mai";
        if (entry.guestKind !== spriteKey) {
          entry.guestMesh = this.guestPool.get(spriteKey)?.pop() || this.registry.create(spriteKey);
          seatGuest(entry.guestMesh, child, parts.upgradeSeat?.visible);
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
          if (gp.marketRig) {
            const shallow = ['ca_loc_nuong_trui','ca_keo_nuong'].includes(dishIdOf(cust));
            gp.foodY = gp.tableY + (shallow ? .134 : .233)*(child ? .77 : .94)/gp.seatedHeight;
            // A waiting diner acknowledges Vy as she approaches the table.
            const dx = this.playerState.x-tb.pos[0], dz = tb.pos[1]-this.playerState.z;
            const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(dx,dz),2,5);
            const friends = child && !angry && !reducedMotion && cust.state === 'waiting'
              ? this.students.friendGaze(cust, tp.x, tp.z) : 0;
            const gaze = lerp(friends, THREE.MathUtils.clamp(Math.atan2(dx,Math.max(.9,dz)), -.41, .41), near);
            if (cust.state !== "eating" || reducedMotion) entry.thanksAt = undefined;
            const thanks = entry.thanksAt === undefined ? Infinity : this.time - entry.thanksAt;
            const eating = cust.state === "eating" && !(entry.arrivesAt > this.time) && thanks >= .51;
            poseDining(gp, this.time, paused ? 0 : dt, child, eating, angry, reducedMotion,
              tb.pos[0]*.73 + tb.pos[1]*.48, gaze, thanks);
          } else if (cust.state === "eating") {
            gp.head.rotation.x = -0.13 + (reducedMotion ? 0 : Math.sin(this.time * 6) * 0.14);
            gp.head.rotation.y = 0;
            const bite = reducedMotion ? 0 : Math.sin(this.time * 4.5);
            if (gp.rightArm) gp.rightArm.rotation.x = -0.85 + bite * 0.22;
          } else if (angry) {
            gp.head.rotation.y = reducedMotion ? 0 : Math.sin(this.time * 12) * 0.24;
            gp.head.rotation.x = -0.35;
          } else {
            gp.head.rotation.y = reducedMotion ? 0 : Math.sin(this.time * 1.4 + tp.x) * 0.18;
            gp.head.rotation.x = -0.29;
            if (gp.rightArm) gp.rightArm.rotation.x = -0.45;
          }
        }
        if (parts.dishAnchor) parts.dishAnchor.position.z = child ? -.159 : -.025;
        entry.dishKey = this._syncDishAnchor(parts.dishAnchor, entry.dishKey, cust.state === "eating" ? dishIdOf(cust) : null, child ? .71 : .87);
      } else {
        this._returnGuest(entry);
        entry.customerId = null;
        entry.dishKey = this._syncDishAnchor(parts.dishAnchor, entry.dishKey, null);
      }
    }
    for (const [id, entry] of this.tableEntries) {
      if (!seenTables.has(id)) {
        this._returnGuest(entry);
        this.houseRoot.remove(entry.mesh);
        this.tableEntries.delete(id);
      }
    }

    // Ghe Dì Sáu Ngày 2
    if (snap?.boat && this.deliveryGroup) {
      const boat = snap.boat;
      const atDock = snap.phase_tick >= boat.arrival && snap.phase_tick < boat.departure;
      this.deliveryGroup.visible = atDock;
      // Dì Sáu can also have a named table order on the same evening.
      this.deliveryGuest.visible = ![...looks.values()].includes("guest_woman");
      if (atDock) {
        if (this.deliveryGuest.userData.parts?.marketRig) {
          poseDock(this.deliveryGuest.userData.parts, this.time, reducedMotion, { greeting: true, pitch: -.18, offset: 1.7 });
        }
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
      this.playerState.x = damp(this.playerState.x, tx, 20, paused ? 0 : dt);
      this.playerState.z = damp(this.playerState.z, tz, 20, paused ? 0 : dt);
      const dx = this.playerState.x - prevX;
      const dzSim = this.playerState.z - prevZ;
      const moveDist = Math.hypot(dx, dzSim);
      const speed = dt > 0 ? moveDist / dt : 0;
      this.playerState.moving = !paused && speed > .11;

      const gesture = this.playerState.servicePose;
      const interacting = !paused && gesture?.until > this.time && speed < .9;
      if (this.playerState.moving || interacting) {
        const targetYaw = interacting ? gesture.yaw : Math.atan2(dx, -dzSim);
        let diff = targetYaw - this.playerState.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerState.yaw += reducedMotion ? diff : diff * (1 - Math.exp(-16 * dt));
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
      } else if (parts.marketRig) {
        this.playerMesh.scale.lerp(this._tmpProj.setScalar(VY_SCALE), .83);
        poseService(parts, this.time, paused ? 0 : dt, speed, !!handDishId, this.playerState.servicePose, reducedMotion);
      } else if (parts.hasSkinnedMesh) {
        if (parts.head) parts.head.rotation.x = -0.19;
        // Giữ tay đỡ sát đáy đĩa khi đi, thả khuỷu về tư thế nghỉ sau khi giao.
        const hop = this.playerState.moving && !reducedMotion ? Math.abs(Math.sin(this.playerState.stride)) * 0.055 : 0;
        this.playerMesh.position.y += hop;
        this.playerMesh.rotation.z = this.playerState.moving && !reducedMotion ? Math.sin(this.playerState.stride) * 0.045 : 0;
        if (parts.leftLeg) parts.leftLeg.rotation.x = swing;
        if (parts.rightLeg) parts.rightLeg.rotation.x = -swing;
        if (parts.shinL) parts.shinL.rotation.x = Math.max(0, swing) * 0.45;
        if (parts.shinR) parts.shinR.rotation.x = Math.max(0, -swing) * 0.45;
        if (handDishId) {
          if (parts.leftArm) parts.leftArm.rotation.set(-0.85, 0, 0.58);
          if (parts.rightArm) parts.rightArm.rotation.set(-0.85, 0, -0.58);
          if (parts.forearmL) parts.forearmL.rotation.x = -0.74;
          if (parts.forearmR) parts.forearmR.rotation.x = -0.74;
        } else if (this.playerState.servicePose && this.playerState.servicePose.until > this.time) {
          if (parts.forearmL) parts.forearmL.rotation.x = -0.28;
          if (parts.forearmR) parts.forearmR.rotation.x = -0.28;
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
        } else if (this.playerState.servicePose && this.playerState.servicePose.until > this.time) {
          if (parts.leftArm) parts.leftArm.rotation.x = -0.9;
          if (parts.rightArm) parts.rightArm.rotation.x = -1.1 + Math.sin(this.time * 24) * 0.35;
        } else {
          if (parts.leftArm) parts.leftArm.rotation.x = -swing * 0.7;
          if (parts.rightArm) parts.rightArm.rotation.x = swing * 0.7;
        }
      }
      this.playerState.handDish = this._syncDishAnchor(parts.handAnchor, this.playerState.handDish, handDishId, parts.marketRig ? 0.39 : 0.58);
    }

    this.students.update(snap, dt, { paused, reducedMotion, showcase });
    for (let i = this.transfers.length-1; i >= 0; i--) {
      if (!this.transfers[i].update(this.time, reducedMotion)) this.transfers.splice(i,1);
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
    // Góc nhìn 3/4 ấm cúng hơi chéo (điện ảnh hơn chính diện phẳng nhưng vẫn thấy trọn bếp, quầy và 4 bàn)
    const aspectFit = Math.max(0.93, (1.64 / this.camera.aspect) ** 0.72);
    const baseDist = 21.4 * this.zoomScale * aspectFit;
    const baseElev = 0.55 + this.peekPitch;
    const baseYaw = 0.14 + this.peekYaw;
    const horizDist = Math.cos(baseElev) * baseDist;
    const sh = this.traumaShake.step(dt, reducedMotion);
    this.camera.position.set(
      lookCenter.x + Math.sin(baseYaw) * horizDist + sh.x,
      lookCenter.y + Math.sin(baseElev) * baseDist + sh.y,
      lookCenter.z + Math.cos(baseYaw) * horizDist
    );
    this.camera.lookAt(lookCenter.x + sh.x * 0.3, lookCenter.y + 0.18 + sh.y * 0.3, lookCenter.z);
    if (sh.roll !== 0) this.camera.rotation.z += sh.roll;
    this.focusDistance = 0;
    if (closeUp) this._focusGuest(closeUp,orbit,dt,reducedMotion,serving);
    else this.lastGuest = null;

    const durationTicks = (meta.duration_s || 180) * 60;
    const progress = snap?.time_left_ticks !== undefined
      ? 1 - Math.max(0, Math.min(1, snap.time_left_ticks / durationTicks))
      : 0.5;
    this.lighting.update(progress, this.time, Math.min(1, cookingCount * 0.65), reducedMotion, day);
    this.fx.update(paused ? 0 : dt, reducedMotion);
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
    const add = (id, mesh, centerY = 1.13) => {
      if (!mesh?.parent || !mesh.visible) return;
      const head = mesh.userData.parts?.head;
      const center = this._tmpVec;
      if (mesh.userData.parts?.marketRig) head.localToWorld(center.set(0, .17, .035));
      else if (head?.isObject3D && !head.isBone) head.getWorldPosition(center);
      else mesh.localToWorld(center.set(0, centerY, 0));
      const a = this._projectPoint(this._tmpProj.copy(center).addScaledVector(this.camera.up, 0.52), width, height);
      const b = this._projectPoint(this._tmpProj.copy(center).addScaledVector(this.camera.up, -0.49), width, height);
      const r = Math.max(13, Math.abs(b.y - a.y) * 0.6);
      if (a.visible && b.visible && a.x >= -r && a.x <= width + r && b.y >= -r && a.y <= height + r) {
        faces[id] = { x: (a.x + b.x) / 2 - r, y: Math.min(a.y, b.y) - 4, w: r * 2, h: Math.abs(a.y - b.y) + 9 };
      }
    };
    add("player", this.playerMesh);
    add("ba_tu", this.baTuMesh);
    // The compact HUD can place an expanded T2 ticket below the diner on
    // a narrow phone. Protect both faces using the existing occupied list.
    for (const { actor, feet } of this.students.pupils) add(actor.id, feet, .87);
    if (this.deliveryGroup?.visible) add("boat", this.deliveryGuest);
    for (const [id, entry] of this.tableEntries) {
      add(id, entry.guestMesh);
      if (faces[id]) {
        faces[id].guestName = GUEST_NAMES[entry.guestKind];
        faces[id].actorId = entry.guestKind;
      }
    }
    return faces;
  }

  dispose() {
    this.students.dispose();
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
