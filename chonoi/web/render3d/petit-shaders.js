import * as THREE from "../vendor/three.module.min.js";

/**
 * Bộ Shaders GLSL chuẩn phong cách Petit Planet (HoYoverse):
 * 1. Stylized Water Shader: Sóng Gerstner, phản chiếu bầu trời Fresnel, lấp lánh nắng,
 *    lưới caustics Voronoi thời gian thực và viền bọt trắng ôm dọc bờ cát/nhà nổi.
 * 2. Pastel Sky Dome Shader: Chuyển sắc 4 tầng bình minh -> trưa / hoàng hôn -> đêm sao.
 * 3. Soft Volumetric God-Rays Shader: Tia nắng xuyên nước mượt 4 cạnh (0 viền vuông).
 * 4. Underwater Sandy Bed Shader: Đáy cát vàng ấm có caustics Voronoi chuyển động.
 * 5. Petit Toon-SSS, Iridescent Scales, Wind Sway & S-Curve Fish Swim Shader Patcher.
 * 6. Alpha-Card Painterly Foliage & Instanced 3D Meadow Grass Shaders.
 */

export const PETIT_GLOBALS = {
  uTime: { value: 0 },
  uWindAmp: { value: 1.0 },
};

export function updatePetitGlobals(time, reducedMotion = false) {
  PETIT_GLOBALS.uTime.value = time;
  PETIT_GLOBALS.uWindAmp.value = reducedMotion ? 0.0 : 1.0;
}

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec2 vUv;

  float waveHeight(vec2 p, float t) {
    float w1 = sin(p.x * 0.42 + p.y * 0.28 + t * 1.95) * 0.095;
    float w2 = sin(p.x * -0.27 + p.y * 0.56 + t * 1.45) * 0.070;
    float w3 = cos(p.x * 0.78 - p.y * 0.44 + t * 2.55) * 0.040;
    float w4 = sin((p.x + p.y) * 1.25 - t * 2.1) * 0.022;
    return (w1 + w2 + w3 + w4) * uWaveAmp;
  }

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float eps = 0.25;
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
  uniform vec4 uHouseRect; // (minX, maxX, minZ, maxZ) cho viền bọt quanh nhà nổi ban đêm

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec2 vUv;

  // Hash & Voronoi Caustics mượt thời gian thực
  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }

  float shoreCurve(float x) {
    // Đường bờ cong hữu cơ khớp địa hình bờ sông trong river-scene.js
    return uShoreZ + sin(x * 0.14) * 1.45 + cos(x * 0.065 + 1.2) * 0.95;
  }

  float rippleNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash22(i).x, hash22(i+vec2(1,0)).x, f.x),
               mix(hash22(i+vec2(0,1)).x, hash22(i+1.0).x, f.x), f.y);
  }

  // Reflections stretch across wavelets. Perspective filtering prevents a
  // field of tiny white flashes in the distance and on small displays.
  float foil(vec2 uv, float width) {
    vec2 tile = floor(uv);
    vec2 h = hash22(tile);
    vec2 p = fract(uv) - 0.5 + (h-0.5)*vec2(0.17,0.47);
    p.y += 0.09*sin(5.0*p.x + 9.0*h.y + uTime*1.45);
    float life = smoothstep(0.22,0.98,sin(6.28*h.x + uTime * (1.32+h.y)));
    float a = length(p * vec2(1.0,2.4));
    float edge = min(0.16,0.03 + fwidth(a)*0.7);
    return life * (1.0 - smoothstep(width-edge,width+edge,a));
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec2 p = vWorldPos.xz;
    float t = uTime;
    float slow = rippleNoise(p*vec2(0.37,0.83)+vec2(t*0.12,t*0.21));
    float waves = rippleNoise(p*vec2(1.3,4.3)+vec2(slow-t*0.13,t*0.53));
    float crease = sin(16.0*p.y + sin(p.x*3.0+t)*0.95 + slow*4.0 + t*1.62);
    float rip = (waves-0.5)*1.55+0.29*crease;
    vec3 N = normalize((gl_FrontFacing ? 1.0 : -1.0)*vNormalW+vec3((slow-0.5)*0.15,0.0,0.09*rip));
    float ndv = clamp(dot(N,V),0.0,1.0);
    float fresnel = pow(1.0-ndv,3.0);
    vec3 col;
    float alpha = 1.0;
    if (!gl_FrontFacing) {
      col = mix(vec3(0.046,0.39,0.48), vec3(0.35,0.89,0.77), ndv*0.64+0.35*slow);
      col += vec3(0.52,0.98,0.89)*smoothstep(0.61,1.02,waves+0.065*crease)*0.24;
    } else if (uIsNight > 0.5) {
      vec2 center = (uHouseRect.xz + uHouseRect.yw)*0.5;
      vec2 d = max(vec2(0.0),abs(p-center)-(uHouseRect.yw-uHouseRect.xz)*0.5);
      float distanceToDeck = length(d);
      float near = exp(-distanceToDeck*0.48);
      float shoal = 0.29 + 0.22 * slow + 0.095*waves + 0.13*sin(p.y*0.51+p.x*0.23+slow*1.25);
      col = mix(uDeepColor,uShallowColor,shoal*shoal);
      col += vec3(0.033,0.023,0.09)*fresnel;
      float shimmer = foil(p*vec2(0.68,2.28)+vec2(t*0.035,slow*0.38),0.246);
      float reflection = smoothstep(0.48,0.96, waves+0.14*crease+0.12*slow);
      // Small islands of amber directly around each lantern. Leave open water blue.
      float along = d.x > d.y ? p.y : p.x;
      float lamp = exp(-pow(abs(fract(along/4.08+0.036*rip+0.036)-0.5)*4.9,2.0));
      float corners = exp(-length(abs(p-center)-vec2(8.41,5.28))*0.54);
      float lit = near*lamp*0.33+corners*0.63;
      col += vec3(1.,0.40,0.09)*lit*(0.071+reflection*0.52+shimmer*2.05);
      col += vec3(0.11,0.35,0.5)*shimmer*(0.05+0.25*slow);
      float edge = abs(distanceToDeck-0.31+0.15*rip);
      float foam = (1.0-smoothstep(0.02,0.22,edge))*smoothstep(0.19,0.74,slow);
      col += vec3(0.037,0.17,0.23)*foam;
      alpha = 0.994;
    } else {
      float shoreDist = max(0.0,p.y-shoreCurve(p.x));
      float shallow = exp(-shoreDist*0.13);
      col = mix(uDeepColor,uShallowColor,clamp(0.76*shallow+slow*0.43,0.,1.));
      col += (0.018+0.039*shallow)*vec3(0.48,1.0,0.82)*waves;
      col = mix(col, uSkyColor, fresnel*0.116);
      if (uMirrorWeight > 0.0) {
        vec4 clip = projectionMatrix * viewMatrix * vec4(p.x,0.0,p.y,1.0);
        vec2 uv = 0.5 + vec2(0.5,-0.5) * clip.xy / clip.w;
        uv += vec2(0.009*rip,0.018*crease+0.024*(waves-0.5));
        vec3 reflection = texture2D(uReflection,clamp(uv,0.001,0.999)).rgb;
        col = mix(col, reflection*vec3(0.76,0.86,0.89),uMirrorWeight*(0.12+0.44*fresnel));
      }
      vec3 L = normalize(uSunDir);
      float align = dot(normalize(L.xz),normalize(-V.xz));
      float lane = smoothstep(0.963,0.9995,align + 0.007*rip);
      float spec = pow(max(0.0,dot(N,normalize(L+V))),54.0);
      float sparks = foil(p*vec2(1.32,4.08)+vec2(0.1*slow,0.24*sin(t+p.x)),0.288);
      float broad = smoothstep(0.69,1.02,waves*0.84+0.22*slow+0.17*crease);
      col += uSunColor * (spec*(0.1+0.38*broad)+lane*0.08);
      col += (0.135+lane*1.56)*(sparks+0.32*broad)*uSunColor;
      float w = shoreDist + 0.15*sin(p.x*1.4+t) + 0.29*rip;
      float wash = 1.0-smoothstep(0.03,0.8,w);
      wash += 0.30*(1.0-smoothstep(0.01,0.13,abs(w-1.11)));
      vec2 dock = abs(p-vec2(2.,-2.2));
      float post = length(dock-vec2(1.75,0.95));
      float wave = abs(post-0.37-0.055*sin(t*2.4)-0.053*rip);
      wash += 0.38*(1.0-smoothstep(0.014,0.086,wave));
      col *= 1.0-0.48*(1.0-smoothstep(0.,0.68,length(max(vec2(0.),dock-vec2(1.76,0.88)))));
      col = mix(col,uFoamColor,clamp(wash*0.85,0.0,1.0));
      alpha = mix(uOpacity,1.0,fresnel*0.27+shallow*0.11);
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
      uWaveAmp: { value: isNight ? 0.65 : 1.0 },
      uShallowColor: { value: new THREE.Color(isNight ? 0x266794 : 0x18ad97) },
      uDeepColor: { value: new THREE.Color(isNight ? 0x111943 : 0x065275) },
      uSkyColor: { value: new THREE.Color(isNight ? 0x1e3354 : 0xffe2c4) },
      uSunColor: { value: new THREE.Color(isNight ? 0xffd27d : 0xfff8d8) },
      uSunDir: { value: new THREE.Vector3(0.25, 0.55, -0.80).normalize() },
      uFoamColor: { value: new THREE.Color(isNight ? 0x9ed8e2 : 0xfffdf5) },
      uReflection: { value: null },
      uMirrorWeight: { value: 0 },
      uShoreZ: { value: opts.shoreZ ?? -8.2 },
      uIsNight: { value: isNight ? 1.0 : 0.0 },
      uOpacity: { value: opts.opacity ?? 0.76 },
      uHouseRect: { value: new THREE.Vector4(-0.6, 16.6, -0.5, 10.6) },
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: isNight,
  });
}

