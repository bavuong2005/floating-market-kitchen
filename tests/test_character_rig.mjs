import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../chonoi/web/vendor/three.module.min.js';
import {GLTFLoader} from '../chonoi/web/vendor/GLTFLoader.js';
import {AssetRegistry,cloneWithSkeleton} from '../chonoi/web/render3d/asset-registry.js';
import {captureSourceNodes,sourceResolver,buildRig,validateRigHeader,actorHeight} from '../chonoi/web/render3d/character-rig.js';
import {evaluateHandPose,fingerDelta,FINGERS} from '../chonoi/web/render3d/character-hand-poses.js';
import {poseAlbum,poseDock,poseService,poseDining,poseSwim} from '../chonoi/web/render3d/character-motion.js';
import {seatGuest} from '../chonoi/web/render3d/quan-scene.js';
import {rigFixture} from './fixtures/character-rig/schema2-fixture.mjs';
test('F01/R09 vendored parser preserves dot names, sanitize collision and clone identities',async()=>{
  const {gltf,metadata}=await rigFixture(),source=captureSourceNodes(gltf),r=sourceResolver(gltf.scene,source);
  const dotted=r.resolve('thumb_01.L'),collision=r.resolve('thumb_01L');
  assert.notEqual(dotted,collision);assert.notEqual(dotted.name,'thumb_01.L');
  assert.equal(dotted.parent,r.resolve('HandR'));
  assert.equal(r.resolve('palm.L').parent,r.resolve('HandR'));
  assert.throws(()=>r.resolve('not-in-source'),/missing source name/);
  assert.throws(()=>r.resolve(''),/empty source name/);
  const duplicate=structuredClone(source);duplicate.push({name:'thumb_01.L',children:[]});
  assert.throws(()=>sourceResolver(gltf.scene,duplicate).resolve('thumb_01.L'),/duplicate source name/);
  const clones=[cloneWithSkeleton(gltf.scene),cloneWithSkeleton(gltf.scene)];
  const parent=new T.Group();parent.position.set(3,2,-1);parent.rotation.set(.2,-.3,.4);parent.scale.setScalar(1.7);parent.add(clones[0]);
  const rigs=clones.map(c=>buildRig(c,metadata,source));
  assert.notEqual(rigs[0].hands.L.wrist,rigs[1].hands.L.wrist);
  assert.notEqual(rigs[0].hands.L.wrist,r.resolve('HandR'));
  assert.equal(rigs[0].sockets['palm.L'].parent,rigs[0].hands.L.wrist);
  rigs[0].hands.L.fingers.thumb[0].rotation.x+=.4;
  assert.ok(rigs[1].hands.L.fingers.thumb[0].quaternion.angleTo(dotted.quaternion)<1e-5);
});
test('R01/R02 header, ownership, parent, rest, axes, socket and mask fail closed',async()=>{
  const {gltf,metadata}=await rigFixture(),source=captureSourceNodes(gltf);
  const check=meta=>buildRig(gltf.scene,meta,source);
  validateRigHeader(metadata,metadata.asset.sha256,metadata.asset.file);check(metadata);
  assert.throws(()=>validateRigHeader({...metadata,schema:1},metadata.asset.sha256,metadata.asset.file),/schema/);
  assert.throws(()=>validateRigHeader(metadata,'0'.repeat(64),metadata.asset.file),/SHA-256/);
  assert.throws(()=>validateRigHeader(metadata,metadata.asset.sha256,metadata.asset.file,[new T.AnimationClip('idle',1,[])]),/ownership/);
  for(const mutate of [m=>m.joints['thumb_01.L'].parent='HandL',m=>m.joints.HandR.rest.translation[0]+=.01,
    m=>m.hands.L.wrist='HandL',m=>m.sockets['palm.L'].parent='HandL',m=>m.joints['thumb_02.L'].spreadAxis=[1,0,0],
    m=>m.joints['thumb_01.L'].oppositionAxis=[1,0,0],m=>delete m.handPoses.open_wave.L.thumb,m=>delete m.face.features]) {
    const m=structuredClone(metadata);mutate(m);assert.throws(()=>check(m),/Character rig/);
  }
  const mesh=gltf.scene.getObjectByName('MarketCharacter');mesh.geometry.deleteAttribute('_chonoi_skin');
  assert.throws(()=>check(metadata),/mask attribute/);
});
test('R02 all ten fingers: nonidentity rest, explicit quaternion order, isolation and no drift',async()=>{
  const {gltf,metadata}=await rigFixture();const rig=buildRig(gltf.scene,metadata,captureSourceNodes(gltf));
  const pose=structuredClone(metadata.handPoses.open_wave);
  for(const side of ['L','R'])for(const finger of FINGERS) {
    const controls=structuredClone(pose);controls[side][finger].curl=[.2,.4,.8];
    const before=new Map(rig.fingerBones.map(b=>[b,b.quaternion.clone()]));
    const target=evaluateHandPose(rig,controls);
    for(const [bone,quat]of target) {
      const selected=rig.hands[side].fingers[finger].includes(bone);
      assert.equal(quat.angleTo(before.get(bone))>1e-5,selected);
    }
  }
  const spec=metadata.joints['thumb_01.L'],delta=fingerDelta(spec,{curl:.7,spread:-.5,opposition:.6});
  const expected=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),.48)
    .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-.1))
    .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.84));
  assert.ok(delta.angleTo(expected)<1e-5);
  const a=evaluateHandPose(rig,pose);
  for(let i=0;i<100;i++)for(const [b,q]of evaluateHandPose(rig,pose))assert.ok(q.angleTo(a.get(b))<1e-5);
});
class FixtureRegistry extends AssetRegistry {async _loadManifest(){}}
async function registryFixture() {
  const f=await rigFixture();
  const registry=new FixtureRegistry(null,{readBytes:async path=>path.endsWith('.json')?new TextEncoder().encode(JSON.stringify(f.metadata)).buffer:f.bytes});
  const spec={file:'ut_vy_hands_v2.glb',preservePivot:true,targetHeight:1.5,external:true,rig:{contract:'cho-noi-character-rig',schema:2,metadata:'ut_vy_hands_v2.rig.json'}};
  registry.manifest={models:{ut_vy_quan:spec}};
  await registry._loadGlb('ut_vy_quan',spec,new Map([['assets3d/'+spec.file,f.gltf]]));
  return registry;
}
test('R03/R05 consumer override: independent clones, rest capture, pose ownership and height',async()=>{
  const registry=await registryFixture(),a=registry.create('ut_vy_quan'),b=registry.create('ut_vy_quan');
  const p=a.userData.parts,other=b.userData.parts;
  assert.equal(a.userData.anim,null);assert.equal(p.blendBones.length,47);
  assert.equal(p.rig.rest.get(p.rightArm).rotation.angleTo(new T.Quaternion()),0);
  assert.notEqual(p.rightArm.rotation.z,0,'initial bind mutation follows rest capture');
  assert.equal(p.rig.mesh.geometry,other.rig.mesh.geometry);
  assert.notEqual(p.rig.mesh.material,other.rig.mesh.material);
  assert.notEqual(p.rig.handState,other.rig.handState);assert.notEqual(p.rig.sockets.lips,other.rig.sockets.lips);
  const parent=new T.Group();parent.position.set(2,4,-3);parent.rotation.set(.1,.4,-.2);parent.scale.setScalar(2);parent.add(a);
  assert.ok(Math.abs(actorHeight(a)-3)<1e-5);
  for(let i=0;i<60;i++)poseDock(p,i/60,false,{greeting:true});
  const before=p.rig.fingerBones.map(b=>b.quaternion.clone());
  for(let i=0;i<10;i++)poseDock(p,59/60,false,{greeting:true});
  p.rig.fingerBones.forEach((b,i)=>assert.ok(b.quaternion.angleTo(before[i])<1e-5));
  for(const pose of [0,1,1,2,3]) {
    const old=p.blendBones.map(b=>b.quaternion.clone());
    poseAlbum(p,{index:0,pose,since:2+pose/10},2+pose/10,0,false);
    p.blendBones.forEach((b,i)=>assert.ok(b.quaternion.angleTo(old[i])<1e-5,'replay continuity'));
  }
  poseService(p,4,.016,1,true,null,false);
  seatGuest(a,false,false);poseDining(p,5,.016,false,true,false,false,0);
  poseSwim(a,{facingX:1,vx:0,vy:0,divePitch:0},6,.016,1,true,false);
  assert.ok(p.blendBones.every(b=>b.quaternion.toArray().every(Number.isFinite)));
  const target=other.rig.rest.get(other.rig.hands.L.fingers.thumb[0]).rotation;
  assert.ok(other.rig.hands.L.fingers.thumb[0].quaternion.angleTo(target)<1e-5);
});
test('R03 registry refuses a clip candidate before publishing any template',async()=>{
  const fixture=await rigFixture();fixture.gltf.animations.push(new T.AnimationClip('idle',1,[]));
  const registry=new FixtureRegistry(null,{readBytes:async path=>path.endsWith('.json')?new TextEncoder().encode(JSON.stringify(fixture.metadata)).buffer:fixture.bytes});
  const spec={file:'ut_vy_hands_v2.glb',targetHeight:1.5,preservePivot:true,rig:{contract:'cho-noi-character-rig',schema:2,metadata:'fixture.json'}};
  await assert.rejects(()=>registry._loadGlb('ut_vy_quan',spec,new Map([['assets3d/'+spec.file,fixture.gltf]])),/ownership/);
  assert.equal(registry.hasGlb('ut_vy_quan'),false);
});
test('R09 missing/duplicate source identifiers are rejected after real loader sanitization',async()=>{
  for(const nodes of [[{name:'same'},{name:'same'}],[{}]]) {
    const gltf=await new GLTFLoader().parseAsync(JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes}),'');
    const resolver=sourceResolver(gltf.scene,captureSourceNodes(gltf));
    assert.throws(()=>resolver.resolve(nodes.length===2?'same':'missing'),nodes.length===2?/duplicate source name/:/missing source name/);
  }
});
test('R04 explicit skin shader and uniforms are distinct from legacy',async()=>{
  const registry=await registryFixture(),a=registry.create('ut_vy_quan'),b=registry.create('ut_vy_quan');
  const p=a.userData.parts,q=b.userData.parts;assert.notEqual(p.expression,q.expression);
  const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>\n#include <opaque_fragment>'};
  p.rig.mesh.material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('attribute float _chonoi_skin'));
  assert.ok(shader.fragmentShader.includes('float hands = clamp(vHandSkin'));
  assert.ok(p.rig.mesh.material.customProgramCacheKey().includes('explicit-mask'));
  p.expression.set(1,1,1,1);assert.notEqual(q.expression.x,1);
});
