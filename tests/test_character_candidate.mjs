import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import * as T from '../chonoi/web/vendor/three.module.min.js';
import {GLTFLoader} from '../chonoi/web/vendor/GLTFLoader.js';
import {actorHeight,buildRig,captureSourceNodes,sourceResolver} from '../chonoi/web/render3d/character-rig.js';
import {FINGERS,HAND_POSES,evaluateHandPose,validateHandPose} from '../chonoi/web/render3d/character-hand-poses.js';
import {poseDock,poseAlbum,poseDining,poseService,poseSwim} from '../chonoi/web/render3d/character-motion.js';
import {seatGuest} from '../chonoi/web/render3d/quan-scene.js';
import {candidateRegistry,roles} from './fixtures/character-rig/load-candidate.mjs';

const folder=process.env.CHARACTER_STAGE;
const registry=await candidateRegistry(folder);
const metadata=registry.glbRigs.get(roles[0]).metadata;
const make=(role=roles[0])=>registry.create(role);
const chains=['L','R'].flatMap(side=>FINGERS.map(finger=>[side,finger]));
const angle=(q,r)=>q.clone().normalize().angleTo(r.clone().normalize());
const sync=a=>{a.updateMatrixWorld(true);a.userData.parts.rig.mesh.skeleton.update();};
function pad(rig,side,finger) {
  const {mesh}=rig,{geometry:g}=mesh;
  const {triangle,barycentric}=rig.metadata.deformationLandmarks[side][finger];
  const point=new T.Vector3();
  barycentric.forEach((weight,k)=>{
    const i=g.index.getX(3*triangle+k);
    const v=mesh.applyBoneTransform(i,new T.Vector3().fromBufferAttribute(g.attributes.position,i));
    point.addScaledVector(v,weight);
  });
  return point;
}
test('R01 reject ambiguous metadata, bad ranges, incomplete poses, wrong SOF and body profile',async()=>{
  const negative=[
    [m=>m.asset.sha256='0'.repeat(64),/SHA-256/],
    [m=>m.handPoseEncoding='guess',/handPoseEncoding/],
    [m=>delete m.handPoseEncoding,/controls/],
    [m=>m.handPoses.fist.L.thumb.pop(),/three joint/],
    [m=>m.handPoses.fist.L.index[0].opposition=0,/controls/],
    [m=>m.handPoses.pinch.R.thumb[1].spread=0,/controls/],
    [m=>delete m.handPoses.relaxed.L.index[1].curl,/controls/],
    [m=>m.handPoses.relaxed.R.little[0].spread=-1.1,/spread/],
    [m=>m.handPoses.swim_open.R.thumb[0].opposition=1.1,/opposition/],
    [m=>m.handPoses.tray_support.R.index[2].curl=null,/curl/],
    [m=>m.budgets.tris=m.budgets.triangles+1,/conflicting/],
    [m=>m.budgets.influences=2,/conflicting/],
    [m=>m.budgets.maxInfluences=5,/maximum influences/],
    [m=>m.budgets.atlasWidth--,/atlasWidth/],
    [m=>m.budgets.bytes++,/byte count/],
    [m=>m.face.eyelidTone++,/face calibration/],
    [m=>m.face.lips[2]+=.001,/lips/],
    [m=>m.face.features=[.072,.697,.058,.042,.614,.028,0xedba9d,.138],/conflicting face/],
    [m=>delete m.face.lipDepth,/face features/],
    [m=>m.dimensions.measuredRestHeight=1,/rest bounds/],
    [m=>m.dimensions.bounds.max[2]+=.001,/measured rest bounds/],
    [m=>m.dimensions.soleReference.R[1]=0,/sole/],
    [m=>m.joints['ring_01.R'].sourceNodeIndex++,/source index/],
    [m=>m.sockets['palm.R'].node='palm.L',/socket/],
    [m=>m.joints['ring_01.R'].rest.rotation[0]*=1.001,/quaternion/],
    [m=>m.joints['ring_01.R'].rest.rotation=new T.Quaternion().fromArray(m.joints['ring_01.R'].rest.rotation).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.00002)).toArray(),/rotation mismatch/],
  ];
  for(const [mutate,reason]of negative)await assert.rejects(candidateRegistry(folder,mutate,[roles[0]]),reason,String(mutate));
});
test('R01/R09 check parsed quaternions before normalization, validate dot-name associations for each clone',async()=>{
  const bytes=await readFile(folder ? join(folder,'candidate/ut_vy_hands_v2.glb') : new URL('../chonoi/web/assets3d/characters/ut_vy_hands_v2.glb',import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const source=captureSourceNodes(gltf),{resolve}=sourceResolver(gltf.scene,source);
  const q=resolve('ring_01.R').quaternion,save=q.clone();
  for (const value of [NaN,Infinity,2]){
    q.x=value;assert.throws(()=>buildRig(gltf.scene,metadata,source),/exported quaternion/);q.copy(save);
  }
  q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),2e-5));
  assert.throws(()=>buildRig(gltf.scene,metadata,source),/rotation mismatch/);
  q.copy(save);buildRig(gltf.scene,metadata,source);assert.deepEqual(q.toArray(),save.toArray());
});
test('R02 actual surface pads and nonidentity rest, 10 isolated fingers and all poses',()=>{
  const a=make(),p=a.userData.parts,r=p.rig;
  const parent=new T.Group();parent.rotation.set(.12,-.48,.01);parent.scale.setScalar(1.37);parent.position.set(3,2,-1);parent.add(a);parent.updateMatrixWorld(true);
  assert.ok(Math.abs(actorHeight(a)-1.5*1.37)<1e-5);
  const rest=validateHandPose(metadata.handPoses.open_wave,'open_wave',metadata.handPoseEncoding);
  const set=book=>{for(const [b,q]of evaluateHandPose(r,book))b.quaternion.copy(q);sync(a);};
  set(rest);const points=chains.map(c=>pad(r,...c));
  for(const [n,[side,f]]of chains.entries()){
    const other=structuredClone(rest);other[side][f].curl=[.8,.8,.8];
    if(f==='thumb')other[side][f].opposition=.65;
    set(other);const delta=chains.map((c,i)=>pad(r,...c).distanceTo(points[i]));
    assert.ok(delta[n]>.003);assert.ok(delta.every((v,i)=>i===n||v<=.001));
    console.log(side,f,delta[n],Math.max(...delta.filter((v,i)=>i!==n)));
    const targets=evaluateHandPose(r,rest);
    for(const [b,q]of targets)if(!r.hands[side].fingers[f].includes(b))assert.ok(angle(b.quaternion,q)<1e-5);
  }
  for(const name of HAND_POSES){set(metadata.handPoses[name]);assert.ok(r.mesh.skeleton.boneMatrices.every(Number.isFinite));}
});
test('R03/R04/R05 both roles, clones, shader isolation, shared resources, R06 fixture and pause',()=>{
  const a=make(),b=make(),c=make(roles[1]);const [p,q,s]=[a,b,c].map(a=>a.userData.parts);
  assert.ok(!p.oxyTank&&s.oxyTank);assert.equal(c.children[0].position.y,-.78);
  for(const other of [q,s]){
    for(const key of [...Object.keys(metadata.joints),...Object.keys(metadata.sockets)]) {
      assert.notEqual(p.rig.resolve(key),other.rig.resolve(key));
      assert.notEqual(p.rig.resolve(key),registry.glbTemplates.get(roles[0]).getObjectByName(p.rig.resolve(key).name));
    }
    assert.equal(p.rig.mesh.geometry,other.rig.mesh.geometry);
    assert.equal(p.rig.mesh.material.map,other.rig.mesh.material.map);
    assert.notEqual(p.rig.mesh.material,other.rig.mesh.material);assert.notEqual(p.expression,other.expression);
    assert.notEqual(p.rig.handState,other.rig.handState);assert.notEqual(p.recovery,other.recovery);
  }
  assert.equal(a.userData.anim,null);assert.equal(p.rig.mesh.frustumCulled,false);
  assert.equal(p.blendBones.length,47);assert.equal(p.rig.hands.L.wrist,p.handR);
  assert.equal(Object.keys(p.rig.sockets).length,22);
  const mask=p.rig.mesh.geometry.getAttribute('_chonoi_skin');assert.ok(mask.array.includes(0)&&mask.array.includes(1));
  const prev=q.blendBones.map(b=>b.quaternion.clone());
  for(let k=0;k<240;k++){
    poseAlbum(p,{pose:1,since:0,index:0},k/60,1/60,false);
    poseSwim(c,{facingX:.6,divePitch:.2},k/60,1/60,3,k>60,false);
  }
  assert.ok(q.blendBones.every((bone,i)=>angle(bone.quaternion,prev[i])<1e-5));
  seatGuest(b,false,false);poseDining(q,0,0,false,false,false,false,0);
  for(let k=1;k<200;k++)poseDining(q,k/60,1/60,false,true,false,false,0);
  assert.ok(q.spoon.grip.visible);assert.ok(Math.abs(q.seatedHeight-actorHeight(b))<1e-5);
  for(let k=0;k<120;k++)poseService(p,4+k/60,1/60,3,true,null,false);
  const frozen=p.blendBones.map(b=>b.quaternion.clone());
  for(let k=0;k<10;k++)poseService(p,4+119/60,0,0,true,null,false);
  assert.ok(p.blendBones.every((bone,i)=>angle(bone.quaternion,frozen[i])<1e-5));
});