// --- 2. BẦU TRỜI PASTEL PETIT PLANET SKY DOME SHADER ---

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uStarIntensity;
  uniform float uTime;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.085, h));
    col = mix(col, uTopColor, smoothstep(0.055, 0.24, h));

    // Mặt trời tròn sáng ấm + quầng hào quang mềm (không bị đĩa trắng đục!)
    float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
    float sunHalo = pow(sunDot, 18.0) * 0.18 + pow(sunDot, 78.0) * 0.30 + pow(sunDot, 210.0) * 0.43;
    float sunDisc = smoothstep(0.9986, 0.9988, sunDot) * 1.25;
    col += uSunColor * (sunHalo + sunDisc) * (1.0 - uStarIntensity * 0.85);

    // Sao lấp lánh dịu dàng vào buổi tối (chế độ Quán đêm)
    if (uStarIntensity > 0.01 && h > 0.06) {
      vec2 grid = floor(d.xz / max(0.15, d.y + 0.15) * 42.0);
      float r = hash(grid);
      if (r > 0.985) {
        float twinkle = 0.55 + 0.45 * sin(uTime * 3.0 + r * 80.0);
        col += vec3(1.0, 0.96, 0.84) * twinkle * uStarIntensity * smoothstep(0.06, 0.22, h);
      }
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPetitSkyMaterial(isNight = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTopColor: { value: new THREE.Color(isNight ? 0x12203b : 0x58b6f2) },
      uMidColor: { value: new THREE.Color(isNight ? 0x25385e : 0xfac2be) },
      uHorizonColor: { value: new THREE.Color(isNight ? 0x3b4469 : 0xffe7b8) },
      uSunColor: { value: new THREE.Color(0xffd482) },
      uSunDir: { value: new THREE.Vector3(0.08, 0.26, -0.96).normalize() },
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

// --- 3. SOFT VOLUMETRIC GOD-RAYS SHADER (MỜ MỊN 4 CẠNH, 0 VIỀN VUÔNG!) ---

export function createSoftGodRayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xd8fff2) },
      uOpacity: { value: 0.106 },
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
        // Mờ dần mịn theo đường cong chuông ở hai mép ngang và mờ dần xuống đáy sông
        float horiz = sin(vUv.x * 3.14159265);
        horiz = pow(max(0.0, horiz), 2.4);
        float topFade = 1.0 - smoothstep(0.90, 1.0, vUv.y);
        float botFade = smoothstep(0.0, 0.72, vUv.y);
        float band = vUv.x + vUv.y * 0.07;
        float shimmer = 0.52 + 0.22 * sin(band * 23.0 + uTime * 0.72)
          + 0.18 * cos(band * 47.0 - uTime * 0.53) + 0.08 * cos(band * 94.0 + uTime);
        float a = horiz * topFade * botFade * shimmer * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

