import * as THREE from "../vendor/three.module.min.js";

/**
 * Thư viện dựng 30 mô hình Stylized Low-Poly 3D theo bảng màu miền Tây.
 * Mọi mô hình được chia sẻ geometry/material khi có thể và đặt tâm đáy chạm y = 0
 * (trừ sinh vật bơi đặt tâm tại y = 0 để xoay quanh tâm thân mượt mà).
 */

export const PALETTE = {
  waterDeep: 0x183744,
  waterSurface: 0x398a82,
  lotusLeaf: 0x6f9655,
  lotusPink: 0xe8799c,
  dienDien: 0xf4c430,
  keoNeo: 0x8fcf6b,
  woodDark: 0x563a32,
  woodMid: 0x82553a,
  woodLight: 0xad7649,
  thatch: 0x9b7a48,
  lampGold: 0xf1b956,
  lampWarm: 0xffd788,
  cream: 0xfff2d2,
  alertRed: 0xd75c54,
  skin: 0xf0c19c,
  skinElder: 0xe5b895,
  hairDark: 0x241d1c,
  hairSilver: 0xd8dce0,
  aoBaBaVy: 0x3a8a7e,
  aoBaBaBaTu: 0x6f4a3c,
  khanRanDark: 0x2b2422,
  khanRanLight: 0xf4ead2,
  caLoc: 0x6c8848,
  caLocStripe: 0x3b4d27,
  caLinh: 0xd4e6f1,
  caLinhBack: 0x7aa4b8,
  caKeo: 0xcf9458,
  caSau: 0x3e5e3d,
  caSauBelly: 0xaab37c,
  ceramic: 0xf5efe0,
  clayPot: 0x9a4d35,
  bananaLeaf: 0x4f8a48,
  copper: 0xd48e4c,
};

const matCache = new Map();

export function mat(color, opts = {}) {
  const key = JSON.stringify([color, opts]);
  if (matCache.has(key)) return matCache.get(key);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.04,
    flatShading: opts.flatShading ?? true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  matCache.set(key, material);
  return material;
}

function castAndReceive(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return obj;
}

function makeMesh(geo, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.scale.set(scale[0], scale[1], scale[2]);
  return m;
}

function addKhanRan(parent, y, radius = 0.24) {
  const scarf = new THREE.Group();
  scarf.position.y = y;
  scarf.add(makeMesh(new THREE.TorusGeometry(radius, 0.055, 7, 14), mat(PALETTE.khanRanDark), [0, 0, 0], [Math.PI / 2, 0, 0]));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    scarf.add(makeMesh(
      new THREE.BoxGeometry(0.065, 0.065, 0.065),
      mat(PALETTE.khanRanLight),
      [Math.cos(a) * radius, 0.01, Math.sin(a) * radius],
      [0, -a, 0]
    ));
  }
  // Hai vạt khăn rằn rủ xuống trước ngực
  scarf.add(makeMesh(new THREE.BoxGeometry(0.075, 0.22, 0.045), mat(PALETTE.khanRanDark), [-0.07, -0.12, radius * 0.85], [0.15, 0, 0.14]));
  scarf.add(makeMesh(new THREE.BoxGeometry(0.075, 0.19, 0.045), mat(PALETTE.khanRanLight), [0.07, -0.11, radius * 0.85], [0.15, 0, -0.12]));
  parent.add(scarf);
  return scarf;
}

function buildChibiHead(opts = {}) {
  const head = new THREE.Group();
  const skinColor = opts.skin ?? PALETTE.skin;
  const hairColor = opts.hair ?? PALETTE.hairDark;

  const skull = makeMesh(new THREE.SphereGeometry(0.28, 12, 10), mat(skinColor, { roughness: 0.72, flatShading: false }));
  skull.scale.set(1, 0.96, 0.95);
  head.add(skull);

  // Tóc mái + búi tóc
  const hairCap = makeMesh(
    new THREE.SphereGeometry(0.295, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    mat(hairColor, { roughness: 0.85 }),
    [0, 0.02, -0.02],
    [-0.22, 0, 0]
  );
  head.add(hairCap);
  if (opts.bun !== false) {
    head.add(makeMesh(new THREE.SphereGeometry(0.115, 9, 8), mat(hairColor, { roughness: 0.85 }), [0, 0.08, -0.28]));
    if (opts.hairPin) {
      head.add(makeMesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6), mat(PALETTE.lampGold, { metalness: 0.25 }), [0, 0.08, -0.28], [0, 0, Math.PI / 2.6]));
    }
  }

  // Mắt + ánh mắt + lông mày + má hồng + miệng (cho biểu cảm hội thoại)
  const eyeGeo = new THREE.SphereGeometry(0.036, 8, 6);
  const eyeMat = mat(0x1f1918, { roughness: 0.3, flatShading: false });
  const glintGeo = new THREE.SphereGeometry(0.012, 6, 4);
  const glintMat = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.5, flatShading: false });

  const leftEye = new THREE.Group();
  leftEye.position.set(-0.095, 0.01, 0.245);
  leftEye.add(makeMesh(eyeGeo, eyeMat));
  leftEye.add(makeMesh(glintGeo, glintMat, [0.014, 0.014, 0.028]));
  head.add(leftEye);

  const rightEye = new THREE.Group();
  rightEye.position.set(0.095, 0.01, 0.245);
  rightEye.add(makeMesh(eyeGeo, eyeMat));
  rightEye.add(makeMesh(glintGeo, glintMat, [0.014, 0.014, 0.028]));
  head.add(rightEye);

  const browGeo = new THREE.BoxGeometry(0.085, 0.022, 0.022);
  const browMat = mat(hairColor, { roughness: 0.9 });
  const leftBrow = makeMesh(browGeo, browMat, [-0.095, 0.09, 0.245]);
  const rightBrow = makeMesh(browGeo, browMat, [0.095, 0.09, 0.245]);
  head.add(leftBrow, rightBrow);

  const blushGeo = new THREE.SphereGeometry(0.045, 7, 5);
  const blushMat = mat(0xe88a7d, { roughness: 0.8, transparent: true, opacity: 0.55, flatShading: false });
  const leftBlush = makeMesh(blushGeo, blushMat, [-0.155, -0.045, 0.215], [0, 0, 0], [1.1, 0.65, 0.5]);
  const rightBlush = makeMesh(blushGeo, blushMat, [0.155, -0.045, 0.215], [0, 0, 0], [1.1, 0.65, 0.5]);
  head.add(leftBlush, rightBlush);

  const mouth = makeMesh(new THREE.TorusGeometry(0.042, 0.013, 6, 10, Math.PI), mat(0x9a4942, { roughness: 0.6 }), [0, -0.075, 0.252], [0, 0, Math.PI]);
  head.add(mouth);

  if (opts.nonLa) {
    const hat = new THREE.Group();
    hat.position.set(0, 0.23, -0.01);
    hat.rotation.x = -0.14;
    hat.add(makeMesh(new THREE.ConeGeometry(0.46, 0.24, 14), mat(0xdcc288, { roughness: 0.88 })));
    hat.add(makeMesh(new THREE.TorusGeometry(0.44, 0.018, 6, 16), mat(0xb59154), [0, -0.11, 0], [Math.PI / 2, 0, 0]));
    head.add(hat);
  }
  if (opts.cap) {
    head.add(makeMesh(new THREE.CylinderGeometry(0.28, 0.31, 0.14, 12), mat(opts.capColor ?? 0x7b6a48), [0, 0.21, 0]));
    head.add(makeMesh(new THREE.CylinderGeometry(0.37, 0.38, 0.035, 12), mat(opts.capColor ?? 0x6b5a3c), [0, 0.14, 0.03]));
  }
  if (opts.headband) {
    head.add(makeMesh(new THREE.TorusGeometry(0.27, 0.04, 6, 14), mat(opts.headbandColor ?? 0xb85a64), [0, 0.07, -0.01], [Math.PI / 2 + 0.18, 0, 0]));
  }

  head.userData = { leftEye, rightEye, leftBrow, rightBrow, mouth, leftBlush, rightBlush };
  return head;
}

