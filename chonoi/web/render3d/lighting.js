import * as THREE from "../vendor/three.module.min.js";

/**
 * Hệ thống ánh sáng chuyển sắc theo đồng hồ ca chuẩn bảng màu Petit Planet:
 * - Sông (gather): Bình minh đào-kem -> Nắng trưa trong trẻo; không nhuộm sương xám khi ở mặt nước,
 *   chuyển êm sang sương ngọc bích dịu chỉ khi lặn xuống sâu.
 * - Quán (quan): Chạng vạng tím pastel -> Đêm xanh lam sao trời, ánh đèn lồng vàng mật ong ấm áp.
 */

const C_DAWN_SKY = new THREE.Color(0x68bcf7);
const C_NOON_SKY = new THREE.Color(0x4cb2fc);
const C_DAWN_SUN = new THREE.Color(0xfff3d4);
const C_NOON_SUN = new THREE.Color(0xfffcf0);
const C_SURFACE_FOG = new THREE.Color(0xbce8ff);

const C_DUSK_SKY = new THREE.Color(0x2c2858);
const C_NIGHT_SKY = new THREE.Color(0x111e3e);
const C_DUSK_MOON = new THREE.Color(0xcab6ef);
const C_NIGHT_MOON = new THREE.Color(0x88b4e8);

const C_WATER_SHORE = new THREE.Color(0x29a6a4);
const C_WATER_REED = new THREE.Color(0x1b718c);
const C_WATER_DEEP = new THREE.Color(0x0f2f54);

const tmpColor = new THREE.Color();
const tmpFog = new THREE.Color();

/**
 * Tạo IBL Environment Map (PMREM) hoàn toàn offline để gốm sứ, vảy cá, mái ngói, da & gỗ
 * có ánh phản xạ bầu trời pastel / đèn lồng ấm tự nhiên (không còn cảm giác nhựa lì).
 */
export function createPastelEnvMap(renderer, isNight = false) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(isNight ? 0x162645 : 0x3b7299) },
      uMid: { value: new THREE.Color(isNight ? 0x2e2a4a : 0x8a6d5e) },
      uBot: { value: new THREE.Color(isNight ? 0x261a12 : 0x2a6660) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot;
      varying vec3 vP;
      void main() {
        float h = vP.y;
        vec3 col = h >= 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.75, h)) : mix(uMid, uBot, smoothstep(0.0, 0.65, -h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // Đĩa sáng phản chiếu chính (mặt trời dịu / đèn lồng ấm — không làm cháy sáng da & bãi cát!)
  const keyOrb = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 12, 8),
    new THREE.MeshBasicMaterial({ color: isNight ? 0xc79248 : 0xb8a882 })
  );
  keyOrb.position.set(isNight ? 0 : 6, isNight ? 5 : 9, isNight ? 5 : -10);
  envScene.add(keyOrb);

  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return rt;
}

export function createRiverLighting(scene, highQuality) {
  const hemi = new THREE.HemisphereLight(0xeef7ff, 0x569692, 1.32);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffefd0, 1.62);
  sun.position.set(16, 28, 18);
  sun.castShadow = highQuality;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -15;
  sun.shadow.camera.right = 15;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -13;
  sun.shadow.normalBias = 0.017;
  sun.shadow.bias = -0.00026;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x8be4ea, 0.84);
  fill.position.set(-10, 9, 16);
  scene.add(fill);

  scene.fog = new THREE.FogExp2(0xffe7c9, 0.0014);

  return {
    hemi,
    sun,
    fill,
    setQuality(isHigh) {
      sun.castShadow = !!isHigh;
    },
    update(progress, playerX, playerDepth) {
      const p = Math.max(0, Math.min(1, progress));
      // Bầu trời bình minh hồng đào -> nắng trưa trong trẻo
      const sky = tmpColor.copy(C_DAWN_SKY).lerp(C_NOON_SKY, p);
      sun.color.copy(C_DAWN_SUN).lerp(C_NOON_SUN, p);
      sun.intensity = 2.24 + p * 0.28;

      // Theo dõi vị trí Vy để bóng đổ luôn nét quanh người chơi
      const sunAngle = THREE.MathUtils.lerp(0.48, 1.24, p);
      sun.position.set(playerX + Math.cos(sunAngle) * 23, Math.sin(sunAngle) * 32, -14);
      sun.target.position.set(playerX, -playerDepth * 0.5, 0);
      sun.target.updateMatrixWorld();

      // Màu sương mù: trên mặt nước (d < 1.5m) chỉ có sương nắng siêu nhẹ cho chiều sâu pastel,
      // lặn sâu hơn mới hòa dần vào làn nước ngọc bích -> xanh lam thẳm
      const regionColor = tmpFog;
      if (playerX < 40) {
        regionColor.copy(C_WATER_SHORE).lerp(C_WATER_REED, Math.max(0, (playerX - 15) / 25));
      } else {
        regionColor.copy(C_WATER_REED).lerp(C_WATER_DEEP, Math.min(1, (playerX - 40) / 38));
      }
      const depthFrac = Math.max(0, Math.min(1, (playerDepth - 1.4) / 20));
      const bg = sky.clone().lerp(regionColor, Math.min(1, depthFrac * 1.15));
      if (!scene.background || !scene.background.isColor) scene.background = new THREE.Color();
      scene.background.copy(bg);

      const surfaceFog = C_SURFACE_FOG.clone().lerp(C_NOON_SKY, p * 0.78);
      scene.fog.color.copy(surfaceFog).lerp(regionColor.clone().lerp(C_WATER_DEEP, depthFrac * 0.48), Math.min(1, depthFrac * 1.65));
      scene.fog.density = THREE.MathUtils.lerp(0.0028, 0.0115, depthFrac);

      // Giảm ánh sáng đều để mảng sáng–tối Cel-Shading tách ranh giới cực rõ
      hemi.color.copy(sky).lerp(new THREE.Color(0xffffff), 0.30);
      hemi.groundColor.setHex(0x426f8f).lerp(new THREE.Color(0x163d60), Math.min(1, depthFrac * 1.6));
      hemi.intensity = THREE.MathUtils.lerp(0.56, 0.74, depthFrac);
      fill.color.setHex(0x82ccf2).lerp(new THREE.Color(0x42bdd8), Math.min(1, depthFrac * 1.5));
      fill.intensity = THREE.MathUtils.lerp(0.16, 0.32, depthFrac);
    },
  };
}

