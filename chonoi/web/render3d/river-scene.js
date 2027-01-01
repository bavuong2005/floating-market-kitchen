import { actorHeight } from './character-rig.js';
import { CAST, albumLayout } from "../cast.js";
import { poseDock, poseSwim, poseAlbum } from "./character-motion.js";
import { actorShadows, jettyDetails, riverbank, veranda } from "./riverbank.js";
import { disposeDetails } from "./scenery.js";
import { makeRiverGarden } from "./river-garden.js";
import * as THREE from "../vendor/three.module.min.js";
import { createRiverLighting } from "./lighting.js";
import { ParticleFX3D } from "./fx3d.js";
import { TraumaShake3D, SquashPop } from "./feel3d.js";
import { PALETTE, mat } from "./procedural-models.js";
import {
  getPastelGrassTexture,
  getSoftGlowSpriteTexture,
} from "./painted-textures.js";
import {
  createPetitWaterMaterial,
  createPetitSkyMaterial,
  createSoftGodRayMaterial,
  createSandyRiverbedMaterial,
  applyPetitMaterial,
  createInstancedGrassMaterial,
  updatePetitGlobals,
} from "./petit-shaders.js";

/**
 * Cảnh 3D Buổi Sáng — Sông Nước chuẩn phong cách Petit Planet (HoYoverse):
 * - Bầu trời Pastel Sky Dome GLSL (bình minh hồng đào -> trưa nắng trong) + Mây 3D bồng bềnh trôi chậm.
 * - Mặt sông GLSL Stylized Water Shader (sóng Gerstner, phản chiếu trời Fresnel, lấp lánh nắng,
 *   caustics Voronoi thời gian thực và bọt sóng trắng ôm dọc bờ cát cong & quanh bến).
 * - Địa hình bờ sông cong mềm uốn lượn có bãi cát vàng kem + đồi cỏ xanh cốm + cụm bụi hoa +
 *   cây dừa 12 tàu mập mạp + 7 ngôi nhà chòi ven sông thủ công có cửa sổ phát sáng.
 * - Camera 2 tư thế mượt: góc nghiêng ~17° khi ở mặt nước -> góc cắt ngang dưới nước khi lặn sâu.
 */

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function shoreCurveZ(x) {
  return -8.2 + Math.sin(x * 0.14) * 1.45 + Math.cos(x * 0.065 + 1.2) * 0.95;
}

// Batch the repeated market details by shape, with a colour per instance.
function addBatch(parent, geometry, items) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.83 }), items.length);
  const obj = new THREE.Object3D();
  items.forEach(([x, y, z, sx, sy, sz, color, tilt = 0, yaw = 0], i) => {
    obj.position.set(x, y, z);
    obj.scale.set(sx, sy, sz);
    obj.rotation.set(0, yaw, tilt);
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
    mesh.setColorAt(i, new THREE.Color(color));
  });
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function dressSampan(boat, stripe = 0xd62f19) {
  const cargo = [], bamboo = [], stripes = [];
  // A curved, striped canvas over the stern.
  for (const x of [-1.06, -0.04]) {
    for (const z of [-0.31, 0.31]) bamboo.push([x, 0.91, z, 0.025, 1.16, 0.025, 0x713e21]);
  }
  for (let i = 0; i < 9; ++i) {
    stripes.push([-1.19 + i * 0.16, 1.14, 0, 0.62, 0.161, 0.53, i % 2 ? 0xffe8ad : stripe, Math.PI / 2]);
  }
  addBatch(boat, new THREE.CylinderGeometry(1, 1, 1, 16, 1, true, 0, Math.PI), stripes);
  // Rotating the cylinder about Z maps local +X onto world +Y.
  bamboo.push([1.13, 1.36, 0, 0.023, 2.02, 0.023, 0x704227, -0.09]);
  bamboo.push([1.42, 2.25, 0, 0.018, 0.44, 0.018, 0x704227, Math.PI / 2]);
  bamboo.push([1.61, 2.09, 0, 0.009, 0.34, 0.009, 0x704227]);
  addBatch(boat, new THREE.CylinderGeometry(1, 1, 1, 7), bamboo);
  // Cây bẹo treo dứa, trên ghe có dưa hấu, cam và thanh long.
  cargo.push([1.61, 1.84, 0, 0.12, 0.18, 0.12, 0xff9808]);
  for (let k = -2; k <= 2; k++) cargo.push([1.61 + k * 0.04, 2.03, 0, 0.035, 0.13, 0.035, 0x419450, -k * 0.4]);
  for (const [x, color] of [[0.17, 0x418436], [0.55, 0xff8506], [0.91, 0xf4264a]]) {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      cargo.push([x + 0.09 * Math.sin(a), 0.49 + i * 0.052, 0.28 * Math.cos(a), 0.14, 0.145, 0.14, color]);
    }
  }
  addBatch(boat, new THREE.SphereGeometry(1, 10, 7), cargo);
}

function bankHeightAt(wx, wz) {
  const sz = shoreCurveZ(wx);
  const frac = THREE.MathUtils.clamp((wz - (sz - 24.0)) / 26.4, 0, 1);
  if (frac > 0.80) {
    const t = (frac - 0.80) / 0.20;
    return lerp(0.16, -3.2, t * t);
  }
  const hill = Math.pow(1.0 - frac / 0.80, 0.78) * 2.6;
  const undulate = Math.sin(wx * 0.12) * 0.48 + Math.cos(wx * 0.23 + wz * 0.18) * 0.34;
  return 0.16 + hill + undulate * (1.0 - frac);
}

export class RiverScene3D {
  constructor(registry, highQuality = true) {
    this.registry = registry;
    this.highQuality = highQuality;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.2, 320);
    this.lighting = createRiverLighting(this.scene, highQuality);
    this.fx = new ParticleFX3D(this.scene);

    this.time = 0;
    this.zoomZ = 17.5;
    this.targetZoomZ = 17.5;
    this.camLookAheadX = 2.6;
    this.camPosX = 11.2;
    this.camPosY = 3.75;
    this.camPosZ = 21.3;
    this.camInitialized = false;
    this.traumaShake = new TraumaShake3D({ decay: 2.2, maxOffset: 0.45, maxRoll: 0.024 });
    this.playerPop = new SquashPop();
    this.catchPulse = { active: false, t: 0, x: 0, y: 0, color: 0x9ef0ff };

    // Scratch objects tái sử dụng mỗi khung hình (tránh cấp phát rác GC ở 60-120 FPS)
    this._tmpObj = new THREE.Object3D();
    this._tmpSunDir = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._colTopB = new THREE.Color(0x1c69db);
    this._colMidB = new THREE.Color(0x55aef7);
    this._colHorB = new THREE.Color(0xb9e7ff);
    this._colCloudLitA = new THREE.Color(0xfff0d8);
    this._colCloudLitB = new THREE.Color(0xffffff);
    this._colCloudMidA = new THREE.Color(0xf394a8);
    this._colCloudMidB = new THREE.Color(0xdbeeff);
    this._colCloudShA = new THREE.Color(0x6b4785);
    this._colCloudShB = new THREE.Color(0x729fd8);
    this._popOut = { sx: 1, sy: 1, sz: 1 };

    this.playerMesh = null;
    this.playerState = { x: 2, y: 0, vx: 0, vy: 0, facingX: 1, divePitch: 0, swimPhase: 0, pose: null, initialized: false };
    this.nodeMeshes = new Map();
    this.fishMeshes = new Map();
    this.monsterMeshes = new Map();
    this.clouds = [];
    this.bubbleCooldown = 0;
    this.leafCooldown = 0;

    this._buildEnvironment();
    // Reuse the same fittings when GLB assets replace procedural hulls.
    this.fittings = [0xd62f19, 0x07777a, 0xe87c16].map(color => {
      const group = new THREE.Group();
      dressSampan(group, color);
      return group;
    });
    const groves = riverbank(shoreCurveZ, bankHeightAt);
    this.jetty = jettyDetails();
    this.feet = actorShadows();
    groves.add(this.jetty, this.feet);
    this.verandas = [0,1,2].map(veranda);
    groves.traverse(obj => obj.layers.enable(1));
    this.groves = groves;
    this.scene.add(groves);
    this._buildSceneryProps();
    this._buildPlayer();
    this._buildIndicators();
    this._buildStoryActors();