export function buildUtVyQuan() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Chân
  const legGeo = new THREE.CapsuleGeometry(0.075, 0.22, 5, 8);
  const pantsMat = mat(0x2d3238, { roughness: 0.88 });
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11, 0.34, 0);
  leftLeg.add(makeMesh(legGeo, pantsMat, [0, -0.16, 0]));
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11, 0.34, 0);
  rightLeg.add(makeMesh(legGeo, pantsMat, [0, -0.16, 0]));
  bodyPivot.add(leftLeg, rightLeg);

  // Thân áo bà ba + tạp dề quán
  const torso = new THREE.Group();
  torso.position.y = 0.68;
  torso.add(makeMesh(new THREE.CylinderGeometry(0.21, 0.26, 0.56, 10), mat(PALETTE.aoBaBaVy)));
  torso.add(makeMesh(new THREE.BoxGeometry(0.32, 0.42, 0.06), mat(PALETTE.cream), [0, -0.08, 0.22]));
  torso.add(makeMesh(new THREE.BoxGeometry(0.38, 0.06, 0.38), mat(PALETTE.woodLight), [0, 0.04, 0]));
  bodyPivot.add(torso);

  addKhanRan(bodyPivot, 0.97, 0.22);

  // Tay có khớp vai
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.26, 5, 8);
  const sleeveMat = mat(PALETTE.aoBaBaVy);
  const handMat = mat(PALETTE.skin, { flatShading: false });
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 0.89, 0);
  leftArm.add(makeMesh(armGeo, sleeveMat, [0, -0.15, 0]));
  leftArm.add(makeMesh(new THREE.SphereGeometry(0.065, 8, 6), handMat, [0, -0.32, 0]));

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 0.89, 0);
  rightArm.add(makeMesh(armGeo, sleeveMat, [0, -0.15, 0]));
  rightArm.add(makeMesh(new THREE.SphereGeometry(0.065, 8, 6), handMat, [0, -0.32, 0]));
  bodyPivot.add(leftArm, rightArm);

  // Điểm đặt đĩa món đang bưng
  const handAnchor = new THREE.Group();
  handAnchor.position.set(0, 0.88, 0.48);
  bodyPivot.add(handAnchor);

  const head = buildChibiHead({ hairPin: true });
  head.position.set(0, 1.24, 0);
  bodyPivot.add(head);

  root.userData.parts = { bodyPivot, torso, head, leftArm, rightArm, leftLeg, rightLeg, handAnchor };
  return castAndReceive(root);
}

export function buildUtVyRiver() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const torso = makeMesh(new THREE.CapsuleGeometry(0.22, 0.34, 6, 10), mat(PALETTE.aoBaBaVy), [0, 0, 0]);
  bodyPivot.add(torso);
  addKhanRan(bodyPivot, 0.24, 0.21);

  const head = buildChibiHead({ hairPin: true });
  head.position.set(0, 0.50, 0);
  // Kính lặn nhỏ màu vàng đồng dễ thương
  const goggleFrame = new THREE.Group();
  goggleFrame.position.set(0, 0.02, 0.24);
  goggleFrame.add(makeMesh(new THREE.TorusGeometry(0.075, 0.016, 6, 10), mat(PALETTE.lampGold), [-0.09, 0, 0]));
  goggleFrame.add(makeMesh(new THREE.TorusGeometry(0.075, 0.016, 6, 10), mat(PALETTE.lampGold), [0.09, 0, 0]));
  goggleFrame.add(makeMesh(new THREE.CircleGeometry(0.068, 10), mat(0x9be6f5, { transparent: true, opacity: 0.45, roughness: 0.15 }), [-0.09, 0, 0.005]));
  goggleFrame.add(makeMesh(new THREE.CircleGeometry(0.068, 10), mat(0x9be6f5, { transparent: true, opacity: 0.45, roughness: 0.15 }), [0.09, 0, 0.005]));
  head.add(goggleFrame);
  bodyPivot.add(head);

  // Giỏ mây sau lưng (to hơn khi nâng cấp basket)
  const basket = new THREE.Group();
  basket.position.set(0, 0.04, -0.32);
  basket.add(makeMesh(new THREE.CylinderGeometry(0.22, 0.16, 0.34, 10), mat(0xc49558, { roughness: 0.88 })));
  basket.add(makeMesh(new THREE.TorusGeometry(0.22, 0.028, 6, 12), mat(PALETTE.woodDark), [0, 0.17, 0], [Math.PI / 2, 0, 0]));
  bodyPivot.add(basket);

  // Bình oxy nhỏ khi nâng cấp oxygen
  const oxyTank = new THREE.Group();
  oxyTank.position.set(0.24, 0.02, -0.22);
  oxyTank.add(makeMesh(new THREE.CapsuleGeometry(0.075, 0.26, 5, 8), mat(0xe2c044, { metalness: 0.2, roughness: 0.5 })));
  oxyTank.add(makeMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 6), mat(0x3a4a52), [0, 0.18, 0]));
  oxyTank.visible = false;
  bodyPivot.add(oxyTank);

  // Tay bơi
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.26, 5, 8);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 0.16, 0);
  leftArm.add(makeMesh(armGeo, mat(PALETTE.aoBaBaVy), [0, -0.15, 0]));
  leftArm.add(makeMesh(new THREE.SphereGeometry(0.062, 7, 6), mat(PALETTE.skin, { flatShading: false }), [0, -0.31, 0]));

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 0.16, 0);
  rightArm.add(makeMesh(armGeo, mat(PALETTE.aoBaBaVy), [0, -0.15, 0]));
  rightArm.add(makeMesh(new THREE.SphereGeometry(0.062, 7, 6), mat(PALETTE.skin, { flatShading: false }), [0, -0.31, 0]));
  bodyPivot.add(leftArm, rightArm);

  // Chân + chân vịt
  const legGeo = new THREE.CapsuleGeometry(0.072, 0.24, 5, 8);
  const finGeo = new THREE.BoxGeometry(0.14, 0.04, 0.28);
  const finMat = mat(PALETTE.lampGold, { roughness: 0.6 });
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11, -0.32, 0);
  leftLeg.add(makeMesh(legGeo, mat(0x2d3238), [0, -0.16, 0]));
  leftLeg.add(makeMesh(finGeo, finMat, [0, -0.33, 0.08]));

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11, -0.32, 0);
  rightLeg.add(makeMesh(legGeo, mat(0x2d3238), [0, -0.16, 0]));
  rightLeg.add(makeMesh(finGeo, finMat, [0, -0.33, 0.08]));
  bodyPivot.add(leftLeg, rightLeg);

  root.userData.parts = { bodyPivot, head, basket, oxyTank, leftArm, rightArm, leftLeg, rightLeg };
  return castAndReceive(root);
}

