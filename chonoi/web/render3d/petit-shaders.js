import * as THREE from "../vendor/three.module.min.js";

/**
 * Bộ Shaders & Tranh Bầu Trời phong cách Anime / Ghibli Cel-Shaded 3D:
 * 1. Painted Ghibli Cumulus Skybox (Canvas2D 2048x1024): Mây cụm tròn vẽ mảng sắc nét
 *    trên nền trời tím-san hô (bình minh/hoàng hôn) và xanh cobalt (trưa nắng), đêm sao.
 * 2. Ghibli Mirror Water Shader: Mặt nước phẳng sạch phản chiếu trực tiếp tranh mây trời,
 *    tách mảng màu trong trẻo và viền bọt trắng sắc nét kiểu hoạt hình.
 * 3. Hard 2-Band Cel-Shading + Colored Shadows + Crisp Rim Patcher (cắt mảng sáng tối rõ rệt).
 * 4. Crisp God-Rays, Stylized Riverbed & Instanced Meadow Grass Shaders.
 */

export const PETIT_GLOBALS = {
  uTime: { value: 0 },
  uWindAmp: { value: 1.0 },
  uKeyLightDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
  uShadowTint: { value: new THREE.Color(0x463d78) },
};

export function updatePetitGlobals(time, reducedMotion = false, keyDir = null, shadowHex = null) {
  PETIT_GLOBALS.uTime.value = time;
  PETIT_GLOBALS.uWindAmp.value = reducedMotion ? 0.0 : 1.0;
  if (keyDir) PETIT_GLOBALS.uKeyLightDir.value.copy(keyDir).normalize();
  if (shadowHex !== null) PETIT_GLOBALS.uShadowTint.value.setHex(shadowHex);
}

// ============================================================================
// 1. TRANH BẦU TRỜI MÂY CỤM TRÒN HOẠT HÌNH 2048x1024 (OFFLINE CANVAS2D)
// ============================================================================

const skyTexCache = new Map();

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawCumulusTower(g, cx, baseY, width, height, palette, rand, wrapW) {
  // Tạo 1 cụm mây hoạt hình bằng tập các vòng tròn chồng tầng (puffs) sắc nét, không mờ
  const puffs = [];
  const count = 11 + Math.floor(rand() * 7);
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const spread = (t - 0.5) * 2.0; // -1..1
    const arch = Math.max(0.15, 1.0 - spread * spread * 0.92);
    const px = cx + spread * width * 0.5 + (rand() - 0.5) * width * 0.14;
    const py = baseY - arch * height * (0.35 + rand() * 0.65);
    const r = (0.16 + arch * 0.24 + rand() * 0.11) * Math.min(width, height * 1.35);
    puffs.push({ x: px, y: py, r });
  }
  // Đỉnh tháp mây cuộn cao ở giữa
  puffs.push({ x: cx + (rand() - 0.5) * width * 0.18, y: baseY - height * 0.94, r: height * 0.30 });
  puffs.push({ x: cx - width * 0.22, y: baseY - height * 0.62, r: height * 0.25 });
  puffs.push({ x: cx + width * 0.24, y: baseY - height * 0.68, r: height * 0.26 });

  // Vẽ lặp qua biên ngang wrapW để bầu trời liền mạch 360° không lộ đường nối
  for (const offsetX of [-wrapW, 0, wrapW]) {
    if (cx + offsetX + width < -120 || cx + offsetX - width > wrapW + 120) continue;

    // Lớp 1: Viền đỉnh sáng rực phía mặt trời (hơi nhô lên trên-phải)
    g.fillStyle = palette.lit;
    g.beginPath();
    for (const p of puffs) {
      g.moveTo(p.x + offsetX + p.r, p.y - p.r * 0.08);
      g.arc(p.x + offsetX + p.r * 0.05, p.y - p.r * 0.08, p.r * 1.03, 0, Math.PI * 2);
    }
    g.fill();

    // Lớp 2: Thân mây chính sắc nét
    g.fillStyle = palette.mid;
    g.beginPath();
    for (const p of puffs) {
      const rr = p.r * 0.94;
      g.moveTo(p.x + offsetX + rr, p.y + p.r * 0.11);
      g.arc(p.x + offsetX - p.r * 0.04, p.y + p.r * 0.11, rr, 0, Math.PI * 2);
    }
    g.fill();

    // Lớp 3: Bóng đáy mây cắt mảng đậm (tím mận / xanh lam sâu)
    g.fillStyle = palette.shadow;
    g.beginPath();
    for (const p of puffs) {
      const rr = p.r * 0.78;
      g.moveTo(p.x + offsetX + rr, p.y + p.r * 0.30);
      g.arc(p.x + offsetX - p.r * 0.09, p.y + p.r * 0.30, rr, 0, Math.PI * 2);
    }
    g.fill();

    // Đáy mây bằng phẳng cắt ngang kiểu mây tích thực tế trong phim Ghibli
    g.fillStyle = palette.shadow;
    g.fillRect(cx + offsetX - width * 0.56, baseY - height * 0.14, width * 1.12, height * 0.18);
  }
}

