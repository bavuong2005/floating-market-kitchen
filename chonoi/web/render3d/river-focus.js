import * as THREE from '../vendor/three.module.min.js';
import { ShaderPass } from '../vendor/postprocessing/ShaderPass.js';

/**
 * Post-Pass phong cách Anime / Ghibli Cel-Shaded 3D:
 * 1. Screen-Space Ink Outline: Dùng Laplacian Depth (đạo hàm bậc 2 trên chiều sâu tuyến tính)
 *    + Edge sắc độ nhẹ để vẽ viền mực tím-nâu đậm sắc nét bao quanh 100% nhân vật (SkinnedMesh),
 *    nhà sàn, ghe, bàn bếp, cá, cây cối — hoàn toàn sạch trên sàn phẳng, mặt nước và bầu trời!
 * 2. Focus blur nhẹ hậu cảnh ở màn hình chào/thoại (giữ trọn độ sắc nét cho nét mực tiền cảnh).
 * 3. High-Contrast Anime Color Pop Grading (bóng tím chàm sâu, màu chủ thể rực rỡ sắc nét).
 */
export function makeFocusPass(composer) {
  const sceneBuffer = composer.readBuffer;
  sceneBuffer.depthTexture = new THREE.DepthTexture(sceneBuffer.width, sceneBuffer.height);
  composer.writeBuffer.samples = 0;
  composer.writeBuffer.depthBuffer = false;

  const pass = new ShaderPass({
    name: 'GhibliInkAndFocus',
    uniforms: {
      tDiffuse: { value: null },
      depthMap: { value: null },
      lens: { value: new THREE.Vector4() },
      pixel: { value: new THREE.Vector2() },
      night: { value: 0 },
    },
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D tDiffuse;
      uniform sampler2D depthMap;
      uniform vec4 lens;
      uniform vec2 pixel;
      uniform float night;

      float linearDepth(vec2 uv) {
        float z = texture2D(depthMap, uv).x;
        return lens.x * lens.y / mix(lens.y, lens.x, z);
      }

      float luma(vec3 c) {
        return dot(c, vec3(0.299, 0.587, 0.114));
      }

      void main() {
        vec3 color = texture2D(tDiffuse, coord).rgb;
        float dC = linearDepth(coord);

        // Làm mờ hậu cảnh rất nhẹ chỉ khi cận cảnh thoại/album (giữ tiền cảnh sắc lẹm)
        float radius = lens.w * smoothstep(lens.z + 1.2, lens.z + 7.5, dC);
        if (radius > 0.25) {
          float weight = 1.0;
          vec2 axis = vec2(1.0, 0.0);
          for (int i = 0; i < 12; i++) {
            axis = mat2(-0.7374, 0.6755, -0.6755, -0.7374) * axis;
            vec2 uv = coord + axis * sqrt((float(i) + 0.5) / 12.0) * pixel * radius;
            float w = smoothstep(lens.z + 0.8, lens.z + 2.4, linearDepth(uv));
            color += texture2D(tDiffuse, uv).rgb * w;
            weight += w;
          }
          color /= weight;
        }

        // --- SCREEN-SPACE ANIME INK OUTLINE (MẢNH THANH ~1px, SẠCH ĐẸP, KHÔNG LÀM XẤU NHÂN VẬT!) ---
        vec2 ox = vec2(pixel.x * 0.78, 0.0);
        vec2 oy = vec2(0.0, pixel.y * 0.78);
        float dL = linearDepth(coord - ox);
        float dR = linearDepth(coord + ox);
        float dU = linearDepth(coord + oy);
        float dD = linearDepth(coord - oy);

        float minD = min(dC, min(min(dL, dR), min(dU, dD)));

        // Đạo hàm bậc 2 (Laplacian) triệt tiêu mặt phẳng nghiêng như sàn gỗ & mặt nước
        float lapH = abs(dL + dR - 2.0 * dC);
        float lapV = abs(dU + dD - 2.0 * dC);
        float maxLap = max(lapH, lapV);
        float relDepthEdge = maxLap / max(0.95, minD);

        // Chặn viền trên bầu trời vô cực và chỉ vẽ nét mảnh ở đường bao silhouette lớn
        float skyMask = 1.0 - smoothstep(lens.y * 0.48, lens.y * 0.74, minD);
        float distFade = 1.0 - smoothstep(22.0, 58.0, minD);
        float silhouetteInk = smoothstep(0.062, 0.145, relDepthEdge) * skyMask * (0.35 + 0.65 * distFade);

        // Màu mực nâu-tím ấm dịu, độ đậm vừa phải để giữ trọn nét dễ thương của nhân vật chibi
        float ink = clamp(silhouetteInk * mix(0.46, 0.52, night), 0.0, 0.54);
        vec3 inkColor = mix(vec3(0.14, 0.08, 0.20), vec3(0.06, 0.05, 0.13), night);
        color = mix(color, inkColor, ink);

        // --- HIGH-CONTRAST ANIME COLOR POP GRADING ---
        float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
        vec3 grade = mix(vec3(lum), color, mix(1.22, 1.16, night));
        vec3 curved = grade * grade * (3.0 - 2.0 * clamp(grade, 0.0, 1.0));
        grade = mix(grade, curved, mix(0.18, 0.14, night));
        grade += vec3(0.006, 0.002, 0.018) * (1.0 - smoothstep(0.0, 0.26, lum));

        vec2 c = coord * 2.0 - 1.0;
        float vignette = smoothstep(0.35, 1.95, dot(c, c));
        grade *= 1.0 - vignette * mix(0.11, 0.19, night);

        gl_FragColor = vec4(max(vec3(0.0), grade), 1.0);
      }
    `,
  });

  pass.uniforms.depthMap.value = sceneBuffer.depthTexture;
  pass.prepare = (camera, focus, night, width, height) => {
    pass.uniforms.lens.value.set(camera.near, camera.far, focus, focus > 0 ? Math.min(3.6, height / 260) : 0);
    pass.uniforms.pixel.value.set(1 / width, 1 / height);
    pass.uniforms.night.value = night ? 1 : 0;
  };
  return pass;
}