export function buildBaTu() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const legMat = mat(0x2a2726);
  bodyPivot.add(makeMesh(new THREE.CapsuleGeometry(0.075, 0.22, 5, 8), legMat, [-0.11, 0.18, 0]));
  bodyPivot.add(makeMesh(new THREE.CapsuleGeometry(0.075, 0.22, 5, 8), legMat, [0.11, 0.18, 0]));
  bodyPivot.add(makeMesh(new THREE.CylinderGeometry(0.22, 0.27, 0.56, 10), mat(PALETTE.aoBaBaBaTu), [0, 0.66, 0]));
  addKhanRan(bodyPivot, 0.95, 0.23);

  const armGeo = new THREE.CapsuleGeometry(0.06, 0.24, 5, 8);
  const leftArm = makeMesh(armGeo, mat(PALETTE.aoBaBaBaTu), [-0.27, 0.72, 0.04], [0.25, 0, 0.15]);
  const rightArm = makeMesh(armGeo, mat(PALETTE.aoBaBaBaTu), [0.27, 0.72, 0.04], [0.25, 0, -0.15]);
  bodyPivot.add(leftArm, rightArm);

  const head = buildChibiHead({ skin: PALETTE.skinElder, hair: PALETTE.hairSilver, bun: true });
  head.position.set(0, 1.21, 0);
  bodyPivot.add(head);

  root.userData.parts = { bodyPivot, head, leftArm, rightArm };
  return castAndReceive(root);
}

export function buildGuest(kind) {
  const configs = {
    guest_man: { shirt: 0x5c7457, pants: 0x3a322c, skin: 0xe3b18a, hair: 0x26211f, bun: false, cap: true, capColor: 0x877250 },
    guest_woman: { shirt: 0xc26d72, pants: 0x2c2b30, skin: 0xf1c4a0, hair: 0x241d1c, bun: true, headband: true, headbandColor: 0xf0c975 },
    guest_elder: { shirt: 0xd9cdb8, pants: 0x3b3530, skin: 0xe5b895, hair: 0xd8dce0, bun: true },
    guest_young_woman: { shirt: 0xaba3e6, pants: 0x37344c, skin: 0xffcba7, hair: 0x412720, headband: true, headbandColor: 0xf39f95 },
    guest_girl_mai: { shirt: 0xffab7a, pants: 0x476985, skin: 0xffccac, hair: 0x482a25, headband: true, headbandColor: 0x57c9b3 },
  };
  const cfg = configs[kind] || configs.guest_elder;
  const root = new THREE.Group();
  if (kind === 'guest_girl_mai') root.scale.setScalar(0.76);
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  bodyPivot.add(makeMesh(new THREE.CylinderGeometry(0.21, 0.25, 0.50, 10), mat(cfg.shirt), [0, 0.60, 0]));
  bodyPivot.add(makeMesh(new THREE.BoxGeometry(0.38, 0.22, 0.28), mat(cfg.pants), [0, 0.28, 0.06]));

  const armGeo = new THREE.CapsuleGeometry(0.058, 0.22, 5, 8);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.25, 0.76, 0.02);
  leftArm.add(makeMesh(armGeo, mat(cfg.shirt), [0, -0.13, 0.05], [-0.5, 0, 0]));
  const rightArm = new THREE.Group();
  rightArm.position.set(0.25, 0.76, 0.02);
  rightArm.add(makeMesh(armGeo, mat(cfg.shirt), [0, -0.13, 0.05], [-0.5, 0, 0]));
  bodyPivot.add(leftArm, rightArm);

  const head = buildChibiHead(cfg);
  head.position.set(0, 1.10, 0);
  bodyPivot.add(head);

  root.userData.parts = { bodyPivot, head, leftArm, rightArm };
  return castAndReceive(root);
}

// --- SINH VẬT SÔNG (hướng mặc định: đầu ở +X, đuôi ở -X để khớp heading_deg = 0 là sang phải) ---