export function createQuanLighting(scene, highQuality) {
  const hemi = new THREE.HemisphereLight(0xc8daf7, 0x745c67, 1.08);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xd2e2ff, 0.92);
  moon.position.set(19, 17, -4);
  moon.castShadow = highQuality;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 2;
  moon.shadow.camera.far = 60;
  moon.shadow.camera.left = -16;
  moon.shadow.camera.right = 16;
  moon.shadow.camera.top = 14;
  moon.shadow.camera.bottom = -14;
  moon.shadow.bias = -0.0012;
  moon.shadow.normalBias = 0.065;
  moon.shadow.radius = 2.5;
  scene.add(moon);
  moon.target.position.set(8, 0, 5);
  scene.add(moon.target);

  // Đèn vàng mật ong ấm áp chiếu trọn lòng quán & hiên đèn lồng
  const warmMain = new THREE.PointLight(0xffd29a, 28, 17, 2);
  warmMain.position.set(5.0, 4.05, 3.1);
  scene.add(warmMain);

  // Đèn bếp lửa ấm (B1/B2 ở worldZ ≈ 2)
  const stoveLight = new THREE.PointLight(0xffb479, 3, 8, 2);
  stoveLight.position.set(3.3, 1.66, 2.35);
  scene.add(stoveLight);

  // Đèn khu bàn khách & bình sen trước quán
  const diningLight = new THREE.PointLight(0xffdca7, 25, 18, 2);
  diningLight.position.set(11.8, 4.1, 6.25);
  scene.add(diningLight);

  scene.fog = new THREE.FogExp2(0x1a2c4a, 0.0065);

  return {
    hemi,
    moon,
    warmMain,
    stoveLight,
    diningLight,
    setQuality(isHigh) {
      moon.castShadow = !!isHigh;
    },
    update(progress, time, cookingIntensity, reducedMotion, day = 1) {
      const p = Math.max(0, Math.min(1, progress));
      const sky = tmpColor.copy(C_DUSK_SKY).lerp(C_NIGHT_SKY, Math.min(1, p * 1.25));
      if (!scene.background || !scene.background.isColor) scene.background = new THREE.Color();
      scene.background.copy(sky);
      scene.fog.color.copy(sky);

      moon.color.copy(C_DUSK_MOON).lerp(C_NIGHT_MOON, p);
      moon.intensity = THREE.MathUtils.lerp(1.18, 0.92, p);
      hemi.intensity = THREE.MathUtils.lerp(0.62, 0.50, p);

      const flicker = reducedMotion ? 0 : Math.sin(time * 5.2) * 0.04 + Math.sin(time * 9.7) * 0.02;
      const dayBoost = 1 + Math.min(4, Math.max(0, day - 1)) * 0.043;
      warmMain.intensity = (30 + p * 3.8) * dayBoost + flicker * 1.1;
      diningLight.intensity = (28 + p * 4.2) * dayBoost;
      stoveLight.intensity = 2.4 + cookingIntensity * (5.8 + flicker * 2.2);
    },
  };
}
