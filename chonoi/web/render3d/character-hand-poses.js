import * as T from '../vendor/three.module.min.js';
export const FINGERS = ['thumb','index','middle','ring','little'];
export const HAND_POSES = ['relaxed','open_wave','fist','pinch','point','tray_support','spoon_grip','swim_open'];
const fail=message=>{throw new Error('Character rig: '+message);};
const axis=new T.Vector3(),q=new T.Quaternion();
function control(value,label) {
  if(!Number.isFinite(value)||value<0||value>1)fail(label+' must be in [0,1]');
}
export const JOINT_ENCODING = 'pose[anatomicalSide][finger] = three joint control objects; curl normalized[0,1], root spread[-1,1], thumb root opposition[0,1]; axes/ranges in joints; qDelta=opposition*spread*flex';
function keys(value,expected,label) {
  if(!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==expected.length ||
     expected.some(k=>!Object.hasOwn(value,k))) fail(label+' invalid controls, expected '+expected.join(', '));
}
// On disk the DCC encodes one object per joint. Decode once, without
// mutating the signed sidecar. The compact form is also used by the pose API.
export function validateHandPose(pose,label,encoding) {
  if(encoding!==undefined && encoding!==JOINT_ENCODING)fail(label+' unknown handPoseEncoding');
  const compact={L:{},R:{}};
  keys(pose,['L','R'],label);
  for(const side of ['L','R']) {
    keys(pose[side],FINGERS,label+'.'+side);
    for(const finger of FINGERS) {
      const path=label+'.'+side+'.'+finger;
      const fields=finger==='thumb'?['curl','spread','opposition']:['curl','spread'];
      let v=pose[side][finger];
      if(encoding===JOINT_ENCODING) {
        if(!Array.isArray(v)||v.length!==3)fail(path+' expected three joint controls');
        for(let i=0;i<3;i++)keys(v[i],i===0?fields:['curl'],path+'['+i+']');
        v={...v[0],curl:v.map(c=>c.curl)};
      } else keys(v,fields,path);
      if(!Array.isArray(v.curl)||v.curl.length!==3)fail(path+' missing curl[3]');
      for(let i=0;i<3;i++)control(v.curl[i],path+'.curl['+i+']');
      if(!Number.isFinite(v.spread)||v.spread < -1||v.spread>1)fail(path+' spread must be in [-1,1]');
      if(finger==='thumb')control(v.opposition,path+'.opposition');
      compact[side][finger]=v;
    }
  }
  return compact;
}
// Each evaluation starts from the captured local rest quaternion. Controls are
// in rest frames; multiply opposition * spread * flex (flex acts first).
export function fingerDelta(spec,{curl=0,spread=0,opposition=0}={}) {
  control(curl,'curl');
  if(!Number.isFinite(spread)||spread < -1||spread>1)fail('spread');
  control(opposition,'opposition');
  const out=new T.Quaternion();
  const add=(key,radians)=>{if(radians)out.multiply(q.setFromAxisAngle(axis.fromArray(spec[key+'Axis']),radians));};
  if(spec.oppositionAxis)add('opposition',opposition*spec.oppositionRangeRad[1]);
  else if(opposition)fail('opposition owner');
  if(spec.spreadAxis)add('spread',spread*(spread<0?-spec.spreadRangeRad[0]:spec.spreadRangeRad[1]));
  else if(spread)fail('spread owner');
  add('flex',curl*spec.flexRangeRad[1]);
  return out;
}
export function evaluateHandPose(rig,pose) {
  // Raw authored poses are accepted only when their encoding was declared.
  pose=validateHandPose(pose,'hand pose',Array.isArray(pose?.L?.thumb)?rig.metadata.handPoseEncoding:undefined);
  const result=new Map();
  for(const side of ['L','R'])for(const finger of FINGERS) {
    const controls=pose[side][finger];
    rig.hands[side].fingers[finger].forEach((bone,i)=>{
      const name=rig.sourceName.get(bone),spec=rig.metadata.joints[name];
      result.set(bone,rig.rest.get(bone).rotation.clone().multiply(fingerDelta(spec,{curl:controls.curl[i],
        spread:i===0?controls.spread:0,opposition:i===0?(controls.opposition??0):0})));
    });
  }
  return result;
}
export function updateHandPose(rig,name,time,key,reduced,fromDisplayed) {
  if(!HAND_POSES.includes(name))fail('unknown hand pose '+name);
  const identity=name+'/'+key+'/'+reduced;
  const state=rig.handState;
  if(state.identity!==identity||time<state.time) {
    state.identity=identity;state.start=time;
    state.from=new Map(rig.fingerBones.map(b=>[b,(fromDisplayed?.get(b)??b.quaternion).clone()]));
  }
  state.time=time;
  const blend=T.MathUtils.smoothstep(time-state.start,0,.235);
  for(const [bone,target] of rig.poseTargets.get(name)) {
    // Only anatomical L holds a utensil. The resting hand keeps its own pose.
    const free = name==='spoon_grip' && rig.sourceName.get(bone).endsWith('.R');
    const goal = free ? rig.poseTargets.get('relaxed').get(bone) : target;
    bone.quaternion.copy(state.from.get(bone)).slerp(goal,blend);
  }
}