export function buildFish(kind) {
  const root = new THREE.Group();
  const specs = {
    ca_linh: { body: PALETTE.caLinh, back: PALETTE.caLinhBack, len: 0.72, h: 0.24, w: 0.14, tailLen: 0.26, stripe: false },
    ca_loc: { body: PALETTE.caLoc, back: PALETTE.caLocStripe, len: 1.48, h: 0.36, w: 0.26, tailLen: 0.42, stripe: true },
    ca_keo: { body: PALETTE.caKeo, back: 0x7c5530, len: 1.05, h: 0.22, w: 0.18, tailLen: 0.34, stripe: false },
  };
  const s = specs[kind] || specs.ca_linh;

  const body = makeMesh(new THREE.SphereGeometry(0.5, 10, 8), mat(s.body, { roughness: 0.48, metalness: 0.12 }), [0, 0, 0], [0, 0, 0], [s.len, s.h, s.w]);
  root.add(body);

  // Vây lưng
  const dorsal = makeMesh(new THREE.ConeGeometry(s.h * 0.65, s.len * 0.45, 5), mat(s.back, { roughness: 0.6 }), [-s.len * 0.05, s.h * 0.46, 0], [0, 0, Math.PI / 2.2], [0.45, 1, 0.25]);
  root.add(dorsal);

  // Sọc đặc trưng của cá lóc
  if (s.stripe) {
    for (let i = -2; i <= 2; i++) {
      root.add(makeMesh(new THREE.BoxGeometry(0.08, s.h * 0.78, s.w * 0.98), mat(s.back), [i * 0.18, 0.03, 0]));
    }
  }

  // Mắt 2 bên đầu (+X)
  const eyeMat = mat(0x14181a, { roughness: 0.2 });
  const irisMat = mat(0xf4e3a8, { roughness: 0.4 });
  for (const side of [-1, 1]) {
    root.add(makeMesh(new THREE.SphereGeometry(s.h * 0.16, 7, 6), irisMat, [s.len * 0.32, s.h * 0.10, side * s.w * 0.38]));
    root.add(makeMesh(new THREE.SphereGeometry(s.h * 0.095, 6, 5), eyeMat, [s.len * 0.35, s.h * 0.10, side * s.w * 0.43]));
  }

  // Đuôi có khớp vẫy
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-s.len * 0.45, 0, 0);
  const tailFin = makeMesh(
    new THREE.ConeGeometry(s.h * 0.78, s.tailLen, 4),
    mat(s.back, { roughness: 0.62 }),
    [-s.tailLen * 0.42, 0, 0],
    [0, 0, -Math.PI / 2],
    [1, 1, 0.24]
  );
  tailPivot.add(tailFin);
  root.add(tailPivot);

  // Dấu hiệu cảnh báo 3D (dùng cho cá lóc lúc giật mình chuẩn bị lao)
  const alertMark = new THREE.Group();
  alertMark.position.set(s.len * 0.15, s.h * 1.15 + 0.35, 0);
  alertMark.add(makeMesh(new THREE.CapsuleGeometry(0.07, 0.24, 4, 6), mat(PALETTE.lampGold, { emissive: PALETTE.lampGold, emissiveIntensity: 0.6 }), [0, 0.18, 0]));
  alertMark.add(makeMesh(new THREE.SphereGeometry(0.075, 6, 5), mat(PALETTE.alertRed, { emissive: PALETTE.alertRed, emissiveIntensity: 0.6 }), [0, -0.05, 0]));
  alertMark.visible = false;
  root.add(alertMark);

  root.userData.parts = { tailPivot, alertMark };
  return castAndReceive(root, true, false);
}

export function buildCaSau() {
  const root = new THREE.Group();
  const bodyMat = mat(PALETTE.caSau, { roughness: 0.82 });
  const bellyMat = mat(PALETTE.caSauBelly, { roughness: 0.85 });
  const ridgeMat = mat(0x283e27, { roughness: 0.9 });

  // Thân chính (đầu ở +X)
  root.add(makeMesh(new THREE.BoxGeometry(1.7, 0.48, 0.72), bodyMat, [0, 0.05, 0]));
  root.add(makeMesh(new THREE.BoxGeometry(1.62, 0.18, 0.62), bellyMat, [0, -0.18, 0]));
  for (let i = -3; i <= 3; i++) {
    root.add(makeMesh(new THREE.ConeGeometry(0.09, 0.18, 4), ridgeMat, [i * 0.22, 0.34, 0.14]));
    root.add(makeMesh(new THREE.ConeGeometry(0.09, 0.18, 4), ridgeMat, [i * 0.22, 0.34, -0.14]));
  }

  // Đầu & hàm có khớp mở khi đuổi
  const headPivot = new THREE.Group();
  headPivot.position.set(0.82, 0.06, 0);
  headPivot.add(makeMesh(new THREE.BoxGeometry(0.95, 0.22, 0.56), bodyMat, [0.44, 0.11, 0]));
  // Mắt vàng rực dữ tợn
  for (const side of [-1, 1]) {
    headPivot.add(makeMesh(new THREE.SphereGeometry(0.095, 7, 6), mat(0xf6c945, { emissive: 0xd98a1e, emissiveIntensity: 0.45 }), [0.16, 0.25, side * 0.22]));
    headPivot.add(makeMesh(new THREE.SphereGeometry(0.045, 6, 5), mat(0x101010), [0.21, 0.26, side * 0.25]));
  }
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0.02, -0.04, 0);
  jawPivot.add(makeMesh(new THREE.BoxGeometry(0.88, 0.14, 0.50), bellyMat, [0.42, -0.06, 0]));
  // Răng nhọn
  const toothMat = mat(PALETTE.cream, { roughness: 0.4 });
  for (let i = 0; i < 4; i++) {
    jawPivot.add(makeMesh(new THREE.ConeGeometry(0.035, 0.11, 4), toothMat, [0.22 + i * 0.18, 0.05, 0.21]));
    jawPivot.add(makeMesh(new THREE.ConeGeometry(0.035, 0.11, 4), toothMat, [0.22 + i * 0.18, 0.05, -0.21]));
  }
  headPivot.add(jawPivot);
  root.add(headPivot);

  // 4 chân chèo ngắn
  for (const sx of [-0.45, 0.45]) {
    for (const sz of [-0.42, 0.42]) {
      root.add(makeMesh(new THREE.BoxGeometry(0.26, 0.16, 0.24), bodyMat, [sx, -0.22, sz], [0, 0, -0.3]));
    }
  }

  // Đuôi 2 đốt quẫy mạnh
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.85, 0, 0);
  tailPivot.add(makeMesh(new THREE.ConeGeometry(0.32, 1.45, 5), bodyMat, [-0.68, 0, 0], [0, 0, Math.PI / 2], [0.75, 1, 0.55]));
  tailPivot.add(makeMesh(new THREE.ConeGeometry(0.11, 0.22, 4), ridgeMat, [-0.35, 0.24, 0]));
  tailPivot.add(makeMesh(new THREE.ConeGeometry(0.09, 0.18, 4), ridgeMat, [-0.72, 0.18, 0]));
  root.add(tailPivot);

  root.userData.parts = { headPivot, jawPivot, tailPivot };
  return castAndReceive(root);
}