export function getPaintedSkyTexture(mode = "dawn") {
  if (skyTexCache.has(mode)) return skyTexCache.get(mode);
  const w = 2048;
  const h = 1024;
  const horizonY = h * 0.50; // Equirectangular: v=0.5 là đường chân trời (d.y = 0)
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");

  const presets = {
    dawn: {
      sky: [
        [0.0, "#175599"],
        [0.24, "#197dca"],
        [0.39, "#398eda"],
        [0.465, "#62b3e9"],
        [0.50, "#c4e8ee"],
        [1.0, "#1b78b8"],
      ],
      farCloud: { lit: "#fff4d7", mid: "#e7f1ef", shadow: "#a1cae2" },
      nearCloud: { lit: "#fff8de", mid: "#fff7eb", shadow: "#b5d9e9" },
      seed: 109,
    },
    noon: {
      sky: [
        [0.0, "#124695"],
        [0.24, "#1378cb"],
        [0.39, "#3086d8"],
        [0.47, "#56aae9"],
        [0.50, "#b2dee9"],
        [1.0, "#1a68b4"],
      ],
      farCloud: { lit: "#ffffff", mid: "#c7e4ff", shadow: "#588dd6" },
      nearCloud: { lit: "#fffef4", mid: "#edf8fc", shadow: "#a4cbea" },
      seed: 227,
    },
    night: {
      sky: [
        [0.0, "#090e26"],
        [0.26, "#141d4a"],
        [0.42, "#292c68"],
        [0.50, "#47376f"],
        [1.0, "#0c1433"],
      ],
      farCloud: { lit: "#8da6db", mid: "#3d467d", shadow: "#1b1f48" },
      nearCloud: { lit: "#a4bce8", mid: "#4b548c", shadow: "#222652" },
      seed: 317,
    },
  };

  const cfg = presets[mode] || presets.dawn;
  const grad = g.createLinearGradient(0, 0, 0, h);
  for (const [stop, color] of cfg.sky) grad.addColorStop(stop, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Sao anime sáng rõ cho bầu trời đêm (vẽ trước mây để mây che sao tự nhiên)
  const rand = seededRand(cfg.seed);
  if (mode === "night") {
    for (let i = 0; i < 240; i++) {
      const sx = rand() * w;
      const sy = rand() * (horizonY * 0.88);
      const sr = 0.8 + rand() * 2.1;
      g.fillStyle = i % 5 === 0 ? "#ffe7a8" : "#f5f8ff";
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
      if (i % 19 === 0) {
        g.strokeStyle = "rgba(255,248,220,0.85)";
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(sx - sr * 3.5, sy);
        g.lineTo(sx + sr * 3.5, sy);
        g.moveTo(sx, sy - sr * 3.5);
        g.lineTo(sx, sy + sr * 3.5);
        g.stroke();
      }
    }
  }

  // Keep a band of clear sky above the trees. Wide, low clouds at the
  // horizon and isolated taller groups keep their silhouettes as they drift.
  const night = mode === "night";
  const farCount = night ? 14 : 15;
  for (let i = 0; i < farCount; i++) {
    const cx = (i + 0.35 + (rand() - 0.5) * 0.40) * (w / farCount);
    const cw = 98 + rand() * 72;
    const ch = night ? 46 + rand() * 44 : 12 + rand() * 14;
    const baseY = horizonY - 4 - rand() * 16;
    drawCumulusTower(g,cx,baseY,cw,ch,cfg.farCloud,rand,w);
  }
  const nearCount = night ? 12 : 9;
  for (let i = 0; i < nearCount; i++) {
    const cx = (i + 0.55 + (rand() - 0.5) * 0.34) * (w / nearCount);
    const cw = night ? 116 + rand() * 82 : 84 + rand() * 34;
    const ch = night ? 52 + rand() * 54 : 26 + rand() * 25;
    const baseY = horizonY - 1 - rand() * 12;
    drawCumulusTower(g,cx,baseY,cw,ch,cfg.nearCloud,rand,w);
  }
  if (!night) {
    for (let i = 0; i < 17; i++) {
      const cx = (i + rand()) * w / 17;
      const cw = 28 + rand() * 31;
      const ch = 6 + rand() * 10;
      const baseY = horizonY - 65 - rand() * 65;
      drawCumulusTower(g,cx,baseY,cw,ch,cfg.nearCloud,rand,w);
    }
  }

  // Nối êm sát đường chân trời để dưới mặt nước không lộ đường gãy
  const hBand = g.createLinearGradient(0, horizonY - 22, 0, horizonY + 14);
  hBand.addColorStop(0, "rgba(0,0,0,0)");
  hBand.addColorStop(0.75, cfg.sky[4][1]);
  hBand.addColorStop(1, cfg.sky[4][1]);
  g.fillStyle = hBand;
  g.fillRect(0, horizonY - 22, w, 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  skyTexCache.set(mode, tex);
  return tex;
}

// ============================================================================
// 2. GHIBLI MIRROR WATER SHADER (PHẢN CHIẾU MÂY TRỜI PHẲNG SẠCH + BỌT TOON)
// ============================================================================

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec2 vUv;

  float waveHeight(vec2 p, float t) {
    float w1 = sin(p.x * 0.30 + p.y * 0.22 + t * 1.25) * 0.042;
    float w2 = cos(p.x * 0.48 - p.y * 0.34 + t * 1.55) * 0.024;
    return (w1 + w2) * uWaveAmp;
  }

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float eps = 0.35;
    float hC = waveHeight(wp.xz, uTime);
    float hX = waveHeight(wp.xz + vec2(eps, 0.0), uTime);
    float hZ = waveHeight(wp.xz + vec2(0.0, eps), uTime);
    wp.y += hC;

    vec3 tX = normalize(vec3(eps, hX - hC, 0.0));
    vec3 tZ = normalize(vec3(0.0, hZ - hC, eps));
    vNormalW = normalize(cross(tZ, tX));
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSkyProgress;
  uniform sampler2D uSkyDawnTex;
  uniform sampler2D uSkyNoonTex;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uFoamColor;
  uniform float uShoreZ;
  uniform mat4 projectionMatrix;
  uniform sampler2D uReflection;
  uniform float uMirrorWeight;
  uniform float uIsNight;
  uniform float uOpacity;
  uniform vec4 uHouseRect;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec2 vUv;

  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash22(i).x;
    float b = hash22(i + vec2(1.0, 0.0)).x;
    float c = hash22(i + vec2(0.0, 1.0)).x;
    float d = hash22(i + vec2(1.0, 1.0)).x;
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float shoreCurve(float x) {
    return uShoreZ + sin(x * 0.14) * 1.45 + cos(x * 0.065 + 1.2) * 0.95;
  }

  vec3 samplePaintedSky(vec3 dir, float prog, float t) {
    vec3 d = normalize(dir);
    float u = atan(d.x, -d.z) / 6.2831853 + 0.5 + t * 0.0022;
    float v = 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265;
    vec3 cA = texture2D(uSkyDawnTex, vec2(u, clamp(v, 0.01, 0.99))).rgb;
    vec3 cB = texture2D(uSkyNoonTex, vec2(u, clamp(v, 0.01, 0.99))).rgb;
    return mix(cA, cB, clamp(prog, 0.0, 1.0));
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec2 p = vWorldPos.xz;
    float t = uTime;

    float n1 = vnoise(p * vec2(0.26, 0.55) + vec2(t * 0.08, t * 0.10));
    float n2 = vnoise(p * vec2(0.68, 1.65) + vec2(n1 * 0.6 - t * 0.10, t * 0.22));
    float stroke = sin(p.y * 4.8 + sin(p.x * 1.1 + t * 0.65) * 1.1 + n1 * 2.4 + t * 0.85);
    vec3 N = normalize((gl_FrontFacing ? 1.0 : -1.0) * vNormalW + vec3((n1 - 0.5) * 0.055, 0.0, (n2 - 0.5) * 0.05));
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.2);

    vec3 col;
    float alpha = 1.0;

    if (!gl_FrontFacing) {
      // Nhìn ngược từ dưới nước: cắt mảng 2 bậc ngọc bích hoạt hình
      float band = smoothstep(0.38, 0.48, ndv * 0.70 + n1 * 0.30);
      col = mix(vec3(0.06, 0.38, 0.58), vec3(0.38, 0.88, 0.84), band);
      float glint = smoothstep(0.74, 0.80, n2 + 0.14 * stroke);
      col = mix(col, vec3(0.86, 1.0, 0.96), glint * 0.42);
    } else if (uIsNight > 0.5) {
      // Sông đêm Quán Út Vy: mặt nước xanh tím sâu + nét cọ phản chiếu đèn lồng cắt mảng sắc nét
      vec2 center = (uHouseRect.xz + uHouseRect.yw) * 0.5;
      vec2 d = max(vec2(0.0), abs(p - center) - (uHouseRect.yw - uHouseRect.xz) * 0.5);
      float distanceToDeck = length(d);
      float near = exp(-distanceToDeck * 0.42);

      float band = smoothstep(0.42, 0.54, n1 * 0.72 + 0.28 * n2);
      col = mix(uDeepColor, uShallowColor, band * 0.55 + near * 0.18);

      // Nét cọ phản chiếu đèn lồng vàng-cam sắc nét (crisp cel-shaded streaks)
      float along = d.x > d.y ? p.y : p.x;
      float lamp = exp(-pow(abs(fract(along / 4.08 + 0.02 * (n2 - 0.5)) - 0.5) * 4.4, 2.0));
      float corners = exp(-length(abs(p - center) - vec2(8.41, 5.28)) * 0.46);
      float lit = near * lamp * 0.58 + corners * 0.82;
      float brush1 = smoothstep(0.46, 0.52, n2 + 0.22 * stroke);
      float brush2 = smoothstep(0.68, 0.73, n2 + 0.26 * stroke);
      col += vec3(1.0, 0.52, 0.14) * lit * (0.15 + brush1 * 0.55);
      col += vec3(1.0, 0.90, 0.48) * lit * brush2 * 0.66;

      // Vài nét ánh trăng xanh lam sắc gọn ở xa
      float moonRibbon = smoothstep(0.81, 0.85, n2 * 0.70 + 0.34 * sin(p.y * 4.2 + p.x * 0.4 + t * 0.8)) * (1.0 - near * 0.8);
      col = mix(col, vec3(0.36, 0.62, 0.94), moonRibbon * 0.48);

      // Viền bọt toon sắc nét ôm quanh phao nhà nổi
      float edge = abs(distanceToDeck - 0.28 + 0.08 * (n2 - 0.5));
      float foam = (1.0 - smoothstep(0.03, 0.10, edge)) * smoothstep(0.28, 0.42, n1);
      col = mix(col, vec3(0.68, 0.90, 0.98), foam * 0.72);
      alpha = 0.994;
    } else {
      // Leave a turquoise body colour under the sky and the reflected village.
      float shoreDist = max(0.0, p.y - shoreCurve(p.x));
      float shallow = exp(-shoreDist * 0.15);

      float depthBand = smoothstep(0.34, 0.48, shallow * 0.82 + n1 * 0.22);
      vec3 waterBase = mix(uDeepColor, uShallowColor, depthBand);

      // Lấy mẫu trực tiếp tranh bầu trời mây Ghibli theo tia phản xạ
      vec3 R = reflect(-V, N);
      vec3 skyRef = samplePaintedSky(vec3(R.x, max(0.02, R.y), R.z), uSkyProgress, t);

      float skyReflectWeight = clamp(0.20 + fresnel * 0.39 - shallow * 0.16, 0.12, 0.55);
      // Water absorbs more of the warm light in a cloud than in its sharp
      // specular glints. Leave an uninterrupted midtone behind the swimmer.
      col = mix(waterBase, skyRef * vec3(0.50, 0.72, 0.80), skyReflectWeight);

      // Phản chiếu planar của nhà chòi, hàng dừa, ghe & cầu gỗ sắc nét
      if (uMirrorWeight > 0.0) {
        vec4 clip = projectionMatrix * viewMatrix * vec4(p.x, 0.0, p.y, 1.0);
        vec2 uv = 0.5 + vec2(0.5, -0.5) * clip.xy / clip.w;
        uv += vec2(0.0028 * (n2 - 0.5), 0.0045 * stroke * 0.35);
        vec3 reflection = texture2D(uReflection, clamp(uv, 0.002, 0.998)).rgb;
        col = mix(col, reflection * vec3(0.74, 0.88, 0.91), uMirrorWeight * (0.28 + 0.28 * fresnel));
      }

      // Vệt sáng hoạt hình bản to tách mảng rõ
      vec3 L = normalize(uSunDir);
      float align = dot(normalize(L.xz), normalize(-V.xz));
      float sunLane = smoothstep(0.91, 0.99, align);
      float ribbon = smoothstep(0.75, 0.79, n2 * 0.60 + 0.42 * sin(p.y * 4.0 + sin(p.x * 0.9 + t * 0.6) * 1.1 + t * 1.0));
      col = mix(col, uSunColor, ribbon * (0.13 + sunLane * 0.56));

      // Bóng cắt mảng dưới gầm bến gỗ
      vec2 dock = abs(p - vec2(2.0, -2.2));
      float dockShade = 1.0 - smoothstep(0.08, 0.32, length(max(vec2(0.0), dock - vec2(1.76, 0.88))));
      col *= mix(vec3(1.0), vec3(0.45, 0.48, 0.76), dockShade * 0.65);

      // Viền bọt trắng toon sắc nét (cắt cạnh cứng kiểu anime) dọc bờ cát & cọc bến
      float w = shoreDist + 0.12 * sin(p.x * 1.2 + t * 1.2) + 0.14 * (n1 - 0.5);
      float shoreFoam = 1.0 - smoothstep(0.14, 0.21, w);
      float secondRipple = (1.0 - smoothstep(0.03, 0.065, abs(w - 0.82))) * smoothstep(0.38, 0.48, n2);
      float post = length(dock - vec2(1.75, 0.95));
      float postRing = 1.0 - smoothstep(0.025, 0.055, abs(post - 0.34 - 0.035 * sin(t * 2.0)));
      float foam = clamp(shoreFoam + secondRipple * 0.85 + postRing * 0.90, 0.0, 1.0);
      col = mix(col, uFoamColor, foam);

      alpha = mix(uOpacity, 1.0, fresnel * 0.22 + shallow * 0.12 + foam * 0.28);
    }

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPetitWaterMaterial(opts = {}) {
  const isNight = !!opts.isNight;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyProgress: { value: 0.0 },
      uSkyDawnTex: { value: getPaintedSkyTexture("dawn") },
      uSkyNoonTex: { value: getPaintedSkyTexture("noon") },
      uWaveAmp: { value: isNight ? 0.32 : 0.36 },
      uShallowColor: { value: new THREE.Color(isNight ? 0x20536c : 0x51a58d) },
      uDeepColor: { value: new THREE.Color(isNight ? 0x101e39 : 0x30698a) },
      uSkyColor: { value: new THREE.Color(isNight ? 0x222c5c : 0xa6e4ff) },
      uSunColor: { value: new THREE.Color(isNight ? 0xffd27d : 0xfff8dc) },
      uSunDir: { value: new THREE.Vector3(0.25, 0.55, -0.80).normalize() },
      uFoamColor: { value: new THREE.Color(isNight ? 0x9ed8e2 : 0xe1f6de) },
      uReflection: { value: null },
      uMirrorWeight: { value: 0 },
      uShoreZ: { value: opts.shoreZ ?? -8.2 },
      uIsNight: { value: isNight ? 1.0 : 0.0 },
      uOpacity: { value: opts.opacity ?? 0.88 },
      uHouseRect: { value: new THREE.Vector4(-0.6, 16.6, -0.5, 10.6) },
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: isNight,
  });
}