// --- 4. ĐÁY SÔNG CÁT VÀNG ẤM CÓ CAUSTICS VORONOI ---

export function createSandyRiverbedMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSandLight: { value: new THREE.Color(0x64aea6) },
      uSandDark: { value: new THREE.Color(0x174f79) },
      uCausticsColor: { value: new THREE.Color(0xbefae8) },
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
        float t = uTime * 0.52;
        float ripples = sin(p.y * 9.0 + sin(p.x * 1.5) + 2.3 * sin(p.y * 1.6 + p.x));
        float stripe = smoothstep(0.55, 1.0, ripples);
        vec3 base = mix(uSandDark, uSandLight, 0.34 + 0.09 * stripe + 0.19 * sin(p.x * 0.6 + p.y));
        vec2 uv = p * vec2(1.4, 1.25);
        uv += sin(uv.yx * 0.88 + t) * 0.88 + 0.25 * cos(uv + t * 0.5);
        float crest = sin(uv.x + t) + sin(uv.y - t) + cos(dot(uv,vec2(1.2,0.85)));
        float caust = 1.0 - smoothstep(0.0, 0.36 + fwidth(crest), abs(crest));
        float pool = 0.38 + 0.31 * sin(p.x * 0.52 - 0.4 * p.y + t) + 0.2 * cos(p.y * 0.7 + t);
        vec3 col = base * (0.82 + pool * 0.45) + uCausticsColor * caust * (0.021 + 0.08 * pool);
        col = mix(col, vec3(0.009, 0.05, 0.12), smoothstep(0.0, 9.0, -p.y));
        col *= 1.0 - 0.45 * smoothstep(2.0, 8.0, p.y);
        gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
      }
    `,
  });
}

// --- 5. PETIT PLANET TOON-SSS, IRIDESCENT SCALES, WIND SWAY & FISH S-CURVE SWIM PATCHER ---

export function applyPetitMaterial(mat, opts = {}) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData._petitPatched) return mat;
  mat.userData._petitPatched = true;
  mat.flatShading = false;

  const rimColor = new THREE.Color(opts.rimColor ?? 0xffe9b5);
  const rimPower = opts.rimPower ?? 2.6;
  const rimStrength = opts.rimStrength ?? 0.36;
  const liftColor = new THREE.Color(opts.shadowLift ?? 0x3a324c);
  const liftAmount = opts.liftAmount ?? 0.22;
  const sssColor = new THREE.Color(opts.sssColor ?? 0xffb894);
  const sssStrength = opts.sssStrength ?? 0.0;
  const iridescence = opts.iridescence ?? 0.0;
  const fishSwim = opts.fishSwim || null; // { freq, speed, amp, len }
  const windSway = opts.windSway || null; // { amp, heightStart }

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPetitTime = PETIT_GLOBALS.uTime;
    shader.uniforms.uPetitWindAmp = PETIT_GLOBALS.uWindAmp;
    shader.uniforms.uPetitRimColor = { value: rimColor };
    shader.uniforms.uPetitRimPower = { value: rimPower };
    shader.uniforms.uPetitRimStrength = { value: rimStrength };
    shader.uniforms.uPetitShadowLift = { value: liftColor };
    shader.uniforms.uPetitLiftAmount = { value: liftAmount };
    shader.uniforms.uPetitSSSColor = { value: sssColor };
    shader.uniforms.uPetitSSSStrength = { value: sssStrength };
    shader.uniforms.uPetitIridescence = { value: iridescence };

    if (fishSwim || windSway) {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <common>",
        /* glsl */ `
        #include <common>
        uniform float uPetitTime;
        uniform float uPetitWindAmp;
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
          // Uốn cong toàn bộ xương sống cá hình chữ S mềm mại (từ đầu +X về đuôi -X)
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
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `
        #include <common>
        uniform vec3 uPetitRimColor;
        uniform float uPetitRimPower;
        uniform float uPetitRimStrength;
        uniform vec3 uPetitShadowLift;
        uniform float uPetitLiftAmount;
        uniform vec3 uPetitSSSColor;
        uniform float uPetitSSSStrength;
        uniform float uPetitIridescence;
        `
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        vec3 viewDirW = normalize(vViewPosition);
        vec3 nView = normalize(normal);
        float rimNdv = clamp(dot(nView, viewDirW), 0.0, 1.0);
        float fresnelRim = pow(1.0 - rimNdv, uPetitRimPower) * uPetitRimStrength;

        // Nâng bóng tối mềm pastel + ấm ửng SSS kiểu Petit Planet (da mặt hồng hào, tán lá xuyên sáng!)
        outgoingLight = mix(outgoingLight, max(outgoingLight, uPetitShadowLift * diffuseColor.rgb * 2.15), uPetitLiftAmount);
        if (uPetitSSSStrength > 0.001) {
          float wrapBand = smoothstep(0.15, 0.72, 1.0 - rimNdv) * (0.45 + 0.55 * rimNdv);
          outgoingLight += uPetitSSSColor * diffuseColor.rgb * wrapBand * uPetitSSSStrength;
        }
        if (uPetitIridescence > 0.001) {
          // Ánh xà cừ vảy cá đổi sắc ngọc-vàng theo góc nhìn
          float iriT = pow(1.0 - rimNdv, 1.8);
          vec3 pearl = mix(vec3(0.45, 0.96, 1.0), vec3(1.0, 0.88, 0.52), smoothstep(0.25, 0.85, iriT));
          outgoingLight += pearl * iriT * uPetitIridescence;
        }
        outgoingLight += uPetitRimColor * fresnelRim * (0.36 + 0.46 * max(0.0, nView.y));
        #include <opaque_fragment>
        `
      );
  };
  const programKey = "chonoi/" + JSON.stringify({ fishSwim, windSway });
  mat.customProgramCacheKey = () => programKey;
  mat.needsUpdate = true;
  return mat;
}

// --- 6. TÁN LÁ PAINTERLY ALPHA-CARD & CỎ 3D INSTANCED MỌC DỌC ĐỒI (CHUẨN PETIT PLANET!) ---

export function createFoliageCardMaterial(leafTex, tintHex = 0x7cd85c) {
  const mat = new THREE.MeshStandardMaterial({
    map: leafTex,
    color: tintHex,
    alphaTest: 0.42,
    roughness: 0.76,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  return applyPetitMaterial(mat, {
    rimColor: 0xfff7b8,
    rimPower: 2.1,
    rimStrength: 0.44,
    shadowLift: 0x2e6b48,
    liftAmount: 0.28,
    sssColor: 0xcff562,
    sssStrength: 0.48,
    windSway: { amp: 0.075, heightStart: 0.05 },
  });
}

export function createInstancedGrassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: PETIT_GLOBALS.uTime,
      uWindAmp: PETIT_GLOBALS.uWindAmp,
      uBaseColor: { value: new THREE.Color(0x4a943c) },
      uTipColor: { value: new THREE.Color(0xbef264) },
      uSunColor: { value: new THREE.Color(0xfff7bf) },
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
      uniform vec3 uTipColor;
      uniform vec3 uSunColor;
      varying float vHeight;
      varying float vSun;
      void main() {
        vec3 col = mix(uBaseColor, uTipColor, smoothstep(0.0, 0.92, vHeight));
        col += uSunColor * smoothstep(0.55, 1.0, vHeight) * (0.12 + 0.14 * vSun);
        gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
  });
}