// --- THỰC VẬT & ĐẠO CỤ SÔNG ---

export function buildPlant(kind) {
  const root = new THREE.Group();
  const bloomGroup = new THREE.Group();
  root.add(bloomGroup);

  if (kind === "bong_sung") {
    // Lá súng nổi mặt nước + bông hoa hồng nhiều cánh
    const padMat = mat(PALETTE.lotusLeaf, { roughness: 0.75 });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      bloomGroup.add(makeMesh(new THREE.CylinderGeometry(0.42 - i * 0.05, 0.42 - i * 0.05, 0.05, 11, 1, false, 0, Math.PI * 1.82), padMat, [Math.cos(a) * 0.34, 0.02, Math.sin(a) * 0.28], [0, a, 0]));
    }
    const petalMat = mat(PALETTE.lotusPink, { roughness: 0.55 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      bloomGroup.add(makeMesh(new THREE.ConeGeometry(0.10, 0.34, 5), petalMat, [Math.cos(a) * 0.12, 0.20, Math.sin(a) * 0.12], [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55]));
    }
    bloomGroup.add(makeMesh(new THREE.SphereGeometry(0.11, 8, 6), mat(PALETTE.dienDien), [0, 0.22, 0]));
    // Cuống vươn xuống dưới nước
    root.add(makeMesh(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6), mat(0x4b6e44), [0, -1.1, 0]));
  } else if (kind === "bong_dien_dien") {
    // Cành gỗ mảnh nổi bên bờ + chùm hoa điên điển vàng rực
    const stemMat = mat(0x5d7c46, { roughness: 0.82 });
    const flowerMat = mat(PALETTE.dienDien, { roughness: 0.5, emissive: 0x8a6408, emissiveIntensity: 0.18 });
    root.add(makeMesh(new THREE.CylinderGeometry(0.05, 0.08, 1.4, 6), mat(PALETTE.woodMid), [0, -0.45, 0]));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      bloomGroup.add(makeMesh(new THREE.CylinderGeometry(0.025, 0.035, 0.85, 5), stemMat, [Math.cos(a) * 0.16, 0.38, Math.sin(a) * 0.14], [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45]));
      bloomGroup.add(makeMesh(new THREE.DodecahedronGeometry(0.18, 0), flowerMat, [Math.cos(a) * 0.38, 0.72 + (i % 2) * 0.12, Math.sin(a) * 0.30]));
    }
    bloomGroup.add(makeMesh(new THREE.DodecahedronGeometry(0.22, 0), flowerMat, [0, 0.88, 0]));
  } else {
    // Kèo nèo: bụi cọng xanh tươi hình quạt + hoa vàng trắng nhỏ
    const stalkMat = mat(PALETTE.keoNeo, { roughness: 0.65 });
    const leafMat = mat(0x5e9c49, { roughness: 0.72 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const tilt = 0.25 + (i % 3) * 0.14;
      bloomGroup.add(makeMesh(new THREE.CylinderGeometry(0.032, 0.048, 0.85, 6), stalkMat, [Math.cos(a) * 0.14, 0.36, Math.sin(a) * 0.12], [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt]));
      bloomGroup.add(makeMesh(new THREE.SphereGeometry(0.14, 7, 5), leafMat, [Math.cos(a) * 0.30, 0.72, Math.sin(a) * 0.24], [0, a, 0], [1.2, 0.45, 0.8]));
    }
    bloomGroup.add(makeMesh(new THREE.SphereGeometry(0.10, 7, 5), mat(0xfff1a8), [0, 0.86, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.06, 0.08, 1.3, 6), mat(0x4a6f3d), [0, -0.65, 0]));
  }

  root.userData.parts = { bloomGroup };
  return castAndReceive(root, true, false);
}

export function buildDock() {
  const root = new THREE.Group();
  const postMat = mat(PALETTE.woodDark, { roughness: 0.9 });
  const plankMat = mat(PALETTE.woodLight, { roughness: 0.84 });

  // Sàn bến gỗ trên mặt nước
  for (let i = 0; i < 7; i++) {
    root.add(makeMesh(new THREE.BoxGeometry(0.48, 0.14, 2.4), i % 2 ? plankMat : mat(PALETTE.woodMid), [-1.6 + i * 0.54, 0.42, 0]));
  }
  // Cọc trụ gỗ cắm sâu xuống sông
  for (const px of [-1.5, 0, 1.5]) {
    for (const pz of [-1.0, 1.0]) {
      root.add(makeMesh(new THREE.CylinderGeometry(0.11, 0.13, 4.6, 8), postMat, [px, -1.35, pz]));
    }
  }
  // Cột đèn dầu ấm đánh dấu bến cập
  root.add(makeMesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 7), postMat, [-1.4, 1.5, -0.9]));
  root.add(makeMesh(new THREE.BoxGeometry(0.6, 0.08, 0.08), postMat, [-1.15, 2.45, -0.9]));
  root.add(makeMesh(new THREE.CylinderGeometry(0.14, 0.12, 0.32, 8), mat(PALETTE.lampWarm, { emissive: PALETTE.lampGold, emissiveIntensity: 0.9 }), [-0.9, 2.22, -0.9]));

  return castAndReceive(root);
}

