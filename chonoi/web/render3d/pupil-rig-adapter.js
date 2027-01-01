import * as THREE from '../vendor/three.module.min.js';

// actors-v1. Coordinates are measured on mesh-v1, in the unit-height bind pose.
const profiles = {
  hoc_sinh_nam: [.1153, .634, .0128, .036, 0xf1d9c1, 0x100c09, .17672,-.298,-.0467,-1.94,-1.32],
  hoc_sinh_nu:  [.1145, .639, .0117, .0355, 0xf7d8c2, 0x241308, .16905,-.396,.0648,-2.20,-1.15],
};
const { clamp, smoothstep, damp } = THREE.MathUtils;
const { sin, cos, PI } = Math;
const bound = new WeakSet();
const finite = (x, fallback=0) => Number.isFinite(x) ? x : fallback;

// Keep the painted eyes intact at rest. A rounded aperture narrows vertically,
// then the two lids meet on a short arc. Rest space follows head turns and UV splits.
function bindCapsules(material, [x,y,w,h,skin,ink,z,sx,sy,xx,yy]) {
  const blink = {value:0};
  material.customProgramCacheKey = () => 'cho-noi/pupil-capsules/v1';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      pupilBlink:blink, pupilEye:{value:new THREE.Vector4(x,y,w,h)},
      pupilCurve:{value:new THREE.Vector4(sx,sy,xx,yy)}, pupilDepth:{value:z},
      pupilSkin:{value:new THREE.Color(skin)}, pupilInk:{value:new THREE.Color(ink)},
    });
    // Each eye differs from the surrounding skin by up to .0054. Fit a lid
    // through the adjacent skin, and skin its analytic normal with the head.
    shader.vertexShader = shader.vertexShader.replace('#include <common>', [
      '#include <common>', 'varying vec3 pupilRest;', 'uniform vec4 pupilEye, pupilCurve;',
      'uniform float pupilBlink, pupilDepth;',
    ].join('\n')).replace('#include <beginnormal_vertex>', [
      '#include <beginnormal_vertex>',
      'vec2 epV=vec2(abs(position.x),position.y)-pupilEye.xy;',
      'float pad=length(vec2(epV.x,max(0.,abs(epV.y)-.023)));',
      'float lidV=(1.-smoothstep(.020,.036,pad))*smoothstep(.130,.148,position.z)*smoothstep(0.,.66,pupilBlink);',
      'vec2 slope=pupilCurve.xy+2.*epV*pupilCurve.zw;',
      'vec3 lidN=normalize(vec3(-sign(position.x)*slope.x,-slope.y,1.));',
      'objectNormal=mix(objectNormal,lidN,lidV);',
    ].join('\n')).replace('#include <begin_vertex>', [
      '#include <begin_vertex>', 'pupilRest=position;',
      'float faceZ=pupilDepth+dot(epV,pupilCurve.xy+epV*pupilCurve.zw);',
      'transformed.z=mix(position.z,faceZ,lidV);',
    ].join('\n'));
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', [
      '#include <common>', 'varying vec3 pupilRest;', 'uniform vec4 pupilEye;',
      'uniform vec3 pupilSkin, pupilInk;', 'uniform float pupilBlink;',
    ].join('\n')).replace('#include <map_fragment>', [
      '#include <map_fragment>',
      'vec2 ep = vec2(abs(pupilRest.x),pupilRest.y)-pupilEye.xy;',
      'float aaP = clamp(.62*fwidth(pupilRest.y),.00045,.012);',
      'if (pupilBlink>0. && pupilRest.z>.134 && abs(ep.x)<.041 && abs(ep.y)<.051) {',
      '  float shut=pupilBlink, end=smoothstep(.45,1.,shut);',
      '  float mask = 1.-smoothstep(.0,.009,length(vec2(ep.x,max(0.,abs(ep.y)-.023)))-.017);',
      '  float h = mix(pupilEye.w,.0045,shut);',
      '  float w = mix(pupilEye.z,.022,end);',
      '  float radius = min(w,h);',
      '  float arc = end*(.002-.005*pow(min(1.,abs(ep.x)/w),2.));',
      '  vec2 q = abs(ep-vec2(0.,arc-.002*shut))-vec2(w,h)+radius;',
      '  float d = length(max(q,0.))+min(max(q.x,q.y),0.)-radius;',
      '  vec3 lid = pupilSkin*(1.+.35*ep.y);',
      '  vec3 clean = mix(diffuseColor.rgb,lid,mask);',
      '  vec3 eye = mix(clean,pupilInk,1.-smoothstep(-aaP,aaP,d));',
      '  diffuseColor.rgb = mix(diffuseColor.rgb,eye,smoothstep(0.,.18,shut));',
      '}',
    ].join('\n'));
  };
  return blink;
}

