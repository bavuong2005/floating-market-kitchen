import * as THREE from '../vendor/three.module.min.js';
import { ShaderPass } from '../vendor/postprocessing/ShaderPass.js';

// A short focal range separates the actors from distant houses, without
// blurring the eyes, HUD, or playable objects. Read linear HDR before bloom.
export function makeFocusPass(composer) {
  const sceneBuffer = composer.readBuffer;
  sceneBuffer.depthTexture = new THREE.DepthTexture(sceneBuffer.width, sceneBuffer.height);
  // The second target only receives a full screen triangle. RenderPass and
  // Bloom keep their buffers, while this pass and OutputPass each swap once.
  composer.writeBuffer.samples = 0;
  composer.writeBuffer.depthBuffer = false;
  const pass = new ShaderPass({
    name: 'RiverFocus',
    uniforms: {
      tDiffuse: { value: null }, depthMap: { value: null },
      lens: { value: new THREE.Vector4() }, pixel: { value: new THREE.Vector2() },
      night: { value: 0 },
    },
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D tDiffuse, depthMap;
      uniform vec4 lens;
      uniform vec2 pixel;
      uniform float night;
      float linearDepth(vec2 uv) {
        return lens.x*lens.y / mix(lens.y,lens.x,texture2D(depthMap,uv).x);
      }
      void main() {
        vec3 color = texture2D(tDiffuse,coord).rgb;
        float depth = linearDepth(coord);
        float radius = lens.w * smoothstep(lens.z+0.9, lens.z+6.1, depth);
        if (radius > 0.24) {
          // Twelve taps in a disk. Exclude foreground pixels around silhouettes.
          float weight = 1.0;
          vec2 axis = vec2(1.,0.);
          for (int i=0; i<12; i++) {
            axis = mat2(-0.7374,0.6755,-0.6755,-0.7374)*axis;
            vec2 uv = coord + axis * sqrt((float(i)+0.5)/12.0) * pixel * radius;
            float w = smoothstep(lens.z+0.6,lens.z+2.0,linearDepth(uv));
            color += texture2D(tDiffuse,uv).rgb*w;
            weight += w;
          }
          color /= weight;
        }
        vec2 c = coord*2.0 - 1.0;
        float vignette = smoothstep(0.16,1.8,dot(c,c));
        float luminance = dot(color,vec3(0.2126,0.7152,0.0722));
        vec3 grade = mix(vec3(luminance),color,1.075);
        grade += vec3(0.005,0.003,0.013)*(1.0-smoothstep(0.0,0.25,luminance));
        grade *= 1.0 - vignette * mix(0.17,0.26,night);
        gl_FragColor = vec4(max(vec3(0.),grade),1.);
      }`,
  });
  pass.uniforms.depthMap.value = sceneBuffer.depthTexture;
  pass.prepare = (camera, focus, night, width, height) => {
    pass.uniforms.lens.value.set(camera.near,camera.far,focus,focus > 0 ? Math.min(4.8,height/204) : 0);
    pass.uniforms.pixel.value.set(1/width,1/height);
    pass.uniforms.night.value = night ? 1 : 0;
  };
  return pass;
}