export function buildBoat(withLantern = true) {
  const root = new THREE.Group();
  const hullMat = mat(PALETTE.woodMid, { roughness: 0.85 });
  const trimMat = mat(PALETTE.woodDark, { roughness: 0.9 });
  const seatMat = mat(PALETTE.woodLight, { roughness: 0.82 });

  // Thân ghe tam bản cong 2 mũi
  root.add(makeMesh(new THREE.BoxGeometry(2.2, 0.38, 0.98), hullMat, [0, 0.18, 0]));
  root.add(makeMesh(new THREE.ConeGeometry(0.55, 0.95, 4), hullMat, [1.50, 0.28, 0], [0, Math.PI / 4, -Math.PI / 2.2], [0.75, 1, 1.2]));
  root.add(makeMesh(new THREE.ConeGeometry(0.55, 0.95, 4), hullMat, [-1.50, 0.28, 0], [0, Math.PI / 4, Math.PI / 2.2], [0.75, 1, 1.2]));
  // Mạn thuyền & ván ngồi
  root.add(makeMesh(new THREE.BoxGeometry(2.3, 0.10, 0.08), trimMat, [0, 0.40, 0.48]));
  root.add(makeMesh(new THREE.BoxGeometry(2.3, 0.10, 0.08), trimMat, [0, 0.40, -0.48]));
  for (const sx of [-0.65, 0, 0.65]) {
    root.add(makeMesh(new THREE.BoxGeometry(0.28, 0.07, 0.86), seatMat, [sx, 0.34, 0]));
  }
  if (withLantern) {
    root.add(makeMesh(new THREE.CylinderGeometry(0.035, 0.04, 0.95, 6), trimMat, [1.35, 0.72, 0]));
    root.add(makeMesh(new THREE.SphereGeometry(0.12, 8, 6), mat(PALETTE.lampWarm, { emissive: PALETTE.lampGold, emissiveIntensity: 0.95 }), [1.35, 1.18, 0]));
  }
  return castAndReceive(root);
}

// --- NỘI THẤT QUÁN NHÀ NỔI ---

export function buildStove(upgraded = false) {
  const root = new THREE.Group();
  const baseMat = upgraded ? mat(0x5f4b44, { roughness: 0.62, metalness: 0.18 }) : mat(0x8c4e38, { roughness: 0.88 });
  const trimMat = upgraded ? mat(PALETTE.copper, { roughness: 0.38, metalness: 0.48 }) : mat(PALETTE.woodDark, { roughness: 0.9 });

  // Thân bếp
  root.add(makeMesh(new THREE.BoxGeometry(1.45, 0.86, 1.18), baseMat, [0, 0.43, 0]));
  root.add(makeMesh(new THREE.BoxGeometry(1.54, 0.10, 1.26), trimMat, [0, 0.88, 0]));
  // Cửa lò than phía trước
  root.add(makeMesh(new THREE.BoxGeometry(0.58, 0.36, 0.10), mat(0x1f1411), [0, 0.32, 0.56]));
  const ember = makeMesh(
    new THREE.BoxGeometry(0.46, 0.18, 0.08),
    mat(0xff6b2b, { emissive: 0xff5a1f, emissiveIntensity: 0.9 }),
    [0, 0.24, 0.58]
  );
  ember.visible = false;
  root.add(ember);

  // Nồi nấu + nắp nồi tách riêng (nhún nhảy khi dish_ready)
  const potGroup = new THREE.Group();
  potGroup.position.set(0, 0.94, 0);
  potGroup.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.34, 0.34, 12), mat(upgraded ? 0xd9a86c : PALETTE.clayPot, { roughness: 0.55, metalness: upgraded ? 0.3 : 0.05 }), [0, 0.17, 0]));
  const lid = new THREE.Group();
  lid.position.set(0, 0.35, 0);
  lid.add(makeMesh(new THREE.ConeGeometry(0.43, 0.16, 12), mat(upgraded ? 0xe8c48b : 0x733a27, { roughness: 0.55 }), [0, 0.06, 0]));
  lid.add(makeMesh(new THREE.SphereGeometry(0.075, 8, 6), trimMat, [0, 0.15, 0]));
  potGroup.add(lid);
  root.add(potGroup);

  // Ngọn lửa 3D nhiều lớp khi cooking
  const flames = new THREE.Group();
  flames.position.set(0, 0.92, 0);
  const f1 = makeMesh(new THREE.ConeGeometry(0.28, 0.46, 7), mat(0xff6f22, { emissive: 0xff5a12, emissiveIntensity: 1.0, transparent: true, opacity: 0.88 }), [0, 0.18, 0.16]);
  const f2 = makeMesh(new THREE.ConeGeometry(0.18, 0.38, 6), mat(0xffd85a, { emissive: 0xffc830, emissiveIntensity: 1.1 }), [-0.14, 0.14, 0.12]);
  const f3 = makeMesh(new THREE.ConeGeometry(0.18, 0.34, 6), mat(0xffa028, { emissive: 0xff8c1a, emissiveIntensity: 1.0 }), [0.15, 0.12, 0.10]);
  flames.add(f1, f2, f3);
  flames.visible = false;
  root.add(flames);

  // Vòng sáng báo sẵn sàng / lật cá (material riêng mỗi bếp để đổi màu độc lập)
  const readyHalo = makeMesh(
    new THREE.TorusGeometry(0.58, 0.05, 6, 18),
    new THREE.MeshBasicMaterial({ color: PALETTE.lampGold, transparent: true, opacity: 0.9 }),
    [0, 1.38, 0],
    [Math.PI / 2, 0, 0]
  );
  readyHalo.visible = false;
  root.add(readyHalo);

  // Điểm đặt món chín nhìn rõ trên bếp
  const dishAnchor = new THREE.Group();
  dishAnchor.position.set(0, 1.24, 0);
  root.add(dishAnchor);

  root.userData.parts = { ember, potGroup, lid, flames, readyHalo, dishAnchor };
  return castAndReceive(root);
}

export function buildCounter() {
  const root = new THREE.Group();
  root.add(makeMesh(new THREE.BoxGeometry(2.45, 0.86, 0.96), mat(PALETTE.woodDark, { roughness: 0.86 }), [0, 0.43, 0]));
  root.add(makeMesh(new THREE.BoxGeometry(2.60, 0.10, 1.08), mat(PALETTE.woodLight, { roughness: 0.76 }), [0, 0.90, 0]));

  // 2 khay tre đặt món (slot 0 và slot 1)
  const slotAnchors = [];
  for (let i = 0; i < 2; i++) {
    const sx = (i - 0.5) * 1.12;
    root.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.38, 0.05, 12), mat(0xc79e64, { roughness: 0.85 }), [sx, 0.97, 0]));
    const anchor = new THREE.Group();
    anchor.position.set(sx, 1.01, 0);
    root.add(anchor);
    slotAnchors.push(anchor);
  }
  root.userData.parts = { slotAnchors };
  return castAndReceive(root);
}