    this.unsubscribe = registry.onUpdate((assetId) => this._rebuildAsset(assetId));
  }

  _buildEnvironment() {
    // 1. Bầu trời Mây vẽ tay Ghibli Sky Dome GLSL (bật layer 1 để phản chiếu trực tiếp xuống mặt sông gương!)
    this.skyMat = createPetitSkyMaterial(false);
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), this.skyMat);
    this.skyDome.layers.enable(1);
    this.scene.add(this.skyDome);

    // 2. Mặt nước GLSL Stylized Water Shader chuẩn Petit Planet (KHÔNG vạch thẳng cứng!)
    const waterGeo = new THREE.PlaneGeometry(176, 54, 128, 36);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = createPetitWaterMaterial({ isNight: false, shoreZ: -8.2, opacity: 0.88 });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.set(50, 0, -4);
    this.scene.add(this.waterMesh);
    this.mirrorSky = new THREE.Color(0x258998);
    this.mirror = new THREE.PerspectiveCamera();
    this.reflection = new THREE.WebGLRenderTarget(448, 252);
    this.lastMirrorTime = -1;
    this.scene.children.filter(obj => obj.isLight).forEach(light => light.layers.enable(1));

    // 3. Địa hình bờ sông cong uốn lượn tự nhiên (bãi cát vàng kem -> đồi cỏ xanh cốm mập mạp!)
    const bankW = 176, bankD = 26, segX = 110, segZ = 22;
    const bankGeo = new THREE.PlaneGeometry(bankW, bankD, segX, segZ);
    bankGeo.rotateX(-Math.PI / 2);
    const pos = bankGeo.attributes.position;
    const uvs = bankGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i); // -bankD/2 (sau xa) .. +bankD/2 (phía mép nước)
      const wx = lx + 50;
      const frac = (lz + bankD * 0.5) / bankD; // 0 = phía sau xa, 1 = sát mép nước
      const shoreZ = shoreCurveZ(wx);
      // Đặt hàng mép trước bám sát đường bờ cong shoreCurveZ(wx)!
      const wz = lerp(shoreZ - 24.0, shoreZ + 2.4, frac);
      pos.setZ(i, wz);

      // Chiều cao bờ: lặn êm xuống đáy dưới nước ở mép trước (frac > 0.80), vồng thành đồi cỏ mềm phía sau
      let y;
      if (frac > 0.80) {
        const t = (frac - 0.80) / 0.20;
        y = lerp(0.16, -3.2, t * t);
      } else {
        const hill = Math.pow(1.0 - frac / 0.80, 0.78) * 2.6;
        const undulate = Math.sin(wx * 0.12) * 0.48 + Math.cos(wx * 0.23 + wz * 0.18) * 0.34;
        y = 0.16 + hill + undulate * (1.0 - frac);
      }
      pos.setY(i, y);
      // UV dọc khớp CanvasTexture flipY=true: v=1 là đỉnh đồi cỏ xanh cốm, v=0.18 là bãi cát vàng kem, v=0 là đáy cát ướt!
      uvs.setXY(i, wx / 14.0, 1.0 - frac);
    }
    bankGeo.computeVertexNormals();
    const bankMat = new THREE.MeshStandardMaterial({
      map: getPastelGrassTexture(),
      roughness: 0.86,
      metalness: 0.0,
    });
    applyPetitMaterial(bankMat, { rimColor: 0xfff5c2, rimStrength: 0.25, shadowLift: 0x3b6e4d, liftAmount: 0.24 });
    this.bankMesh = new THREE.Mesh(bankGeo, bankMat);
    this.bankMesh.position.set(50, 0, 0);
    this.bankMesh.receiveShadow = true;
    this.scene.add(this.bankMesh);

    // 4. Đáy sông cát vàng ấm có lưới Caustics Voronoi GLSL
    const bedGeo = new THREE.PlaneGeometry(176, 48, 60, 14);
    bedGeo.rotateX(-Math.PI / 2);
    const bpos = bedGeo.attributes.position;
    for (let i = 0; i < bpos.count; i++) {
      const bx = bpos.getX(i), bz = bpos.getZ(i);
      bpos.setY(i, Math.sin(bx * 0.48) * 0.22 + Math.cos(bz * 0.32 + bx * 0.05) * 0.18);
    }
    bedGeo.computeVertexNormals();
    this.bedMat = createSandyRiverbedMaterial();
    const bedMesh = new THREE.Mesh(bedGeo, this.bedMat);
    bedMesh.position.set(50, -31.35, -5);
    this.scene.add(bedMesh);

    // Phông nước sâu chuyển sắc ngọc bích sáng -> xanh lam sâu (mờ mịn mép trên để hòa vào đáy cát không lộ vạch!)
    const uwCanvas = document.createElement("canvas");
    uwCanvas.width = 64; uwCanvas.height = 256;
    const ug = uwCanvas.getContext("2d");
    const ugrad = ug.createLinearGradient(0, 0, 0, 256);
    ugrad.addColorStop(0.0, "rgb(89, 225, 213)");
    ugrad.addColorStop(0.10, "rgb(43, 179, 188)");
    ugrad.addColorStop(0.32, "rgba(22, 123, 165, 1.0)");
    ugrad.addColorStop(0.70, "rgba(22, 74, 126, 1.0)");
    ugrad.addColorStop(1.0, "rgba(18, 31, 76, 1.0)");
    ug.fillStyle = ugrad;
    ug.fillRect(0, 0, 64, 256);
    const uwTex = new THREE.CanvasTexture(uwCanvas);
    uwTex.colorSpace = THREE.SRGBColorSpace;
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 36),
      new THREE.MeshBasicMaterial({ map: uwTex, fog: false })
    );
    backWall.position.set(50, -17.5, -24);
    this.scene.add(backWall);
    this.deepBackdrop = backWall;

    this.garden = makeRiverGarden(this.scene);

    // 6. Tia nắng xuyên nước mềm bằng GLSL Shader (0 viền vuông!)
    this.godRayMat = createSoftGodRayMaterial();
    this.godRays = new THREE.Group();
    for (let x = 6; x <= 96; x += 10) {
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 34), this.godRayMat);
      ray.position.set(x, -15.7, -2.5 - (x % 3));
      ray.rotation.z = -0.37 + 0.07 * Math.sin(x);
      this.godRays.add(ray);
    }
    this.godRays.visible = this.highQuality;
    this.scene.add(this.godRays);

    // 7. Hệ sinh thái dưới nước nhiều tầng chiều sâu (Parallax ridges, rong mềm, đàn cá nền & hạt phù du lấp lánh!)
    this._buildUnderwaterEcosystem();
  }

  _buildUnderwaterEcosystem() {
    // Đàn cá nền tí hon 45 con lấp lánh bơi tầng trung (1 draw call InstancedMesh!)
    const miniFishGeo = new THREE.BufferGeometry();
    miniFishGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      0.28,0,0, 0.04,0.11,0, -0.16,0,0, 0.04,-0.08,0, -0.3,0.1,0, -0.3,-0.09,0,
    ], 3));
    miniFishGeo.setIndex([0,1,2, 0,2,3, 2,4,5]);
    const miniFishMat = new THREE.MeshBasicMaterial({ color: 0x2b808c, side: THREE.DoubleSide, fog: false });
    this.ambientFishCount = 45;
    this.ambientFish = new THREE.InstancedMesh(miniFishGeo, miniFishMat, this.ambientFishCount);
    this.ambientFishData = [];
    for (let i = 0; i < this.ambientFishCount; i++) {
      const shoal = i % 3;
      this.ambientFishData.push({
        x: shoal * 33 + 11 + (i * 2.7) % 10,
        y: -5.2 - shoal * 5.5 - (i % 5) * 0.54,
        z: -5.2 - (i % 4) * 1.7,
        speed: (shoal % 2 === 0 ? 1 : -1) * (0.93 + (i % 4) * 0.025),
        phase: i * 1.13,
        scale: 0.72 + (i % 4) * 0.16,
      });
    }
    this.ambientFish.frustumCulled = false;
    this.scene.add(this.ambientFish);

    // 260 hạt phù du ánh sáng trôi chậm trong tia nắng xuyên nước
    const moteCount = 260;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (i * 3.97) % 104 - 2;
      motePos[i * 3 + 1] = -0.8 - ((i * 7.31) % 28);
      motePos[i * 3 + 2] = -1.2 - ((i * 2.17) % 11);
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    this.planktonPoints = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        map: getSoftGlowSpriteTexture(),
        color: 0xdffff6,
        size: 0.24,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.scene.add(this.planktonPoints);
  }

  _buildSceneryProps() {
    if (this.sceneryGroup) {
      this.sceneryGroup.traverse(obj => { if (obj.isInstancedMesh) obj.dispose(); });
      this.scene.remove(this.sceneryGroup);
    }
    this.sceneryGroup = new THREE.Group();
    this.clouds = [];

    // Bến gỗ lùi nhẹ về Z = -2.2 để Út Vy bơi thoáng ngay trước bến (không bị xuyên sàn gỗ!)
    this.dockMesh = this.registry.create("dock");
    this.dockMesh.position.set(2, 0, -2.2);
    this.sceneryGroup.add(this.dockMesh);

    // 7 ngôi nhà chòi ven sông thủ công Petit Planet (mái lá, bạt sọc, mái san hô có cửa sổ sáng & đèn lồng)
    const hutIds = ["river_hut_thatch", "river_hut_striped", "river_hut_coral", "river_hut_thatch", "river_hut_striped", "river_hut_coral", "river_hut_thatch"];
    [8.95, 19, 31, 46, 62, 78, 93].forEach((hx, i) => {
      const sz = shoreCurveZ(hx);
      const hut = this.registry.create(hutIds[i % hutIds.length]);
      if (hut.userData.isGlb && !hut.userData.isExternal) hut.add(this.verandas[i % 3].clone());
      hut.position.set(hx, -0.15, sz - 1.16);
      hut.rotation.y = (i % 2 === 0 ? -0.23 : 0.34);
      hut.scale.setScalar([1.08, 0.84, 1.14, 0.9, 1.03, 1.17, 0.86][i]);
      this.sceneryGroup.add(hut);
    });

    // Hàng cây dừa miền Tây 12 tàu mập mạp uốn cong dọc đồi cỏ (lọt trọn tán lá vào khung hình!)
    for (let x = -7.8; x <= 108; x += 6.87) {
      const sz = shoreCurveZ(x);
      const palm = this.registry.create("palm_tree");
      palm.scale.setScalar(0.72 + ((Math.abs(x) * 13) % 5) * 0.14);
      const pz = sz - 5.1 - ((Math.abs(x) * 7) % 4);
      palm.position.set(x, bankHeightAt(x,pz)-0.17, pz);
      palm.rotation.y = (x * 0.9) % (Math.PI * 2);
      this.sceneryGroup.add(palm);
    }

    // 1.800 cụm cỏ 3 nhánh mềm xốp uốn theo gió rải khắp sườn đồi (thay lá cỏ đơn nhọn -> mềm mịn như Petit Planet!)
    const grassCount = this.highQuality ? 450 : 180;
    const tuftPos = [], tuftUv = [], tuftIdx = [];
    let tOff = 0;
    const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
    for (let k = 0; k < 3; k++) {
      const a = angles[k], ca = Math.cos(a), sa = Math.sin(a);
      const lean = (k - 1) * 0.06;
      const w0 = 0.13, w1 = 0.08, h1 = 0.18, h2 = 0.34;
      const verts = [
        [-w0 * ca, 0, -w0 * sa, 0, 0],
        [ w0 * ca, 0,  w0 * sa, 1, 0],
        [-w1 * ca + lean, h1, -w1 * sa + lean * 0.5, 0.15, 0.55],
        [ w1 * ca + lean, h1,  w1 * sa + lean * 0.5, 0.85, 0.55],
        [lean * 1.9, h2, lean * 1.1, 0.5, 1.0],
      ];
      for (const [vx, vy, vz, vu, vv] of verts) {
        tuftPos.push(vx, vy, vz);
        tuftUv.push(vu, vv);
      }
      tuftIdx.push(tOff, tOff + 1, tOff + 2, tOff + 1, tOff + 3, tOff + 2, tOff + 2, tOff + 3, tOff + 4);
      tOff += 5;
    }
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute("position", new THREE.Float32BufferAttribute(tuftPos, 3));
    bladeGeo.setAttribute("uv", new THREE.Float32BufferAttribute(tuftUv, 2));
    bladeGeo.setIndex(tuftIdx);
    bladeGeo.computeVertexNormals();
    const grassInst = new THREE.InstancedMesh(bladeGeo, createInstancedGrassMaterial(), grassCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < grassCount; i++) {
      const gx = -12 + ((i * 7.319) % 126);
      const sz = shoreCurveZ(gx);
      const gz = sz - 4.4 - ((i * 3.173) % 16.5);
      const gy = bankHeightAt(gx, gz) - 0.03;
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, (i * 1.618) % Math.PI, ((i % 5) - 2) * 0.04);
      const s = 0.72 + (i % 4) * 0.16;
      dummy.scale.set(s * 1.15, s * (0.78 + (i % 3) * 0.16), s * 1.15);
      dummy.updateMatrix();
      grassInst.setMatrixAt(i, dummy.matrix);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    this.sceneryGroup.add(grassInst);

    // Đá cuội tròn ven mép bãi cát cho bờ sông sống động tự nhiên
    const pebbleMat = applyPetitMaterial(mat(0xc9b89c, { roughness: 0.84 }), { rimColor: 0xfff0cc, shadowLift: 0x5c524a });
    const pebbleGeo = new THREE.DodecahedronGeometry(0.24, 1);
    const pebbleInst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, 90);
    for (let i = 0; i < 90; i++) {
      const px = -6 + i * 1.28 + Math.sin(i * 4.1) * 0.4;
      const pz = shoreCurveZ(px) - 0.35 + Math.cos(i * 2.7) * 0.65;
      const py = bankHeightAt(px, pz) + 0.02;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(i * 0.5, i * 1.1, i * 0.3);
      dummy.scale.set(1.2 + (i % 3) * 0.4, 0.52, 0.9 + (i % 2) * 0.35);
      dummy.updateMatrix();
      pebbleInst.setMatrixAt(i, dummy.matrix);
    }
    pebbleInst.instanceMatrix.needsUpdate = true;
    this.sceneryGroup.add(pebbleInst);

    // Mây 3D cũ được thay bằng lớp mây Ghibli sắc nét trực tiếp trong Sky Dome Shader;
    // bổ sung vài vệt gió mảnh bay ngang mặt sông (wind streaks kiểu hoạt hình Ghibli).
    this.windStreaks = [];
    const streakGeo = new THREE.PlaneGeometry(3.4, 0.055);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xfffdf5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Mesh(streakGeo, streakMat);
      const sx = -8 + i * 11.5;
      const sy = 1.4 + (i % 4) * 1.15;
      const sz = -2.2 - (i % 3) * 2.6;
      s.position.set(sx, sy, sz);
      s.userData = { speed: 2.2 + (i % 3) * 0.75, baseY: sy, phase: i * 1.7 };
      this.sceneryGroup.add(s);
      this.windStreaks.push(s);
    }

    for (const [x, yaw] of [[-2, -0.45], [12.6, 0.34], [37, -0.2], [67, 0.3], [87, -0.4]]) {
      const boat = this.registry.create("boat");
      boat.add(this.fittings[yaw > 0 ? 1 : 2].clone());
      boat.position.set(x, -0.1, shoreCurveZ(x) + 2.4);
      boat.rotation.y = yaw;
      this.sceneryGroup.add(boat);
    }
    this.sceneryGroup.traverse(obj => obj.layers.enable(1));
    this.scene.add(this.sceneryGroup);
  }

  _buildPlayer() {
    if (this.playerMesh) this.scene.remove(this.playerMesh);
    this.playerMesh = this.registry.create("ut_vy_river");
    this.playerMesh.scale.setScalar(1.22);
    this.scene.add(this.playerMesh);
  }

  _buildIndicators() {
    this.interactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.24, 28),
      new THREE.MeshBasicMaterial({ color: 0xffe478, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false })
    );
    this.interactRing.visible = false;
    this.scene.add(this.interactRing);

    // Vòng gợn sóng quanh Út Vy khi bơi trên mặt nước
    this.swimRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.85, 28),
      new THREE.MeshBasicMaterial({ color: 0xebfcff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
    );
    this.swimRipple.rotation.x = -Math.PI / 2;
    this.swimRipple.visible = false;
    this.scene.add(this.swimRipple);

    // Vòng xung bắt cá phản hồi tức thì bán kính bắt khi nhấn Space
    this.catchPulseMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: 0x9ef0ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    this.catchPulseMesh.visible = false;
    this.scene.add(this.catchPulseMesh);

    // Hạt bụi nắng vàng nhẹ trôi lững lờ quanh bến & bãi cát (1 draw call)
    const sunMoteCount = 42;
    const smPos = new Float32Array(sunMoteCount * 3);
    for (let i = 0; i < sunMoteCount; i++) {
      smPos[i * 3] = -4 + Math.random() * 108;
      smPos[i * 3 + 1] = 0.8 + Math.random() * 5.2;
      smPos[i * 3 + 2] = -9 + Math.random() * 10;
    }
    const smGeo = new THREE.BufferGeometry();
    smGeo.setAttribute("position", new THREE.BufferAttribute(smPos, 3));
    this.sunMotes = new THREE.Points(smGeo, new THREE.PointsMaterial({
      color: 0xfff3c4,
      map: getSoftGlowSpriteTexture(),
      size: 0.42,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.scene.add(this.sunMotes);

    this.tideBand = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 8),
      new THREE.MeshBasicMaterial({ color: 0x9ef7ea, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    this.tideBand.visible = false;
    this.scene.add(this.tideBand);

    // Cổng cọc tre / gỗ chìm Ngày 2: hiện rõ khi con nước rút (snap.flood === false) để không bị cảm giác "tường vô hình"!
    this.tideGateGroup = new THREE.Group();
    const gateWood = applyPetitMaterial(mat(0x6d4a2f, { roughness: 0.88 }), { rimColor: 0xffe4b2, shadowLift: 0x1e4a58 });
    const gateWarn = new THREE.MeshBasicMaterial({ color: 0xffb366, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    for (let i = -2; i <= 2; i++) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 8.2, 8), gateWood);
      stake.position.set(0, 0, i * 0.55);
      this.tideGateGroup.add(stake);
    }
    for (const cy of [-2.4, 0, 2.4]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.8, 8), gateWood);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(0, cy, 0);
      this.tideGateGroup.add(bar);
    }
    const gateGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 8.0), gateWarn);
    gateGlow.rotation.y = Math.PI / 2;
    this.tideGateGroup.add(gateGlow);
    this.tideGateGroup.visible = false;
    this.scene.add(this.tideGateGroup);

    // Phao tre đánh dấu ranh giới trái/phải của khúc sông (x = 0 và x = 100)
    const buoyWood = applyPetitMaterial(mat(0xb8844c, { roughness: 0.82 }), { rimColor: 0xfff0c2 });
    const buoyTip = mat(0xe86b58, { emissive: 0xd95643, emissiveIntensity: 0.25 });
    this.buoys = new THREE.Group();
    this.scene.add(this.buoys);
    for (const bx of [-0.7, 100.7]) {
      const buoy = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.4, 8), buoyWood);
      post.position.y = -0.35;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), buoyTip);
      cap.position.y = 0.85;
      buoy.add(post, cap);
      buoy.position.set(bx, 0, 0);
      this.buoys.add(buoy);
    }
  }

  _buildStoryActors() {
    if (this.storyGroup) this.scene.remove(this.storyGroup);
    this.storyGroup = new THREE.Group();
    this.albumActors = new Map();
    this.albumShadow = actorShadows([[2, -2]]);
    this.storyGroup.add(this.albumShadow);

    this.menuBoat = this.registry.create("boat");
    this.menuBoat.add(this.fittings[0]);
    this.menuBoat.position.set(5.65, -0.09, -0.6);
    this.menuBoat.rotation.y = -0.22;
    this.storyGroup.add(this.menuBoat);

    // Bà Tư & Út Vy trò chuyện trên bến gỗ (khớp tọa độ bến mới Z = -2.2)
    this.dialogueBaTu = this.registry.create("ba_tu");
    this.dialogueBaTu.position.set(1.3, 0.49, -2.05);
    this.dialogueBaTu.rotation.y = 0.31;
    this.storyGroup.add(this.dialogueBaTu);

    this.dialogueVy = this.registry.create("ut_vy_quan");
    this.dialogueVy.position.set(2.68, 0.49, -1.95);
    this.dialogueVy.rotation.y = this.dialogueVy.userData.isExternal ? -0.29 : -0.58;
    this.storyGroup.add(this.dialogueVy);

    const lotus = this.registry.create("bong_sung");
    lotus.position.set(7.4, 0.02, 1.0);
    lotus.scale.setScalar(1.25);
    this.storyGroup.add(lotus);

    this.storyGroup.visible = false;
    this.storyGroup.traverse(obj => obj.layers.enable(1));
    this.scene.add(this.storyGroup);
  }

  _rebuildAsset(assetId) {
    this.lastMirrorTime = -1;
    if (assetId === "*") {
      this._buildSceneryProps();
      this._buildPlayer();
      this._buildStoryActors();
      for (const [, entry] of this.fishMeshes) this.scene.remove(entry.mesh);
      this.fishMeshes.clear();
      for (const [, entry] of this.nodeMeshes) this.scene.remove(entry.mesh);
      this.nodeMeshes.clear();
      for (const [, entry] of this.monsterMeshes) this.scene.remove(entry.mesh);
      this.monsterMeshes.clear();
      return;
    }
    if (assetId === "ut_vy_river") this._buildPlayer();
    if (["ba_tu", "ut_vy_quan", "boat", "bong_sung"].includes(assetId)) this._buildStoryActors();
    if (["boat", "dock", "palm_tree", "river_hut_thatch", "river_hut_striped", "river_hut_coral", "cloud_puff", "shore_bush"].includes(assetId)) {
      this._buildSceneryProps();
    }
  }

  // Layer 1 contains only scenery and the moored boat, never the water itself.
  renderReflection(renderer) {
    const u = this.waterMat.uniforms;
    u.uReflection.value = null;
    u.uMirrorWeight.value = this.highQuality ? THREE.MathUtils.smoothstep(this.camera.position.y, 0.3, 1.6) : 0;
    if (!u.uMirrorWeight.value) return;
    const cam = this.mirror;
    // Waves animate every frame. Reuse the reflection between small camera movements.
    if (this.time - this.lastMirrorTime < 1 / 24 &&
        Math.abs(cam.position.x - this.camera.position.x) < 0.035 &&
        Math.abs(cam.position.y + this.camera.position.y) < 0.035 &&
        Math.abs(cam.position.z - this.camera.position.z) < 0.035 &&
        cam.aspect === this.camera.aspect) {
      u.uReflection.value = this.reflection.texture;
      return;
    }
    this.lastMirrorTime = this.time;
    cam.copy(this.camera, false);
    cam.layers.set(1);
    cam.position.y *= -1;
    cam.quaternion.x *= -1;
    cam.quaternion.z *= -1;
    const target = renderer.getRenderTarget();
    const background = this.scene.background;
    const auto = renderer.shadowMap.autoUpdate;
    try {
      this.scene.background = this.mirrorSky;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.reflection);
      renderer.render(this.scene, cam);
      u.uReflection.value = this.reflection.texture;
    } finally {
      this.scene.background = background;
      renderer.setRenderTarget(target);
      renderer.shadowMap.autoUpdate = auto;
    }
  }

  setQuality(high) {
    this.highQuality = !!high;
    this.lighting.setQuality(this.highQuality);
    if (this.godRays) this.godRays.visible = this.highQuality;
  }

  adjustZoom(delta) {
    this.targetZoomZ = THREE.MathUtils.clamp(this.targetZoomZ + delta * 1.4, 14, 27);
  }

  resetCamera() {
    this.targetZoomZ = 17.5;
  }

  triggerShake(traumaAmount) {
    this.traumaShake.add(traumaAmount);
  }

  triggerPlayerPose(kind, durationMs) {
    this.playerState.pose = { kind, at: this.time, until: this.time + durationMs / 1000 };
  }

  handleEvents(events, snap, reducedMotion) {
    if (!events || !events.length) return;
    for (const e of events) {
      const d = e.data || {};
      const px = this.playerState.x;
      const py = -this.playerState.y;
      if (e.name === "fish_caught") {
        this.triggerPlayerPose("catch", 170);
        this.playerPop.trigger(1.22, 0.82, 0.22);
        if (!reducedMotion) this.triggerShake(0.32);
        this.catchPulse = { active: true, t: 0, x: px, y: py, color: 0xffe478 };
        this.fx.burst(px, py, 0.2, 10, 0x9ef0ff, 4.2, 0.45, "sparkle", 0.9);
        this.fx.burst(px, py, 0.1, 6, 0xe8fbff, 1.8, 0.7, "bubble", 0.75);
      } else if (e.name === "catch_missed") {
        this.triggerPlayerPose("miss", 130);
        this.playerPop.trigger(1.10, 0.92, 0.15);
        this.catchPulse = { active: true, t: 0, x: px, y: py, color: 0xdff7f2 };
        this.fx.burst(px, py, 0.2, 3, 0xdff7f2, 1.4, 0.35, "bubble", 0.6);
      } else if (e.name === "gather") {
        this.playerPop.trigger(1.18, 0.86, 0.20);
        if (!reducedMotion) this.triggerShake(0.16);
        this.fx.burst(px, 0.4, 0.2, 8, 0xffe478, 3.0, 0.5, "sparkle", 0.85);
      } else if (e.name === "dive" || e.name === "surface") {
        this.playerPop.trigger(0.86, 1.18, 0.18);
        this.fx.burst(px, 0.15, 0.1, 9, 0xd8f8f5, 3.5, 0.48, "splash", 0.85);
      } else if (e.name === "monster_hit" || e.name === "choke" || (e.name === "faint" && d.cause === "monster")) {
        this.triggerPlayerPose("damage", 240);
        this.playerPop.trigger(1.28, 0.76, 0.26);
        if (!reducedMotion) this.triggerShake(0.75);
        this.fx.burst(px, py, 0.3, 12, PALETTE.alertRed, 4.5, 0.5, "sparkle", 1.0);
      }
    }
  }

  clearDynamic() {
    this.fx.clear();
    for (const entries of [this.fishMeshes, this.monsterMeshes, this.nodeMeshes]) {
      for (const entry of entries.values()) this.scene.remove(entry.mesh);
      entries.clear();
    }
    this.traumaShake.reset();
    this.playerPop.reset();
    this.playerState.initialized = false;
    this.playerState.pose = null;
    if (this.playerMesh.userData.parts) this.playerMesh.userData.parts.motion = null;
    this.camInitialized = false;
    this.catchPulse.active = false;
    if (this.catchPulseMesh) this.catchPulseMesh.visible = false;
    if (this.swimRipple) this.swimRipple.visible = false;
  }

  _updateShadersAndClouds(dt, progress, playerX, playerDepth, reducedMotion) {
    updatePetitGlobals(this.time, reducedMotion);
    const t = reducedMotion ? 0 : this.time;
    this.garden.update(t, playerDepth, this.highQuality, reducedMotion, this.viewHeight || 720);
    this.godRays.visible = this.highQuality && playerDepth > 0.1;
    this.waterMat.uniforms.uTime.value = t;
    this.waterMat.uniforms.uWaveAmp.value = reducedMotion ? 0.06 : this.storyGroup.visible ? 0.28 : 0.53;
    this.bedMat.uniforms.uTime.value = t;
    this.godRayMat.uniforms.uTime.value = t;
    this.skyMat.uniforms.uTime.value = t;
    const submerged = this.camera.position.y < 0;
    this.feet.visible = this.storyGroup.visible;
    this.buoys.visible = !this.storyGroup.visible && !submerged;
    this.groves.visible = this.sceneryGroup.visible = this.bankMesh.visible = !submerged;
    this.deepBackdrop.position.y = submerged ? -17.5 : -18.3;
    this.waterMat.depthWrite = submerged || this.storyGroup.visible || playerDepth < 0.25;
    this.waterMat.uniforms.uOpacity.value = this.storyGroup.visible ? 1 : 0.96 - 0.54 * THREE.MathUtils.smoothstep(playerDepth, 0.25, 1.4);

    if (this.ambientFish && this.ambientFishData && (!reducedMotion || !this.shoalReady)) {
      const dObj = this._tmpObj;
      for (let i = 0; i < this.ambientFishData.length; i++) {
        const f = this.ambientFishData[i];
        f.x += f.speed * dt;
        if (f.x > 106) f.x = -6;
        if (f.x < -6) f.x = 106;
        dObj.position.set(f.x, f.y + Math.sin(this.time * 1.6 + f.phase) * 0.22, f.z);
        dObj.rotation.set(0, f.speed >= 0 ? 0 : Math.PI, Math.cos(this.time * 1.6 + f.phase) * 0.08);
        dObj.scale.setScalar(f.scale);
        dObj.updateMatrix();
        this.ambientFish.setMatrixAt(i, dObj.matrix);
      }
      this.ambientFish.instanceMatrix.needsUpdate = true;
      this.shoalReady = true;
    }
    if (this.planktonPoints && !reducedMotion) {
      this.planktonPoints.position.y = Math.sin(this.time * 0.45) * 0.35;
      this.planktonPoints.position.x = Math.cos(this.time * 0.25) * 0.4;
    }
    if (this.sunMotes) {
      this.sunMotes.visible = !reducedMotion;
      if (!reducedMotion) {
        this.sunMotes.position.y = Math.sin(this.time * 0.55) * 0.24;
        this.sunMotes.position.x = Math.cos(this.time * 0.28) * 0.35;
      }
    }

    // Bầu trời xanh dương Ghibli + mây trắng khối lớn (sáng trong -> trưa cobalt rực rỡ như Ảnh 2)
    const p = Math.max(0, Math.min(1, progress));
    this.skyMat.uniforms.uSkyProgress.value = p;
    this.waterMat.uniforms.uSkyProgress.value = p;
    this.skyMat.uniforms.uTopColor.value.setHex(0x125ed0).lerp(this._colTopB, p);
    this.skyMat.uniforms.uMidColor.value.setHex(0x63bffc).lerp(this._colMidB, p);
    this.skyMat.uniforms.uHorizonColor.value.setHex(0xd6f4ff).lerp(this._colHorB, p);
    const sunElev = this.storyGroup.visible ? 0.135 : lerp(0.165, 0.36, p);
    this._tmpSunDir.set(this.storyGroup.visible ? 0.113 : 0.186, sunElev, -0.95).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(this._tmpSunDir);
    this.waterMat.uniforms.uSunDir.value.copy(this._tmpSunDir);
    this.waterMat.uniforms.uSkyColor.value.copy(this.skyMat.uniforms.uHorizonColor.value);
    this.skyDome.position.set(this.camera.position.x, this.camera.position.y, this.camera.position.z);
    updatePetitGlobals(this.time, reducedMotion, this.lighting.sun.position.clone().sub(this.lighting.sun.target.position));

    // Vệt gió mảnh bay ngang mặt sông kiểu hoạt hình Ghibli
    if (this.windStreaks) {
      for (const s of this.windStreaks) {
        s.visible = !reducedMotion && !submerged;
        if (!reducedMotion && !submerged) {
          s.position.x += s.userData.speed * dt;
          if (s.position.x > 112) s.position.x = -12;
          s.position.y = s.userData.baseY + Math.sin(this.time * 1.4 + s.userData.phase) * 0.18;
        }
      }
    }

    this.lighting.update(progress, playerX, playerDepth);
  }

  _showAlbum(album, time, dt, reduced, width, height) {
    const member = CAST[album.index];
    if (!this.albumActors.has(member.id)) {
      const actor = this.registry.create(member.id);
      actor.position.set(2, .49, -2);
      actor.traverse(obj => obj.layers.enable(1));
      this.storyGroup.add(actor);
      this.albumActors.set(member.id, actor);
    }
    const actor = this.albumActors.get(member.id);
    actor.visible = true;

    if (actor.userData.parts?.marketRig) poseAlbum(actor.userData.parts, album, time, dt, reduced);
    const layout = albumLayout(width, height);
    const modelH = actor.userData.parts?.rig ? actorHeight(actor) : this.registry.manifest.models[member.id]?.targetHeight || 1.5;
    const fit = Math.max(1.92, modelH*1.13) / Math.max(.15, layout.space / height);
    const extent = Math.max(fit, (layout.wide ? 3.45 : 1.45) * height / width);
    const distance = extent / (2*Math.tan(THREE.MathUtils.degToRad(this.camera.fov)*.5));
    const x = 2 + (.5-layout.actorX/width) * extent * width/height;
    const y = .49 + modelH*.5 + (layout.actorY/height-.5) * extent;
    const yaw = album.yaw + Math.atan2(x-2, distance) + .095;
    const delta = Math.atan2(Math.sin(yaw-actor.rotation.y),Math.cos(yaw-actor.rotation.y));
    actor.rotation.y = reduced ? yaw : damp(actor.rotation.y, actor.rotation.y+delta, 17, dt);
    this.camera.position.set(x, y + .115*distance, distance-2);
    this.camera.lookAt(x, y, -2);
  }

  updateShowcase(dt, mode, reducedMotion, story = {}, width = 1280, height = 720) {
    this.time += dt;
    this.storyGroup.visible = true;
    this.playerMesh.visible = false;
    this.interactRing.visible = false;
    this.tideBand.visible = false;
    this.tideGateGroup.visible = false;
    this.swimRipple.visible = false;

    const bob = reducedMotion ? 0 : Math.sin(this.time * 1.8) * 0.08;
    if (this.menuBoat) {
      this.menuBoat.position.y = -0.09 + bob * 0.55;
      this.menuBoat.rotation.z = reducedMotion ? 0 : Math.sin(this.time * 1.3) * 0.035;
    }
    const album = mode === "album";
    this.dialogueBaTu.visible = this.dialogueVy.visible = !album;
    this.albumShadow.visible = album;
    for (const actor of this.albumActors.values()) actor.visible = false;
    if (album) {
      this._showAlbum(story.album, story.time, dt, reducedMotion, width, height);
      this._updateShadersAndClouds(dt, .2, 3, 0, reducedMotion);
      this.feet.visible = false;
      this.fx.update(dt, reducedMotion);
      return;
    }
    const elderParts = this.dialogueBaTu?.userData.parts;
    const menu = mode === "menu";
    const talkTime = story.time ?? this.time;
    if (elderParts?.marketRig) {
      poseDock(elderParts, talkTime, reducedMotion, {
        elder: true, look: menu ? -.14 : .18, listening: !menu && story.elder === false,
        speaking: story.elder && story.speaking, expression: story.elder ? story.expression : "happy",
      });
    } else if (elderParts?.head) {
      const parts = this.dialogueBaTu.userData.parts;
      const breathe = reducedMotion ? 0 : Math.sin(this.time * 1.84) * 0.037;
      parts.head.rotation.y = (mode === "menu" ? -0.14 : 0.18) + breathe;
      parts.head.rotation.x = breathe;
      if (parts.leftArm) parts.leftArm.rotation.x = -0.15 + breathe;
      if (parts.rightArm) {
        parts.rightArm.rotation.x = -0.42 - breathe;
        parts.rightArm.rotation.z = -0.39;
      }
    }
    const vyParts = this.dialogueVy?.userData.parts;
    if (vyParts?.marketRig) {
      poseDock(vyParts, talkTime, reducedMotion, {
        greeting: menu, look: menu ? .11 : -.145, listening: !menu && story.elder,
        speaking: !story.elder && story.speaking, expression: !story.elder ? story.expression : "happy",
      });
    } else if (vyParts?.head) {
      vyParts.head.rotation.y = reducedMotion ? 0 : Math.sin(this.time * 1.1 + 1) * 0.08;
      vyParts.head.rotation.x = reducedMotion ? 0 : Math.sin(this.time * 2.1) * 0.035;
      if (vyParts.hasSkinnedMesh) {
        // Hạ tay tự nhiên khỏi tư thế A-pose + gập nhẹ khuỷu tay thân thiện trên bến!
        const breath = reducedMotion ? 0 : Math.sin(this.time * 2.2) * 0.025;
        if (vyParts.leftArm) { vyParts.leftArm.rotation.z = 0.54 + breath; vyParts.leftArm.rotation.x = -0.08; }
        const wave = mode === "menu" ? (reducedMotion ? 0.88 : 0.87 + 0.13 * Math.cos(this.time * 4)) : 0;
        if (vyParts.rightArm) {
          vyParts.rightArm.rotation.z = -0.54 - breath + wave * 1.58;
          vyParts.rightArm.rotation.x = -0.08 - 0.24 * wave;
        }
        if (vyParts.forearmL) vyParts.forearmL.rotation.x = -0.18;
        if (vyParts.forearmR) {
          vyParts.forearmR.rotation.x = -0.18;
          vyParts.forearmR.rotation.z = wave * (1.16 + (reducedMotion ? 0 : 0.24 * Math.sin(this.time * 5.6)));
        }
        if (vyParts.bodyPivot) vyParts.bodyPivot.rotation.x = breath * 0.4;
      }
    } else if (this.dialogueVy && !reducedMotion) {
      this.dialogueVy.position.y = 0.48 + Math.sin(this.time * 2.2 + 1) * 0.018;
      this.dialogueVy.rotation.z = Math.sin(this.time * 1.4) * 0.025;
    }

    if (mode === "menu") {
      const sway = reducedMotion ? 0 : Math.sin(this.time * 0.30) * 0.11;
      const aspect = this.camera.aspect;
      const wide = aspect >= 1.22;
      const framing = wide ? Math.max(4.95, 6.65 / aspect) : Math.max(6.4, 3.9 / aspect);
      const focusX = 2.18 - (wide ? framing * aspect * 0.143 : 0);
      this.camera.position.set(focusX - 0.65 + sway, 1.49, framing - 2.0);
      this.camera.lookAt(focusX, wide ? 1.22 : 1.56, -2.0);
    } else {
      const framing = Math.max(height < 465 ? 5.72 : 4.64, 3.28 / this.camera.aspect);
      const center = height < 465 ? .54 : width < 510 ? .48 : .815;
      this.camera.position.set(2.0, 1.63, framing - 2.0);
      this.camera.lookAt(2.0, center, -2.0);
    }
    this._updateShadersAndClouds(dt, mode === "menu" ? 0.12 : 0.22, 3, 0, reducedMotion);
    this.fx.update(dt, reducedMotion);
  }

  update(snap, dt, { reducedMotion = false, paused = false } = {}) {
    if (!paused) this.time += dt;
    this.storyGroup.visible = false;
    this.playerMesh.visible = true;

    const meta = snap?.meta || {};
    const p = snap?.player;
    const durationTicks = (meta.duration_s || 180) * 60;
    const progress = snap?.time_left_ticks !== undefined
      ? 1 - Math.max(0, Math.min(1, snap.time_left_ticks / durationTicks))
      : 0.18;

    // 1. Út Vy (bơi mặt nước & lặn sâu)
    const surfaceDepth = meta.surface_depth ?? 1.5;
    if (p && p.pos && this.playerMesh) {
      const tx = p.pos[0], td = p.pos[1];
      if (!this.playerState.initialized || Math.hypot(tx - this.playerState.x, td - this.playerState.y) > 8) {
        this.playerState.x = tx;
        this.playerState.y = td;
        this.playerState.initialized = true;
      }
      const prevX = this.playerState.x, prevY = this.playerState.y;
      const step = paused ? 0 : dt;
      this.playerState.x = damp(this.playerState.x, tx, 18, step);
      this.playerState.y = damp(this.playerState.y, td, 18, step);
      const vx = dt > 0.0001 ? (this.playerState.x - prevX) / dt : 0;
      const vy = dt > 0.0001 ? (this.playerState.y - prevY) / dt : 0;
      this.playerState.vx = vx;
      const speed = Math.hypot(vx, vy);
      if (Math.abs(vx) > 0.15) this.playerState.facingX = vx >= 0 ? 1 : -1;

      const underwater = td > surfaceDepth;
      const targetPitch = underwater
        ? Math.atan2(vy, Math.abs(vx) + 0.55) * 0.9 + 0.42
        : (Math.abs(vx) > 0.3 ? 0.45 : 0.0);
      this.playerState.divePitch = damp(this.playerState.divePitch, targetPitch, 10, step);

      // Khi nổi trên mặt nước (d=0), đầu & vai Vy nhô thoáng trên mặt sóng
      const worldY = underwater
        ? -this.playerState.y
        : -this.playerState.y + 0.19 + (reducedMotion ? 0 : Math.sin(this.time * 2.4) * 0.07);
      this.playerMesh.position.set(this.playerState.x, worldY, 0.25);
      if (!this.playerMesh.userData.parts?.hasSkinnedMesh) {
        this.playerMesh.rotation.y = damp(this.playerMesh.rotation.y, this.playerState.facingX * Math.PI / 2, 14, dt);
      }

      const parts = this.playerMesh.userData.parts || {};
      if (!paused) this.playerState.swimPhase += dt * (2.6 + speed * 2.2);
      const pop = this.playerPop.sample(dt, reducedMotion, this._popOut);
      this.playerMesh.scale.set(1.55 * pop.sx, 1.55 * pop.sy, 1.55 * pop.sz);

      const activePose = this.playerState.pose && this.playerState.pose.until > this.time ? this.playerState.pose.kind : null;

      if (parts.marketRig) {
        const dive = poseSwim(this.playerMesh, this.playerState, this.time, paused ? 0 : dt, speed, underwater, reducedMotion);
        this.playerMesh.position.y = -this.playerState.y + (1 - dive) * (.19 + (reducedMotion ? 0 : .065*Math.sin(2.4*this.time)));
        this.playerMesh.scale.lerp(this._tmpProj.setScalar(1.55), .78);
      } else if (parts.hasSkinnedMesh) {
        // Bơi sải tay, đạp chân, vươn bắt cá và giật mình khi bị táp.
        this.playerMesh.rotation.order = "YXZ";
        let pitch = underwater ? 0.92 + this.playerState.divePitch * 0.48 : 0.10;
        if (activePose === "catch") pitch += 0.22;
        else if (activePose === "damage") pitch -= 0.38;
        const yaw = damp(this.playerMesh.rotation.y, this.playerState.facingX * (underwater ? 1.1 : 0.76), 11, dt);
        this.playerMesh.rotation.set(damp(this.playerMesh.rotation.x, pitch, 12, dt), yaw, reducedMotion ? 0 : Math.sin(this.playerState.swimPhase) * 0.06);
        const kick = reducedMotion ? 0 : Math.sin(this.playerState.swimPhase) * (0.28 + Math.min(0.42, speed * 0.12));
        if (parts.leftLeg) parts.leftLeg.rotation.x = kick;
        if (parts.rightLeg) parts.rightLeg.rotation.x = -kick;
        if (parts.shinL) parts.shinL.rotation.x = 0.18 + Math.max(0, kick) * 0.58;
        if (parts.shinR) parts.shinR.rotation.x = 0.18 + Math.max(0, -kick) * 0.58;
        if (activePose === "catch") {
          if (parts.leftArm) { parts.leftArm.rotation.z = 0.22; parts.leftArm.rotation.x = -2.35; }
          if (parts.rightArm) { parts.rightArm.rotation.z = -0.22; parts.rightArm.rotation.x = -2.35; }
          if (parts.forearmL) parts.forearmL.rotation.x = -0.28;
          if (parts.forearmR) parts.forearmR.rotation.x = -0.28;
        } else if (activePose === "damage") {
          if (parts.leftArm) { parts.leftArm.rotation.z = 0.85; parts.leftArm.rotation.x = -0.6; }
          if (parts.rightArm) { parts.rightArm.rotation.z = -0.85; parts.rightArm.rotation.x = -0.6; }
        } else {
          if (parts.leftArm) {
            parts.leftArm.rotation.z = underwater ? 0.32 : 0.48;
            parts.leftArm.rotation.x = underwater ? -1.94 + kick * 0.58 : -0.25 - kick * 0.5;
          }
          if (parts.rightArm) {
            parts.rightArm.rotation.z = underwater ? -0.32 : -0.48;
            parts.rightArm.rotation.x = underwater ? -1.94 - kick * 0.58 : -0.25 + kick * 0.5;
          }
          if (parts.forearmL) parts.forearmL.rotation.x = -0.15;
          if (parts.forearmR) parts.forearmR.rotation.x = -0.15;
        }
        if (parts.head) {
          parts.head.rotation.x = underwater ? -0.71 : -0.07;
          parts.head.rotation.y = this.playerState.facingX * (underwater ? -0.29 : -0.16);
        }
      } else if (this.playerMesh.userData.isExternal && !this.playerMesh.userData.anim) {
        this.playerMesh.rotation.order = "YXZ";
        const pitch = underwater ? 0.72 + this.playerState.divePitch * 0.35 : 0.08;
        const yaw = damp(this.playerMesh.rotation.y, this.playerState.facingX * (underwater ? 1.1 : 0.76), 11, dt);
        this.playerMesh.rotation.set(damp(this.playerMesh.rotation.x, pitch, 12, dt), yaw, reducedMotion ? 0 : Math.sin(this.playerState.swimPhase) * 0.08);
      } else if (parts.bodyPivot) {
        parts.bodyPivot.rotation.x = this.playerState.divePitch;
        if (this.playerMesh.userData.anim) {
          this.playerMesh.userData.anim.update(dt, speed > 0.25 ? "swim" : "idle");
        }
        const kick = Math.sin(this.playerState.swimPhase) * (0.28 + Math.min(0.45, speed * 0.12));
        if (parts.leftLeg) parts.leftLeg.rotation.x = kick;
        if (parts.rightLeg) parts.rightLeg.rotation.x = -kick;
        if (parts.leftArm) parts.leftArm.rotation.x = underwater ? -2.2 + kick * 0.35 : -0.3 - kick * 0.7;
        if (parts.rightArm) parts.rightArm.rotation.x = underwater ? -2.2 - kick * 0.35 : -0.3 + kick * 0.7;

        if (activePose === "catch") {
          if (parts.leftArm) parts.leftArm.rotation.x = -2.7;
          if (parts.rightArm) parts.rightArm.rotation.x = -2.7;
        } else if (activePose === "damage") {
          parts.bodyPivot.rotation.x -= 0.45;
        }
        if (parts.basket) {
          const bigBasket = (snap.hold_capacity || 12) > 12 || snap.active_upgrades?.basket;
          parts.basket.scale.setScalar(bigBasket ? 1.28 : 1.0);
        }
      }
      if (parts.oxyTank) {
        parts.oxyTank.visible = !!(snap.active_upgrades?.oxygen || (p.oxygen_max_ticks && p.oxygen_max_ticks > 1800));
      }

      // Vòng gợn sóng quanh Út Vy khi nổi trên mặt sông
      if (this.swimRipple) {
        this.swimRipple.visible = !underwater && !reducedMotion;
        if (this.swimRipple.visible) {
          const phase = (this.time * (1.1 + Math.min(1.4, speed * 0.22))) % 1;
          this.swimRipple.position.set(this.playerState.x, 0.04, 0.25);
          this.swimRipple.scale.setScalar(0.85 + phase * 1.15);
          this.swimRipple.material.opacity = (1 - phase) * 0.38;
        }
      }
      this.playerState.vx = vx;
      this.playerState.vy = vy;

      const invuln = (p.invuln_ticks || 0) > 0;
      // Keep Vy legible through the whole recovery window, even when paused.
      if (parts.recovery) {
        const pulse = reducedMotion ? .8 : .78 + .22*Math.cos(this.time*7);
        parts.recovery.value = invuln ? pulse * Math.min(1, p.invuln_ticks/8) : 0;
      }

      if (underwater && !paused) {
        this.bubbleCooldown -= dt;
        if (this.bubbleCooldown <= 0) {
          this.bubbleCooldown = 0.28 + Math.random() * 0.25;
          this.fx.spawn({
            x: this.playerState.x + this.playerState.facingX * 0.35,
            y: -this.playerState.y + 0.35,
            z: (Math.random() - 0.5) * 0.3,
            vx: (Math.random() - 0.5) * 0.4,
            vy: 1.4,
            size: 0.45 + Math.random() * 0.4,
            color: 0xe6fdff,
            life: 1.1,
            kind: "bubble",
          });
        }
      }
    }

    // 2. Bụi rau mặt nước sum suê nổi trên sóng
    const seenNodes = new Set();
    for (const n of snap?.nodes || []) {
      seenNodes.add(n.id);
      let entry = this.nodeMeshes.get(n.id);
      if (!entry) {
        const mesh = this.registry.create(n.kind);
        mesh.scale.setScalar(1.32);
        this.scene.add(mesh);
        entry = { mesh, kind: n.kind };
        this.nodeMeshes.set(n.id, entry);
      }
      entry.mesh.position.set(n.pos[0], -n.pos[1] + (reducedMotion ? 0 : Math.sin(this.time * 2 + n.pos[0]) * 0.06), 0);
      const bloom = entry.mesh.userData.parts?.bloomGroup;
      if (bloom) {
        const ready = n.ready !== false && !(n.regrow_ticks > 0);
        const regrowMax = (meta.regrow_s || 15) * 60;
        bloom.scale.setScalar(ready ? 1 : Math.max(0.22, 1 - (n.regrow_ticks || 0) / regrowMax));
      }
    }
    for (const [id, entry] of this.nodeMeshes) {
      if (!seenNodes.has(id)) {
        this.scene.remove(entry.mesh);
        this.nodeMeshes.delete(id);
      }
    }

    // 3. Đàn cá
    const seenFish = new Set();
    for (const f of snap?.fish || []) {
      seenFish.add(f.id);
      let entry = this.fishMeshes.get(f.id);
      if (!entry) {
        const mesh = this.registry.create(f.kind);
        mesh.scale.setScalar(1.35);
        this.scene.add(mesh);
        entry = { mesh, kind: f.kind, x: f.pos[0], y: f.pos[1] };
        this.fishMeshes.set(f.id, entry);
      }
      if (!entry.calmRing) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.035, 8, 40), new THREE.MeshBasicMaterial({ color: 0xfff4ad, depthTest: false }));
        ring.renderOrder = 20;
        entry.mesh.add(ring);
        entry.calmRing = ring;
      }
      entry.calmRing.visible = f.behavior === "calm" || f.behavior === "warning";
      if (f.calm_ticks) {
        const calm = f.behavior === "calm" ? 1 : Math.min(1,(f.still_ticks||0)/f.calm_ticks);
        entry.calmRing.scale.setScalar(0.5 + calm * 0.5);
        entry.calmRing.material.color.set(f.behavior === "calm" ? 0x9ce7bd : 0xf5cb79);
      }
      entry.x = damp(entry.x, f.pos[0], 16, dt);
      entry.y = damp(entry.y, f.pos[1], 16, dt);
      entry.mesh.position.set(entry.x, -entry.y, 0);

      const rad = ((f.heading_deg || 0) * Math.PI) / 180;
      const goingLeft = Math.cos(rad) < 0;
      entry.mesh.rotation.y = goingLeft ? Math.PI : 0;
      const pitch = goingLeft ? Math.atan2(-Math.sin(rad), -Math.cos(rad)) : Math.atan2(-Math.sin(rad), Math.cos(rad));
      entry.mesh.rotation.z = THREE.MathUtils.clamp(pitch, -0.8, 0.8);

      const parts = entry.mesh.userData.parts || {};
      if (entry.mesh.userData.anim) entry.mesh.userData.anim.update(dt, "swim");
      const alert = f.behavior || f.alert_state || f.state;
      const warning = alert === "warning" || (f.warning_ticks || 0) > 0;
      const dashing = alert === "dash" || alert === "flee" || (f.dash_ticks || 0) > 0;
      if (parts.tailPivot) {
        const wagFreq = dashing ? 26 : warning ? 18 : 8.5;
        parts.tailPivot.rotation.y = Math.sin(this.time * wagFreq + entry.x) * (dashing ? 0.55 : 0.30);
      }
      if (parts.alertMark) {
        parts.alertMark.visible = !!(warning || dashing);
        if (parts.alertMark.visible) parts.alertMark.position.y = 0.72 + Math.sin(this.time * 16) * 0.08;
      }
    }
    for (const [id, entry] of this.fishMeshes) {
      if (!seenFish.has(id)) {
        this.scene.remove(entry.mesh);
        entry.calmRing?.geometry.dispose();
        entry.calmRing?.material.dispose();
        this.fishMeshes.delete(id);
      }
    }

    // 4. Cá sấu
    const seenMonsters = new Set();
    for (const m of snap?.monsters || []) {
      seenMonsters.add(m.id);
      let entry = this.monsterMeshes.get(m.id);
      if (!entry) {
        const mesh = this.registry.create("ca_sau");
        mesh.scale.setScalar(1.28);
        this.scene.add(mesh);
        entry = { mesh, x: m.pos[0], y: m.pos[1], facingX: 1 };
        this.monsterMeshes.set(m.id, entry);
      }
      const dx = m.pos[0] - entry.x;
      if (Math.abs(dx) > 0.02) entry.facingX = dx >= 0 ? 1 : -1;
      entry.x = damp(entry.x, m.pos[0], 14, dt);
      entry.y = damp(entry.y, m.pos[1], 14, dt);
      entry.mesh.position.set(entry.x, -entry.y, 0);
      entry.mesh.rotation.y = damp(entry.mesh.rotation.y, entry.facingX > 0 ? 0 : Math.PI, 10, dt);

      const chasing = m.state === "chase";
      if (entry.mesh.userData.anim) entry.mesh.userData.anim.update(dt, chasing ? "chase" : "swim");
      const parts = entry.mesh.userData.parts || {};
      if (parts.tailPivot) parts.tailPivot.rotation.y = Math.sin(this.time * (chasing ? 14 : 5.5)) * (chasing ? 0.45 : 0.22);
      if (parts.jawPivot) parts.jawPivot.rotation.z = damp(parts.jawPivot.rotation.z, chasing ? -0.36 : -0.04, 10, dt);
    }
    for (const [id, entry] of this.monsterMeshes) {
      if (!seenMonsters.has(id)) {
        this.scene.remove(entry.mesh);
        this.monsterMeshes.delete(id);
      }
    }

    // 5. Con Nước Lớn Ngày 2 (phân biệt rõ nước lên đang chảy vs nước rút đóng cổng chắn ở giữa lạch!)
    const tide = snap?.tide;
    if (tide && tide.channel && tide.depth) {
      const [c0, c1] = tide.channel;
      const [d0, d1] = tide.depth;
      const dir = tide.flow || tide.direction || 1;
      const isFlood = snap.flood !== false;
      this.tideBand.visible = isFlood;
      this.tideBand.position.set((c0 + c1) / 2, -(d0 + d1) / 2, -0.8);
      this.tideBand.scale.set((c1 - c0) / 32, (d1 - d0) / 8, 1);

      this.tideGateGroup.visible = !isFlood;
      if (!isFlood) {
        this.tideGateGroup.position.set((c0 + c1) / 2, -(d0 + d1) / 2, 0);
        this.tideGateGroup.scale.set(1, (d1 - d0) / 8, 1);
      }

      if (isFlood && !paused) {
        this.leafCooldown -= dt;
        if (this.leafCooldown <= 0) {
          this.leafCooldown = 0.14;
          this.fx.spawn({
            x: dir >= 0 ? c0 : c1,
            y: -(d0 + Math.random() * (d1 - d0)),
            z: (Math.random() - 0.5) * 1.4,
            vx: dir * (tide.current_per_second || 2.6) * 2.2,
            vy: (Math.random() - 0.5) * 0.25,
            size: 0.9,
            color: 0x9cd984,
            life: 2.2,
            kind: "leaf",
          });
        }
      }
    } else {
      this.tideBand.visible = false;
      this.tideGateGroup.visible = false;
    }

    // 6. Vòng sáng chỉ báo tương tác
    this.interactRing.visible = false;
    if (p && p.pos) {
      const dp = meta.dock_pos || [2, 0];
      const dr = meta.dock_radius || 3;
      const ir = meta.interact_radius || 2;
      if (Math.hypot(p.pos[0] - dp[0], p.pos[1] - dp[1]) <= dr + 0.05) {
        this.interactRing.visible = true;
        this.interactRing.position.set(dp[0], 0.12, -2.2);
        this.interactRing.rotation.set(-Math.PI / 2, 0, 0);
        this.interactRing.scale.setScalar(1.6 + Math.sin(this.time * 5) * 0.08);
      } else {
        const nearNode = (snap.nodes || []).find((n) => n.ready !== false && Math.hypot(p.pos[0] - n.pos[0], p.pos[1] - n.pos[1]) <= ir);
        if (nearNode) {
          this.interactRing.visible = true;
          this.interactRing.position.set(nearNode.pos[0], 0.12, 0);
          this.interactRing.rotation.set(-Math.PI / 2, 0, 0);
          this.interactRing.scale.setScalar(1.1 + Math.sin(this.time * 6) * 0.08);
        }
      }
    }

    // Vòng xung phản hồi khi nhấn Space bắt cá
    if (this.catchPulseMesh) {
      if (this.catchPulse.active && !reducedMotion) {
        this.catchPulse.t += Math.max(0, Math.min(dt, 0.05));
        const u = this.catchPulse.t / 0.28;
        if (u >= 1) {
          this.catchPulse.active = false;
          this.catchPulseMesh.visible = false;
        } else {
          this.catchPulseMesh.visible = true;
          this.catchPulseMesh.position.set(this.catchPulse.x, this.catchPulse.y, 0.45);
          this.catchPulseMesh.scale.setScalar(0.6 + u * (meta.catch_radius || 2.5));
          this.catchPulseMesh.material.color.setHex(this.catchPulse.color);
          this.catchPulseMesh.material.opacity = (1 - u) * 0.52;
        }
      } else {
        this.catchPulse.active = false;
        this.catchPulseMesh.visible = false;
      }
    }

    // 7. Camera thông minh 2 tư thế Petit Planet (look-ahead hướng bơi + smooth follow độc lập FPS + trauma² shake tách riêng!)
    this.zoomZ = damp(this.zoomZ, this.targetZoomZ, 10, dt);
    const boundsX = meta.bounds?.x || [0, 100];
    const boundsD = meta.bounds?.d || [0, 30];
    const desiredLead = this.playerState.facingX * 2.2 + THREE.MathUtils.clamp((this.playerState.vx || 0) * 0.2, -1.4, 1.4);
    this.camLookAheadX = damp(this.camLookAheadX, desiredLead, 3.6, dt);
    // Keep the player clear of the side edges and the hotbar even at maximum zoom.
    const halfHeight = this.zoomZ * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const side = Math.min(8.3, halfHeight * this.camera.aspect * 0.64);
    const lead = THREE.MathUtils.clamp(this.camLookAheadX, -side * 0.64, side * 0.64);
    const camX = THREE.MathUtils.clamp(this.playerState.x + lead, boundsX[0] + side, boundsX[1] - side);
    // Follow the swimmer through the waterline before the glare can hide her.
    // The start and end are relative to the same threshold as the swimming pose.
    const diveBlend = THREE.MathUtils.smoothstep(this.playerState.y, surfaceDepth * 0.28, surfaceDepth + 0.36);
    const surfaceLookY = 2.38;
    const deepLookY = THREE.MathUtils.clamp(-this.playerState.y - 0.8, -boundsD[1] + Math.min(3.3, halfHeight * 0.40), -2.6);
    const lookY = lerp(surfaceLookY, deepLookY, diveBlend);
    const targetCamY = lerp(3.22, deepLookY + 0.15 + THREE.MathUtils.smoothstep(this.playerState.y, 18, 29) * 1.65, diveBlend);
    const targetCamZ = lerp(this.zoomZ + 1.8, this.zoomZ + 0.6, diveBlend);

    if (!this.camInitialized) {
      this.camPosX = camX;
      this.camPosY = targetCamY;
      this.camPosZ = targetCamZ;
      this.camInitialized = true;
    } else {
      this.camPosX = damp(this.camPosX, camX, 7, dt);
      this.camPosY = damp(this.camPosY, targetCamY, diveBlend > 0 && diveBlend < 1 ? 11 : 7, dt);
      this.camPosZ = damp(this.camPosZ, targetCamZ, 6, dt);
    }

    // Cộng offset rung camera SAU KHI đã làm mượt follow (camera-systems + game-feel)
    const sh = this.traumaShake.step(dt, reducedMotion);
    this.camera.position.set(this.camPosX + sh.x, this.camPosY + sh.y, this.camPosZ);
    this.camera.lookAt(this.camPosX + sh.x * 0.35, lookY + sh.y * 0.35, lerp(-2.2, 0.0, diveBlend));
    if (sh.roll !== 0) this.camera.rotation.z += sh.roll;

    this._updateShadersAndClouds(dt, progress, this.playerState.x, this.playerState.y, reducedMotion);
    this.fx.update(paused ? 0 : dt, reducedMotion);
  }

  projectSim(simX, simD, width, height, offsetY = 0) {
    this._tmpProj.set(simX, -simD + offsetY, simD < 0.5 && simX < 5 ? -2.2 : 0).project(this.camera);
    return {
      x: (this._tmpProj.x * 0.5 + 0.5) * width,
      y: (-this._tmpProj.y * 0.5 + 0.5) * height,
      visible: this._tmpProj.z <= 1,
    };
  }

  dispose() {
    if (this.unsubscribe) this.unsubscribe();
    disposeDetails(this.groves);
    for (const veranda of this.verandas) disposeDetails(veranda);
    for (const group of this.fittings) {
      for (const mesh of group.children) {
        mesh.dispose();
        mesh.material.dispose();
        mesh.geometry.dispose();
      }
    }
    this.sceneryGroup.traverse(obj => { if (obj.isInstancedMesh) obj.dispose(); });
    this.garden.dispose();
    this.reflection.dispose();
    this.fx.dispose();
  }
}
