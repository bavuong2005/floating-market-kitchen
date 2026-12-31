import * as THREE from '../vendor/three.module.min.js';
import { blade, DetailBatch, disposeDetails, glowMap, glowMaterial } from './scenery.js';

// Leave the swimming lane at z = 0 clear. The bank and roots use real depth so
// that passing each grove reveals a new silhouette behind the fish.
const { sin, cos } = Math;
const shelf = x => -20.6 + 3.6 * cos(x * 0.24) + 1.85 * sin(x * 0.51) + 0.42 * cos(x * 1.36);
const distant = x => -13.8 + 3.5 * sin(x * 0.19) + 1.8 * cos(x * 0.5);

function bank(group, height, z, top, foot) {
  const a = new THREE.Color(top), b = new THREE.Color(foot);
  const positions = [], colors = [], indices = [];
  for (let i = 0; i <= 480; i++) {
    const x = i * 0.4 - 46;
    const y = height(x);
    const i0 = i * 3;
    positions.push(x,y,z, x,y-2.3,z+1.3, x,-38,z+2.2);
    colors.push(...a.toArray(), ...a.clone().lerp(b, 0.18).toArray(), ...b.toArray());
    if (i === 480) break;
    for (let j = i0; j <= i0+1; j++) indices.push(j,j+1,j+3, j+3,j+1,j+4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
}

function frondMaterial(time) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uCurrent = time;
    shader.vertexShader = 'uniform float uCurrent;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float phase = instanceMatrix[3].x * 0.85 + instanceMatrix[3].z * 1.5 + uCurrent;
      transformed.x += sin(phase + position.y * 4.2) * position.y * 0.42;
      transformed.z += cos(phase * 1.4 + position.y) * position.y * 0.07;
    `);
  };
  return mat;
}

function addRoots(group, x, z, spread, stones, fern, broad) {
  // Veins and stilt roots join the same piece of bank. Merge them into a
  // single draw per grove and taper both the big arches and their fine tips.
  const points = [], colors = [], indices = [];
  const path = (control, radius, end = 0.025) => {
    const curve = new THREE.CatmullRomCurve3(control.map(p => new THREE.Vector3(...p)));
    const steps = 18, sides = 7;
    const frames = curve.computeFrenetFrames(steps, false);
    const normal = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, center = curve.getPointAt(t);
      const r = end + radius * (1 - t) ** 1.35 * (1 + 0.046 * sin(t * 23));
      for (let j = 0; j < sides; j++) {
        const angle = j * Math.PI * 2 / sides;
        normal.copy(frames.normals[i]).multiplyScalar(cos(angle)).addScaledVector(frames.binormals[i], sin(angle));
        p.copy(center).addScaledVector(normal, r);
        const shade = THREE.MathUtils.smoothstep(0.52 + normal.y * 0.22 + normal.z * 0.26, 0.35, 0.72);
        colors.push(0.36 + shade * 0.56, 0.32 + shade * 0.44, 0.38 + shade * 0.32);
        const a = points.length / 3, b = a + (j === sides - 1 ? 1 - sides : 1);
        points.push(p.x, p.y, p.z);
        if (i < steps) indices.push(a,b,a+sides, b,b+sides,a+sides);
      }
    }
  };
  const lean = 1.2 * sin(x * 2.87);
  const reach = 0.85 + 0.16 * cos(x);
  const depth = distant(x) - 4;
  path([[x,0.25,z],[x+lean,-2.35,z+0.4],[x+lean*0.44,-4.5,z+1.2],
    [x-lean*1.4,-7.4,z+0.2],[x-lean*1.8,depth,z-0.6]], 1.23, 0.16);
  for (const k of [-3,-2,-1,1,2,3]) {
    const dx = spread * k / 3, side = Math.sign(k), f = 1 + cos(k * 2.5 + x);
    const y = -0.85 - (3 - Math.abs(k)) * 0.87, end = distant(x + dx) - 4;
    const jointX = x + dx * 0.74, jointY = y - (2.5 + 0.5 * f) * reach;
    path([[x+lean*0.65,y,z+0.4],[x+dx*0.46,y-0.72,z+f],[jointX,jointY,z+f],
      [x+dx*0.82+side*f*0.55,jointY-2.5,z+f*0.71],[x+dx,end,z-0.83]], 0.46 + f * 0.12);
    path([[jointX,jointY,z+f],[jointX+side*1.2,jointY-1.05,z+f-0.18],
      [jointX+side*1.35,jointY-2.41,z+f*0.62],[jointX+side*2.1,jointY-4.3-f,z+0.24]], 0.16);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x6b5c62, vertexColors: true, fog: false })));

  // Mossy soil is visible from below, even when the above-water bank is culled.
  for (let i = -6; i <= 6; i++) {
    const px = x + i * spread / 6, a = i * 2.32 + x;
    const size = (1.14 - Math.abs(i) * 0.126) * (1 + 0.13 * cos(a));
    const pz = z + 0.43 * sin(a);
    stones.place(px,0.2,pz,2.35*size,1.9*size,1.72*size,0x318289,0,0,0.12*sin(a));
    stones.place(px,0.02,pz+1.26*size,1.65*size,0.93*size,1.1*size,0x52b79c,0,0,0.19*cos(a));
    for (let j = 0; j < 6; j++) {
      const length = size * (1.3 + cos(j * 2.86 + a)) + 0.42;
      const wide = j % 3 === 0;
      (wide ? broad : fern).place(px+j*0.12, -0.24, pz+1.92*size, wide ? 0.33 : 0.078, length, length*0.58,
        wide ? 0x3ba486 : 0x287974, Math.PI, j*2.4, 0.43*sin(j+a));
    }
  }
}

function addPearls(group, time) {
  const pos = [], sizes = [];
  for (let i = 0; i < 28; i++) {
    const x = i * 4.81 - 10;
    for (let k = 0; k < 9; k++) {
      pos.push(x + sin(k * 2.63) * 0.39, (i * 7.35 + k * 1.83) % 29, -1.6 - (i % 5) * 1.65);
      sizes.push(0.05 + 0.125 * (0.5 + 0.5 * sin(i * 14 + k * 4.3)));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('diameter', new THREE.Float32BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCurrent: time, uPixels: { value: 720 } },
    vertexShader: `
      uniform float uCurrent, uPixels;
      attribute float diameter;
      varying float strength;
      void main(){
        float depth = mod(position.y - uCurrent * (0.54 + diameter * 1.6), 29.0);
        vec3 p = vec3(position.x + 0.2 * sin(position.x + depth * 1.5), -depth, position.z);
        strength = smoothstep(0.1, 1.2, depth) * smoothstep(0., 1., 29. - depth);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        gl_PointSize = clamp(diameter * uPixels / gl_Position.w, 2., 18.);
      }`,
    fragmentShader: `
      varying float strength;
      void main(){
        vec2 p = gl_PointCoord * 2. - 1.;
        float r = length(p);
        float ring = smoothstep(0.52,0.8,r) * (1. - smoothstep(0.81,1.,r));
        float shine = 1. - smoothstep(0.12,0.38,length(p + vec2(0.32,0.42)));
        gl_FragColor = vec4(0.54, 0.96, 1., (0.32 * ring + shine * 0.84) * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pearls = new THREE.Points(geo, mat);
  pearls.frustumCulled = false;
  group.add(pearls);
  return mat.uniforms;
}

export function makeRiverGarden(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const time = { value: 0 };
  const plant = frondMaterial(time);
  const fern = new DetailBatch(blade(0.35, 0.08, 0.62), plant, 23);
  const broad = new DetailBatch(blade(0.61, 0.29, 0.47), plant, 23);
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const color = [];
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const t = geo.attributes.position.getY(i) * 0.5 + 0.5;
    const band = THREE.MathUtils.smoothstep(t + 0.16 * sin(geo.attributes.position.getX(i) * 3), 0.38, 0.62);
    color.push(0.28 + band * 0.62, 0.42 + band * 0.52, 0.56 + band * 0.38);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const stones = new DetailBatch(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), 22);
  const buds = new DetailBatch(new THREE.SphereGeometry(1,7,5), new THREE.MeshBasicMaterial({ fog: false }), 24);
  const halo = glowMap();
  const blooms = new DetailBatch(new THREE.PlaneGeometry(1,1), glowMaterial(halo, 0xffffff, 0.38), 24);
  bank(group, distant, -20, 0x1b8493, 0x0c3659);
  bank(group, shelf, -11, 0x125878, 0x103356);
  for (const x of [2, 37, 49, 83, 104]) addRoots(group, x, -18, 5.6 + 1.6 * cos(x), stones, fern, broad);
  for (let i = 0; i < 190; i++) {
    const x = i * 0.89 - 30;
    for (const [layer, z, tint] of [[distant,-20,0x298795], [shelf,-11,0x216780]]) {
      const y = layer(x);
      const r = 0.91 + 0.54 * cos(i * 2.8);
      if (i % 3 && cos(i * 0.4) > 0.15) stones.place(x, y - 1.2, z, 1.55, r * 1.26, 1.1, tint);
      if (i % 3 === 0) stones.place(x, y - 6.7, z + 0.12, 2.75, 6.15 + r, 1.75, tint, 0, 0, sin(i) * 0.13);
      for (let j = 0; j < 5; j++) {
        const h = 1.4 + 3.8 * (0.5 + 0.5 * cos(x * 0.74 + z)) * (0.7 + 0.29 * sin(j * 4.8 + i));
        fern.place(x, y - 0.84, z - 0.6, 0.16 + j * 0.038, h, h, tint,
          j * 0.043, i + j * 2.4, j * 0.24 - 0.48);
      }
    }
  }
  // Lotus roots hanging from the surface leave gaps of sunlit open water.
  for (let i = 0; i < 62; i++) {
    const x = -14 + i * 2.2 + 1.2 * sin(i * 3.9);
    const z = -5.6 - (i % 4) * 1.7;
    const length = 0.85 + 2.86 * (0.5 + 0.5 * sin(i * 1.8));
    if (cos(x * 0.49 + sin(x * 1.1)) < 0.12) continue;
    for (let j = 0; j < 5; j++) {
      stones.place(x + 0.46*j, -0.12, z+sin(j*3.7), 0.58 + 0.28*cos(j), 0.063, 0.68, 0x429778, 0, j*2.4);
    }
    for (let k = 0; k < 8; k++) {
      const h = length * (0.52 + 0.43 * cos(k * 4.8));
      fern.place(x+0.18*k, 0.15, z, 0.035 + 0.046 * (k % 3), h, h * 0.45, 0x278981,
        Math.PI, k * 2.4, k * 0.08 - 0.28);
    }
  }
  // Amber buds nearest the market, mint through the reeds, lilac in the depths.
  for (let i = 0; i < 74; i++) {
    const x = i * 1.9 - 18 + 0.92 * sin(i * 4.94);
    const bottom = i % 2 === 0;
    const z = bottom ? -3.1 - 1.45 * sin(i * 4) : -9.7;
    const y = bottom ? -31.34 : shelf(x) - 0.58;
    const tint = x < 32 ? 0xffbd48 : x < 69 ? 0x67ffd0 : 0xf2aaff;
    const green = x < 32 ? 0x46ba80 : x < 69 ? 0x31b4a5 : 0x6086dc;
    const scale = 0.68 + 0.33 * sin(i * 2.1) + 0.23 * cos(i * 4);
    if (!bottom) {
      // Extend past the sand even on the highest shelves.
      const h = (y + 39) / 2;
      stones.place(x,y-h,z,2.9,h + 0.5,2.15,0x1e6083,0,0,0.09*cos(i));
    }
    for (let k = 0; k < 9; k++) {
      const t = k * 2.4;
      const r = scale * (0.52 + 0.27 * cos(k * 0.5));
      stones.place(x+1.5*sin(t), y-0.19, z+0.67*cos(t), r*1.6, r*1.14, r, bottom ? 0x43859a : 0x32708e, 0, t, 0.2*sin(t));
    }
    for (let j = 0; j < 22; j++) {
      const a = j * 2.4;
      const h = (j < 8 ? 2.93 : 1.5) * scale * (1 + 0.34 * cos(i + a));
      const dx = sin(a) * j * 0.036;
      const dz = cos(a) * j * 0.043;
      const tall = j < 8;
      (tall ? fern : broad).place(x+dx,y+0.1,z+dz, (tall ? 0.23 : 0.38)*scale,h,h,
        j % 3 ? green : 0x16878e, tall ? 0.02 : 0.25, a, 0.36 * cos(a));
    }
    for (let k = 0; k < 4; k++) {
      const h = scale * (1.23 + 0.42 * cos(k * 3 + i));
      const bx = x + k * 0.42 - 0.65;
      const bz = z + 0.96;
      fern.place(bx,y,bz,0.025,h,0.1,green);
      buds.place(bx,y+h*0.91,bz,0.085,0.135,0.085,tint, 0,0,0.16*sin(i+k));
      blooms.place(bx,y+h*0.91,bz+0.1,0.92,0.92,1,tint);
    }
  }
  // Low ground cover on either side of the clear sandy channel.
  const shadows = new DetailBatch(new THREE.PlaneGeometry(1,1), new THREE.MeshBasicMaterial({
    map: halo, color: 0x081e46, transparent: true, opacity: 0.68, depthWrite: false,
  }), 18);
  for (let i = 0; i < 130; i++) {
    const x = i * 1.07 - 18;
    const z = i % 3 ? -6.8 + cos(i) * 1.4 : 3.2 + 0.7 * sin(i * 1.56);
    const y = -31.35 + sin((x-50)*0.48)*0.22 + cos((z+5)*0.32+(x-50)*0.05)*0.18;
    const scale = 0.8 + 0.48 * sin(i * 0.87);
    if (scale < 0.55) continue;
    shadows.place(x,y+0.075,z,4.6*scale,2.75*scale,1,0xffffff,-Math.PI/2);
    for (let j = 0; j < 12; j++) {
      const a = j * 2.4;
      const h = (z < 0 ? 1.32 : 0.72) * scale * (1.2 + 0.5 * sin(i + a));
      broad.place(x + 0.81*sin(a),y-0.21,z + 0.42*cos(a),0.165*scale,h,h,
        z > 0 ? (j % 3 ? 0x156484 : 0x318781) : (j % 3 ? 0x167f8b : 0x557abe),0.08,a,0.47*cos(a));
    }
    stones.place(x,y-0.14,z-0.1,0.91*scale,0.54*scale,0.82*scale,0x1b526d,0,i);
    if (z < 0) stones.place(x+0.32,y-0.15,z-1.2,2.1,1.87*scale,1.43,0x1a5377,0,i,0.3);
  }
  for (const batch of [stones, fern, broad, buds, blooms, shadows]) batch.addTo(group);
  const beads = addPearls(group, time);
  // Small river stones follow the same height field as the sand.
  const ground = new DetailBatch(new THREE.SphereGeometry(1,8,5),
    new THREE.MeshBasicMaterial({ fog: false }), 18);
  for (let i = 0; i < 430; i++) {
    const x = -15 + (i * 6.182) % 130;
    const z = -6.5 + sin(i * 3.75) * 7.15;
    const r = 0.12 + 0.09 * sin(i * 1.42);
    const y = -31.35 + sin((x-50)*0.48)*0.22 + cos((z+5)*0.32+(x-50)*0.05)*0.18;
    ground.place(x,y,z,r*1.6,r*0.68,r,i % 4 ? 0x34647c : 0x6eaaa6,0,i,0.13);
  }
  ground.addTo(group);
  return {
    update(t, depth, high, reduced, pixels) {
      group.visible = depth > 0.03;
      time.value = reduced ? 0 : t;
      beads.uPixels.value = high ? pixels : pixels * 0.85;
    },
    dispose() { halo.dispose(); disposeDetails(group); },
  };
}