export function buildTable() {
  // Khớp chính xác footprint restaurant-layout.json: width = 2.48, depth = 1.72
  const root = new THREE.Group();
  const topMat = mat(PALETTE.woodLight, { roughness: 0.78 });
  const legMat = mat(PALETTE.woodDark, { roughness: 0.88 });

  // Mặt bàn gỗ (nằm gọn bên trong footprint, chừa chỗ 2 ghế ngồi hai bên)
  root.add(makeMesh(new THREE.BoxGeometry(1.74, 0.10, 1.24), topMat, [0, 0.74, 0]));
  for (const lx of [-0.74, 0.74]) {
    for (const lz of [-0.50, 0.50]) {
      root.add(makeMesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), legMat, [lx, 0.36, lz]));
    }
  }
  // 2 ghế đẩu gỗ hai bên (tổng chiều ngang ~2.44 <= 2.48)
  for (const gx of [-1.06, 1.06]) {
    root.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.22, 0.08, 10), mat(PALETTE.woodMid), [gx, 0.44, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.12, 0.42, 8), legMat, [gx, 0.21, 0]));
  }

  // Đệm đỏ + lồng đèn nhỏ (hiện lên cho T1 khi mua seat_upgrade)
  const upgradeSeat = new THREE.Group();
  for (const gx of [-1.06, 1.06]) {
    upgradeSeat.add(makeMesh(new THREE.CylinderGeometry(0.23, 0.23, 0.07, 10), mat(0xc4453d, { roughness: 0.82 }), [gx, 0.50, 0]));
  }
  upgradeSeat.add(makeMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.18, 8), mat(PALETTE.lampWarm, { emissive: PALETTE.lampGold, emissiveIntensity: 0.85 }), [-0.62, 0.88, -0.38]));
  upgradeSeat.visible = false;
  root.add(upgradeSeat);

  // Bát đũa bẩn khi table.dirty === true
  const dirtyGroup = new THREE.Group();
  dirtyGroup.position.set(0, 0.80, 0);
  dirtyGroup.add(makeMesh(new THREE.CylinderGeometry(0.24, 0.18, 0.08, 10), mat(0xd8cfc0), [-0.18, 0.04, 0.08]));
  dirtyGroup.add(makeMesh(new THREE.CylinderGeometry(0.20, 0.15, 0.08, 10), mat(0xc9bfb0), [0.22, 0.04, -0.10]));
  dirtyGroup.add(makeMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 5), mat(PALETTE.woodDark), [0.04, 0.08, 0.02], [0, 0.5, Math.PI / 2]));
  dirtyGroup.add(makeMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 5), mat(PALETTE.woodDark), [0.06, 0.08, -0.05], [0, 0.8, Math.PI / 2]));
  dirtyGroup.visible = false;
  root.add(dirtyGroup);

  const dishAnchor = new THREE.Group();
  dishAnchor.position.set(0, 0.81, 0);
  root.add(dishAnchor);

  const seatAnchor = new THREE.Group();
  seatAnchor.position.set(0, 0.18, -0.68);
  root.add(seatAnchor);

  root.userData.parts = { upgradeSeat, dirtyGroup, dishAnchor, seatAnchor };
  return castAndReceive(root);
}

export function buildCoolerBox() {
  const root = new THREE.Group();
  root.add(makeMesh(new THREE.BoxGeometry(1.12, 0.72, 0.78), mat(0x3a8ea5, { roughness: 0.45 }), [0, 0.36, 0]));
  root.add(makeMesh(new THREE.BoxGeometry(1.18, 0.14, 0.84), mat(0xf2f7f8, { roughness: 0.4 }), [0, 0.76, 0]));
  root.add(makeMesh(new THREE.BoxGeometry(0.26, 0.08, 0.08), mat(0x285666), [0, 0.68, 0.42]));
  return castAndReceive(root);
}

// --- 7 MÓN ĂN 3D ĐẶC SẢN MIỀN TÂY ---