// ============================================================================
// 3. BẦU TRỜI TRANH VẼ TAY GHIBLI SKY DOME SHADER
// ============================================================================

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform sampler2D uSkyTexA;
  uniform sampler2D uSkyTexB;
  uniform float uSkyProgress;
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uStarIntensity;
  uniform float uTime;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float u = atan(d.x, -d.z) / 6.2831853 + 0.5 + uTime * 0.0022;
    float v = 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265;
    vec3 colA = texture2D(uSkyTexA, vec2(u, clamp(v, 0.005, 0.995))).rgb;
    vec3 colB = texture2D(uSkyTexB, vec2(u, clamp(v, 0.005, 0.995))).rgb;
    vec3 col = mix(colA, colB, clamp(uSkyProgress, 0.0, 1.0));

    // Mặt trời và quầng sáng ở đường chân trời
    vec3 sunD = normalize(uSunDir);
    float sunDot = max(dot(d, sunD), 0.0);
    float sunHalo = pow(sunDot, 56.0) * 0.13 + smoothstep(0.991, 0.999, sunDot) * 0.19;
    float sunDisc = smoothstep(0.9980, 0.9985, sunDot) * 1.15;
    col += uSunColor * (sunHalo + sunDisc) * (1.0 - uStarIntensity * 0.92);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPetitSkyMaterial(isNight = false) {
  const dawnTex = getPaintedSkyTexture("dawn");
  const noonTex = getPaintedSkyTexture("noon");
  const nightTex = getPaintedSkyTexture("night");
  return new THREE.ShaderMaterial({
    uniforms: {
      uSkyTexA: { value: isNight ? nightTex : dawnTex },
      uSkyTexB: { value: isNight ? nightTex : noonTex },
      uSkyProgress: { value: 0.0 },
      uTopColor: { value: new THREE.Color(isNight ? 0x090e26 : 0x125ed0) },
      uMidColor: { value: new THREE.Color(isNight ? 0x292c68 : 0x4db5fb) },
      uHorizonColor: { value: new THREE.Color(isNight ? 0x47376f : 0xccefff) },
      uSunColor: { value: new THREE.Color(0xffe094) },
      uSunDir: { value: new THREE.Vector3(0.08, 0.24, -0.96).normalize() },
      uStarIntensity: { value: isNight ? 1.0 : 0.0 },
      uTime: { value: 0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

// ============================================================================
// 4. CRISP VOLUMETRIC GOD-RAYS & STYLIZED RIVERBED SHADERS
// ============================================================================

export function createSoftGodRayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xe4fff4) },
      uOpacity: { value: 0.105 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float horiz = sin(vUv.x * 3.14159265);
        horiz = pow(max(0.0, horiz), 1.9);
        float topFade = 1.0 - smoothstep(0.90, 1.0, vUv.y);
        float botFade = smoothstep(0.0, 0.65, vUv.y);
        float band = vUv.x + vUv.y * 0.07;
        float wave = 0.52 + 0.26 * sin(band * 18.0 + uTime * 0.65) + 0.20 * cos(band * 36.0 - uTime * 0.45);
        float shimmer = smoothstep(0.36, 0.52, wave);
        float a = horiz * topFade * botFade * (0.35 + 0.65 * shimmer) * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createSandyRiverbedMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSandLight: { value: new THREE.Color(0x4cb0ac) },
      uSandDark: { value: new THREE.Color(0x143868) },
      uCausticsColor: { value: new THREE.Color(0xd2fff2) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSandLight;
      uniform vec3 uSandDark;
      uniform vec3 uCausticsColor;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      void main() {
        vec2 p = vWorldPos.xz;
        float t = uTime * 0.48;
        float ripples = sin(p.y * 7.0 + sin(p.x * 1.4) + 2.0 * sin(p.y * 1.4 + p.x));
        float stripe = smoothstep(0.18, 0.30, ripples);
        vec3 base = mix(uSandDark, uSandLight, 0.25 + 0.32 * stripe);
        vec2 uv = p * vec2(1.3, 1.15);
        uv += sin(uv.yx * 0.85 + t) * 0.80 + 0.22 * cos(uv + t * 0.45);
        float crest = sin(uv.x + t) + sin(uv.y - t) + cos(dot(uv, vec2(1.2, 0.85)));
        float caust = 1.0 - smoothstep(0.0, 0.22 + fwidth(crest), abs(crest));
        float pool = smoothstep(0.35, 0.50, 0.50 + 0.35 * sin(p.x * 0.48 - 0.36 * p.y + t));
        vec3 col = base * (0.82 + pool * 0.32) + uCausticsColor * caust * (0.06 + 0.12 * pool);
        col = mix(col, vec3(0.04, 0.08, 0.24), smoothstep(0.0, 9.5, -p.y));
        col *= 1.0 - 0.36 * smoothstep(2.0, 8.0, p.y);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// ============================================================================
// 5. HARD 2-BAND CEL-SHADING + COLORED SHADOWS + CRISP RIM (ANIME/GHIBLI)
// ============================================================================

export function applyPetitMaterial(mat, opts = {}) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData._petitPatched) return mat;
  mat.userData._petitPatched = true;
  if (opts.flatShading === true) mat.flatShading = true;
  else mat.flatShading = false;

  // Bề mặt lì chuẩn tranh minh họa hoạt hình (không bóng dầu PBR)
  mat.metalness = Math.min(mat.metalness || 0, 0.06);
  if (opts.matte !== false && !opts.iridescence) {
    mat.roughness = Math.max(mat.roughness ?? 0.85, 0.90);
  }

  const rimColor = new THREE.Color(opts.rimColor ?? 0xfff2ba);
  const rimPower = opts.rimPower ?? 2.6;
  const rimStrength = opts.rimStrength ?? 0.38;
  const shadowColor = new THREE.Color(opts.shadowLift ?? 0x453b76);
  const toonStrength = opts.toonStrength ?? 0.92;
  const toonCrisp = opts.toonCrisp ?? 0.032; // Cắt mảng CỨNG rõ rệt kiểu 2 ảnh mẫu!
  const sssColor = new THREE.Color(opts.sssColor ?? 0xffb894);
  const sssStrength = opts.sssStrength ?? 0.0;
  const iridescence = opts.iridescence ?? 0.0;
  const fishSwim = opts.fishSwim || null;
  const windSway = opts.windSway || null;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPetitTime = PETIT_GLOBALS.uTime;
    shader.uniforms.uPetitWindAmp = PETIT_GLOBALS.uWindAmp;
    shader.uniforms.uPetitKeyDir = PETIT_GLOBALS.uKeyLightDir;
    shader.uniforms.uPetitRimColor = { value: rimColor };
    shader.uniforms.uPetitRimPower = { value: rimPower };
    shader.uniforms.uPetitRimStrength = { value: rimStrength };
    shader.uniforms.uPetitShadowColor = { value: shadowColor };
    shader.uniforms.uPetitToonStrength = { value: toonStrength };
    shader.uniforms.uPetitToonCrisp = { value: toonCrisp };
    shader.uniforms.uPetitSSSColor = { value: sssColor };
    shader.uniforms.uPetitSSSStrength = { value: sssStrength };
    shader.uniforms.uPetitIridescence = { value: iridescence };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `
        #include <common>
        uniform float uPetitTime;
        uniform float uPetitWindAmp;
        varying vec3 vPetitWorldNormal;
        `
      )
      .replace(
        "#include <worldpos_vertex>",
        /* glsl */ `
        #include <worldpos_vertex>
        vPetitWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
      );

    if (fishSwim) {
      const freq = Number(fishSwim.freq ?? 4.8).toFixed(3);
      const speed = Number(fishSwim.speed ?? 8.2).toFixed(3);
      const amp = Number(fishSwim.amp ?? 0.10).toFixed(3);
      const headX = Number(fishSwim.headX ?? 0.55).toFixed(3);
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        #include <begin_vertex>
        float swimMask = clamp((${headX} - transformed.x) * 0.85, 0.0, 1.45);
        float swimWave = sin(transformed.x * ${freq} + uPetitTime * ${speed}) * ${amp} * swimMask * swimMask * uPetitWindAmp;
        transformed.z += swimWave;
        `
      );
    } else if (windSway) {
      const amp = Number(windSway.amp ?? 0.14).toFixed(3);
      const hStart = Number(windSway.heightStart ?? 1.2).toFixed(3);
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        #include <begin_vertex>
        vec4 wPosTmp = modelMatrix * vec4(transformed, 1.0);
        float swayMask = clamp((transformed.y - ${hStart}) * 0.25, 0.0, 1.5);
        float gust = sin(uPetitTime * 1.9 + wPosTmp.x * 0.35 + wPosTmp.z * 0.25) * ${amp} * swayMask * uPetitWindAmp;
        transformed.x += gust;
        transformed.z += gust * 0.45;
        `
      );
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `
        #include <common>
        uniform vec3 uPetitKeyDir;
        uniform vec3 uPetitRimColor;
        uniform float uPetitRimPower;
        uniform float uPetitRimStrength;
        uniform vec3 uPetitShadowColor;
        uniform float uPetitToonStrength;
        uniform float uPetitToonCrisp;
        uniform vec3 uPetitSSSColor;
        uniform float uPetitSSSStrength;
        uniform float uPetitIridescence;
        varying vec3 vPetitWorldNormal;
        `
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        vec3 viewDirW = normalize(vViewPosition);
        vec3 nView = normalize(normal);
        vec3 nWorld = normalize(vPetitWorldNormal);
        float rimNdv = clamp(dot(nView, viewDirW), 0.0, 1.0);

        // Cel-Shading 2 bậc ổn định tuyệt đối (dựa chủ yếu vào pháp tuyến thế giới, không nhấp nháy theo flicker đèn!)
        float ndl = dot(nWorld, normalize(uPetitKeyDir));
        float baseLum = max(0.02, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
        float pbrRatio = clamp(dot(outgoingLight, vec3(0.299, 0.587, 0.114)) / baseLum, 0.0, 1.8);
        float shadeSignal = mix(ndl * 0.58 + 0.52, pbrRatio * 0.78, 0.24);

        float edge = max(0.048, uPetitToonCrisp);
        float litBand = smoothstep(0.46 - edge, 0.46 + edge, shadeSignal);
        float hiBand = smoothstep(0.84 - edge, 0.84 + edge, shadeSignal);

        // Bóng đổ nhuộm màu tím/lam đậm rõ rệt (đậm hơn hẳn bản cũ để tách khối như 2 ảnh mẫu!)
        vec3 shadowCol = diffuseColor.rgb * mix(vec3(0.40, 0.38, 0.62), uPetitShadowColor * 1.15, 0.65);
        vec3 litCol = diffuseColor.rgb * 1.08;
        vec3 brightCol = diffuseColor.rgb * 1.24 + uPetitRimColor * 0.055;
        vec3 celCol = mix(shadowCol, litCol, litBand);
        celCol = mix(celCol, brightCol, hiBand * 0.72);

        // Giữ lại ánh đèn lồng/bếp phát sáng mạnh ban đêm
        vec3 extraGlow = max(vec3(0.0), outgoingLight - diffuseColor.rgb * 1.12);
        outgoingLight = mix(outgoingLight, celCol + extraGlow * 0.82, uPetitToonStrength);

        if (uPetitSSSStrength > 0.001) {
          float wrapBand = smoothstep(0.25, 0.65, 1.0 - rimNdv) * litBand;
          outgoingLight += uPetitSSSColor * diffuseColor.rgb * wrapBand * uPetitSSSStrength;
        }
        if (uPetitIridescence > 0.001) {
          float iriT = smoothstep(0.35, 0.62, pow(1.0 - rimNdv, 1.6));
          vec3 pearl = mix(vec3(0.38, 0.94, 1.0), vec3(1.0, 0.88, 0.46), litBand);
          outgoingLight += pearl * iriT * uPetitIridescence;
        }

        // Dải viền sáng anime cứng sắc (crisp step rim light phía mặt sáng)
        float rawRim = pow(1.0 - rimNdv, uPetitRimPower);
        float crispRim = smoothstep(0.34, 0.42, rawRim) * (0.35 + 0.65 * litBand);
        outgoingLight += uPetitRimColor * crispRim * uPetitRimStrength;
        #include <opaque_fragment>
        `
      );
  };
  const programKey = "chonoi-anime-cel/" + JSON.stringify({ fishSwim, windSway, flat: !!opts.flatShading });
  mat.customProgramCacheKey = () => programKey;
  mat.needsUpdate = true;
  return mat;
}

// ============================================================================
// 6. TÁN LÁ & CỎ 3D INSTANCED CẮT MẢNG ANIME
// ============================================================================

export function createFoliageCardMaterial(leafTex, tintHex = 0x7cd85c) {
  const mat = new THREE.MeshStandardMaterial({
    map: leafTex,
    color: tintHex,
    alphaTest: 0.42,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  return applyPetitMaterial(mat, {
    rimColor: 0xfff8b5,
    rimPower: 2.2,
    rimStrength: 0.36,
    shadowLift: 0x1e4d5e,
    toonStrength: 0.94,
    toonCrisp: 0.028,
    sssColor: 0xcff562,
    sssStrength: 0.28,
    windSway: { amp: 0.075, heightStart: 0.05 },
  });
}

export function createInstancedGrassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: PETIT_GLOBALS.uTime,
      uWindAmp: PETIT_GLOBALS.uWindAmp,
      uBaseColor: { value: new THREE.Color(0x1b524e) },
      uMidColor: { value: new THREE.Color(0x459e3e) },
      uTipColor: { value: new THREE.Color(0xc5f048) },
      uSunColor: { value: new THREE.Color(0xfff6b0) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindAmp;
      varying float vHeight;
      varying float vSun;
      void main() {
        vHeight = clamp(uv.y, 0.0, 1.0);
        vec3 pos = position;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        float wave = sin(uTime * 2.2 + worldPos.x * 0.42 + worldPos.z * 0.38) * 0.16 * vHeight * vHeight * uWindAmp;
        worldPos.x += wave;
        worldPos.z += wave * 0.5;
        vSun = 0.5 + 0.5 * sin(worldPos.x * 0.22 + worldPos.z * 0.18);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      uniform vec3 uSunColor;
      varying float vHeight;
      varying float vSun;
      void main() {
        // Cắt mảng 3 bậc cứng kiểu tranh hoạt hình Ghibli
        float b1 = smoothstep(0.32, 0.36, vHeight);
        float b2 = smoothstep(0.70, 0.74, vHeight);
        vec3 col = mix(uBaseColor, uMidColor, b1);
        col = mix(col, uTipColor, b2);
        col += uSunColor * b2 * (0.08 + 0.16 * smoothstep(0.45, 0.55, vSun));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
  });
}