// Root position, root yaw, gaze requests, blink envelope and action selection
// belong to the scene. Pass a fresh cloneWithSkeleton for each pupil. phase is
// a normalized stride (0 and 1 coincide). Without it, integrate speed locally.
export function bindPupil(root, kind) {
  if (!Object.hasOwn(profiles,kind)) throw Error('Unknown pupil kind');
  let mesh;
  const nodes = new Set();
  root.traverse(node => {
    nodes.add(node);
    if (node.isSkinnedMesh && node.name === kind) mesh = node;
  });
  const girl = kind === 'hoc_sinh_nu';
  if (!mesh || !mesh.material?.map || bound.has(mesh)) throw Error('Expected a fresh actors-v1 clone of '+kind);
  const bones = mesh.skeleton.bones;
  const b = Object.fromEntries(bones.map(bone => [bone.name,bone]));
  const required = ['Hips','Spine','Chest','Neck','Head',...(girl?['Skirt','HairBack','HairSideL','HairSideR','FringeL','FringeR']:['Fringe'])];
  for (const s of ['L','R']) for (const part of ['Shoulder','Arm','Elbow','Wrist','Thigh','Knee','Ankle']) required.push(part+s);
  if (bones.length!==required.length || required.some(k=>!nodes.has(b[k]))) throw Error('Incomplete or shared actors-v1 skeleton');
  const rest = bones.map(bone => [bone.position.clone(),bone.quaternion.clone()]);
  const original = mesh.material, culled = mesh.frustumCulled;
  const material = mesh.material = original.clone();
  const blink = bindCapsules(material,profiles[kind]);
  const hipsY = b.Hips.position.y;
  mesh.frustumCulled = false;
  bound.add(mesh);
  const legs = ['L','R'].map((side,i)=>{
    const thigh=b['Thigh'+side], knee=b['Knee'+side], ankle=b['Ankle'+side];
    const a=knee.position, c=ankle.position;
    return {side, sign:i?-1:1, thigh,knee,ankle, a:Math.hypot(a.y,a.z), c:Math.hypot(c.y,c.z),
      kneeRest:Math.atan2(-a.z,-a.y), ankleRest:Math.atan2(-c.z,-c.y), depth:a.z+c.z, sole:hipsY+a.y+c.y};
  });
  let disposed=false, started=false, walk=0, yaw=0, nod=0, react=0, stride=0, trail=0, ends=0;
  function reset() {
    if (disposed) return;
    bones.forEach((bone,i)=>{bone.position.copy(rest[i][0]);bone.quaternion.copy(rest[i][1]);});
    started=false; walk=yaw=nod=react=stride=trail=ends=blink.value=0;
  }
  function update(state={}) {
    if (disposed || state.paused) return;
    const still=!!state.reducedMotion;
    const dt=clamp(finite(state.dt),0,.1);
    if (started && !still && dt===0) return;
    const t=still ? 0 : finite(state.time);
    const speed=clamp(finite(state.speed),0,5);
    const blend=(old,value,rate)=>started && !still ? damp(old,value,rate,dt) : value;
    const target=clamp(finite(state.lookYaw),girl?-.31:-.48,girl?.31:.48);
    walk=blend(walk,!still && state.action==='walk' ? smoothstep(speed,.01,.57) : 0,8);
    nod=blend(nod,!still && state.action==='talk' ? 1 : 0,12);
    react=blend(react,state.action==='react' ? (still?.38:1) : 0,10);
    yaw=blend(yaw,still?.46*target:target,10);
    stride=Number.isFinite(state.phase) ? state.phase%1 : (stride+dt*clamp(speed/.49,.66,2.45))%1;
    const theta=still ? 0 : 2*PI*stride, swing=walk*cos(theta);
    const lift=still ? 0 : .5+.5*sin(t*2.55);
    const beat=still ? 0 : nod*sin(t*9.3);
    let height=hipsY;
    for (const leg of legs) {
      const {sign,a,c,sole}=leg;
      leg.z=leg.depth+(girl?.046:.049)*sign*swing;
      leg.y=sole+.015*walk*walk*Math.max(0,-sign*sin(theta))**2;
      height=Math.min(height,leg.y+Math.sqrt((a+c)**2-leg.z**2));
    }
    b.Hips.position.y=height-.0015*walk*walk-.003*react*react;
    b.Hips.rotation.y=.032*swing;
    b.Spine.rotation.set(.033*walk+.01*lift-.042*react,-.047*swing,.009*beat);
    b.Chest.rotation.set(.025*beat-.022*react,.33*yaw-.06*swing,.025*react);
    b.Neck.rotation.set(-.012*lift+.024*beat,.23*yaw,0);
    b.Head.rotation.set(.035*beat-.038*react+.012*walk*cos(theta*2),.44*yaw+.012*swing,-.068*react+.017*beat);
    for (const leg of legs) {
      const {sign,side,thigh,knee,ankle,a,c,kneeRest,ankleRest,z,y}=leg;
      const dy=b.Hips.position.y-y;
      const bend=Math.acos(clamp((dy*dy+z*z-a*a-c*c)/(2*a*c),-1,1));
      const pitch=Math.atan2(-z,dy)-Math.atan2(c*sin(bend),a+c*cos(bend));
      thigh.rotation.x=pitch-kneeRest;
      knee.rotation.x=bend-ankleRest+kneeRest;
      ankle.rotation.x=-thigh.rotation.x-knee.rotation.x;
      const wave=side==='L' ? react : .22*react;
      const flick=still ? 0 : wave*sin(t*12);
      b['Shoulder'+side].rotation.set(.05*sign*swing-.095*wave,0,.075*sign*wave);
      b['Arm'+side].rotation.set((girl?-.101+.128*sign*swing:.268*sign*swing)-.135*nod-.245*wave,-sign*.074*wave,sign*((girl?-.026:-.068)+.255*wave+.04*lift));
      b['Elbow'+side].rotation.set(-.105-.14*walk-.18*nod-.52*wave,0,sign*(.15*wave+.06*flick));
      b['Wrist'+side].rotation.set(.08*nod+.08*wave,0,sign*(.24*flick+.068*wave));
    }
    // The back section turns less than the face, particularly at the shoulders.
    // Bounded first-order lag cannot accumulate energy on a long pause.
    trail=blend(trail,yaw,8); ends=blend(ends,trail,6);
    const lag=clamp(trail-yaw,-.15,.15);
    if (girl) {
      const tail=clamp(ends-trail,-.09,.09);
      b.HairBack.rotation.set(.083+.05*walk+.03*react,-.69*yaw+.09*lag,.023*walk*sin(theta-.6)+.08*lag);
      for (const {sign,side} of legs) {
        b['HairSide'+side].rotation.set(.032*walk*sin(theta-.9)+.025*react,.055*tail,sign*(.013*lift+.032*react)+.08*tail);
        b['Fringe'+side].rotation.set(-.018*lift,.16*lag,sign*.017*react+.058*lag);
      }
      b.Skirt.rotation.set(-.015*walk,.029*swing,.023*walk*sin(theta));
    } else {
      b.Fringe.rotation.set(-.013*lift+.019*beat,.09*lag,.022*react);
    }
    blink.value=still ? 0 : clamp(finite(state.blink),0,1);
    started=true;
  }
  function dispose() {
    if (disposed) return;
    reset(); disposed=true;
    mesh.frustumCulled=culled; mesh.material=original; bound.delete(mesh);
    material.dispose(); mesh.skeleton.dispose();
  }
  return {update,reset,dispose};
}