export function buildDish(dishId) {
  const root = new THREE.Group();

  if (dishId === "ca_loc_nuong_trui") {
    // Mẹt tre + lá chuối + cá lóc nướng vàng cháy cạnh + chén muối ớt
    root.add(makeMesh(new THREE.CylinderGeometry(0.46, 0.42, 0.05, 14), mat(0xc79e64), [0, 0.025, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.40, 0.40, 0.02, 12), mat(PALETTE.bananaLeaf), [0, 0.055, 0]));
    root.add(makeMesh(new THREE.SphereGeometry(0.26, 10, 7), mat(0x7c4a26, { roughness: 0.68 }), [-0.03, 0.14, 0], [0, 0.12, 0], [1.45, 0.48, 0.62]));
    root.add(makeMesh(new THREE.ConeGeometry(0.12, 0.22, 4), mat(0x4c2d17), [-0.42, 0.13, 0.04], [0, 0.12, -Math.PI / 2], [0.5, 1, 0.3]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.09, 0.07, 0.06, 8), mat(PALETTE.ceramic), [0.24, 0.09, 0.20]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 8), mat(0xe04832), [0.24, 0.12, 0.20]));
    // Rau thơm xanh nhỏ
    root.add(makeMesh(new THREE.DodecahedronGeometry(0.08, 0), mat(0x63a64e), [0.18, 0.11, -0.18]));
  } else if (dishId === "goi_bong_sung") {
    // Đĩa gốm + núi gỏi bông súng hồng trắng + tôm cam + rau thơm
    root.add(makeMesh(new THREE.CylinderGeometry(0.44, 0.34, 0.07, 14), mat(PALETTE.ceramic, { roughness: 0.38 }), [0, 0.035, 0]));
    root.add(makeMesh(new THREE.ConeGeometry(0.32, 0.24, 10), mat(0xf2d4de, { roughness: 0.72 }), [0, 0.16, 0]));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      root.add(makeMesh(new THREE.TorusGeometry(0.075, 0.028, 6, 8, Math.PI * 1.4), mat(0xeb6e44), [Math.cos(a) * 0.16, 0.18 + (i % 2) * 0.05, Math.sin(a) * 0.16], [0.5, a, 0]));
      root.add(makeMesh(new THREE.SphereGeometry(0.045, 6, 5), mat(PALETTE.lotusPink), [Math.cos(a + 0.5) * 0.20, 0.13, Math.sin(a + 0.5) * 0.20]));
    }
    root.add(makeMesh(new THREE.DodecahedronGeometry(0.07, 0), mat(0x5fa14b), [0, 0.28, 0]));
  } else if (dishId === "lau_ca_linh_dien_dien") {
    // Nồi lẩu tròn + nước vàng cam + hoa điên điển vàng rực + cá linh bạc
    root.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.36, 0.24, 14), mat(0xb8c0c4, { metalness: 0.35, roughness: 0.42 }), [0, 0.12, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 12), mat(0xe39c3b, { roughness: 0.25 }), [0, 0.23, 0]));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      root.add(makeMesh(new THREE.DodecahedronGeometry(0.068, 0), mat(PALETTE.dienDien), [Math.cos(a) * 0.20, 0.27, Math.sin(a) * 0.20]));
    }
    root.add(makeMesh(new THREE.SphereGeometry(0.11, 8, 6), mat(PALETTE.caLinh), [0, 0.27, 0], [0, 0.4, 0], [1.4, 0.5, 0.7]));
  } else if (dishId === "canh_chua_ca_loc") {
    // Tô sứ sâu + nước canh chua đỏ cam + khứa cá + cà chua + đậu bắp
    root.add(makeMesh(new THREE.CylinderGeometry(0.42, 0.26, 0.24, 14), mat(PALETTE.ceramic, { roughness: 0.36 }), [0, 0.12, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.37, 0.37, 0.03, 12), mat(0xdc7633, { roughness: 0.22 }), [0, 0.23, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 8), mat(0xf2e8d2), [0, 0.26, 0]));
    root.add(makeMesh(new THREE.SphereGeometry(0.075, 7, 5), mat(0xe04236), [0.17, 0.26, 0.10]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.042, 0.042, 0.14, 6), mat(0x5da844), [-0.18, 0.26, 0.08], [0, 0.4, Math.PI / 2]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.042, 0.042, 0.14, 6), mat(PALETTE.dienDien), [-0.08, 0.26, -0.18], [0, -0.5, Math.PI / 2]));
  } else if (dishId === "ca_keo_nuong") {
    // Đĩa lá chuối + 3 con cá kèo nướng xiên que bóng mật
    root.add(makeMesh(new THREE.CylinderGeometry(0.44, 0.38, 0.05, 14), mat(0x6b4730), [0, 0.025, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.02, 12), mat(PALETTE.bananaLeaf), [0, 0.055, 0]));
    for (let i = -1; i <= 1; i++) {
      root.add(makeMesh(new THREE.CapsuleGeometry(0.052, 0.42, 5, 8), mat(0xb86e2e, { roughness: 0.45 }), [0, 0.11, i * 0.13], [0, 0, Math.PI / 2]));
      root.add(makeMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.66, 5), mat(0xdec08a), [0.05, 0.11, i * 0.13], [0, 0, Math.PI / 2]));
    }
  } else if (dishId === "lau_mam") {
    // Nồi đất lớn đặc sản lẩu mắm: nước nâu đậm + topping rực rỡ đầy đặn
    root.add(makeMesh(new THREE.CylinderGeometry(0.46, 0.38, 0.26, 14), mat(PALETTE.clayPot, { roughness: 0.72 }), [0, 0.13, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.41, 0.41, 0.04, 12), mat(0x5e3422, { roughness: 0.28 }), [0, 0.25, 0]));
    root.add(makeMesh(new THREE.DodecahedronGeometry(0.085, 0), mat(PALETTE.dienDien), [-0.18, 0.29, 0.12]));
    root.add(makeMesh(new THREE.DodecahedronGeometry(0.085, 0), mat(PALETTE.keoNeo), [0.18, 0.29, -0.10]));
    root.add(makeMesh(new THREE.SphereGeometry(0.10, 7, 5), mat(PALETTE.caKeo), [0.04, 0.29, 0.16], [0, 0, 0], [1.3, 0.6, 0.7]));
    root.add(makeMesh(new THREE.SphereGeometry(0.095, 7, 5), mat(PALETTE.caLinh), [-0.12, 0.29, -0.14], [0, 0.8, 0], [1.2, 0.6, 0.7]));
    root.add(makeMesh(new THREE.ConeGeometry(0.035, 0.14, 5), mat(0xd92b2b), [0.22, 0.29, 0.14], [0.4, 0, 0.8]));
  } else {
    // Cháo trắng hành lá
    root.add(makeMesh(new THREE.CylinderGeometry(0.36, 0.24, 0.22, 12), mat(0xd8cbb8, { roughness: 0.62 }), [0, 0.11, 0]));
    root.add(makeMesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 12), mat(0xfaf6ec, { roughness: 0.3 }), [0, 0.21, 0]));
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1;
      root.add(makeMesh(new THREE.BoxGeometry(0.05, 0.02, 0.03), mat(0x4d9442), [Math.cos(a) * 0.13, 0.23, Math.sin(a) * 0.13], [0, a, 0]));
    }
  }

  return castAndReceive(root, true, false);
}

// Bảng builder cho Asset Registry
export const PROCEDURAL_BUILDERS = {
  ut_vy_quan: () => buildUtVyQuan(),
  ut_vy_river: () => buildUtVyRiver(),
  ba_tu: () => buildBaTu(),
  guest_man: () => buildGuest("guest_man"),
  guest_woman: () => buildGuest("guest_woman"),
  guest_elder: () => buildGuest("guest_elder"),
  guest_young_woman: () => buildGuest("guest_young_woman"),
  guest_girl_mai: () => buildGuest("guest_girl_mai"),
  ca_linh: () => buildFish("ca_linh"),
  ca_loc: () => buildFish("ca_loc"),
  ca_keo: () => buildFish("ca_keo"),
  ca_sau: () => buildCaSau(),
  bong_dien_dien: () => buildPlant("bong_dien_dien"),
  bong_sung: () => buildPlant("bong_sung"),
  keo_neo: () => buildPlant("keo_neo"),
  dock: () => buildDock(),
  boat: () => buildBoat(true),
  boat_delivery: () => buildBoat(true),
  stove_basic: () => buildStove(false),
  stove_upgraded: () => buildStove(true),
  counter: () => buildCounter(),
  table: () => buildTable(),
  cooler_box: () => buildCoolerBox(),
  ca_loc_nuong_trui: () => buildDish("ca_loc_nuong_trui"),
  goi_bong_sung: () => buildDish("goi_bong_sung"),
  lau_ca_linh_dien_dien: () => buildDish("lau_ca_linh_dien_dien"),
  canh_chua_ca_loc: () => buildDish("canh_chua_ca_loc"),
  ca_keo_nuong: () => buildDish("ca_keo_nuong"),
  lau_mam: () => buildDish("lau_mam"),
  chao_trang: () => buildDish("chao_trang"),
};
