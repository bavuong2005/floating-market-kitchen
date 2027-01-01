// Exercise the shipped GLBs through the game's own Three.js loader and pose code.
// Run with a current Node release. No browser, GPU, network or npm packages needed.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installNodeImageHeader } from '../tests/fixtures/character-rig/load-candidate.mjs';
import * as T from '../chonoi/web/vendor/three.module.min.js';
import { AssetRegistry } from '../chonoi/web/render3d/asset-registry.js';
import { poseAlbum, poseDining, poseDock, poseService, poseSwim } from '../chonoi/web/render3d/character-motion.js';
import { guestLooks } from '../chonoi/web/render3d/quan-scene.js';
import { CAST, POSES, albumLayout } from '../chonoi/web/cast.js';

const web = new URL('../chonoi/web/',import.meta.url);
const config = JSON.parse(await readFile(new URL('assets3d/manifest.json',web),'utf8'));
// Private test workspace only: exact candidate entries, no production manifest edit.
if (process.env.CHARACTER_OVERRIDE) Object.assign(config.models,JSON.parse(await readFile(process.env.CHARACTER_OVERRIDE,'utf8')));
const stage=process.env.CHARACTER_STAGE;
if(stage)for(const id of ['ut_vy_quan','ut_vy_river'])Object.assign(config.models[id],{
  file:'characters/ut_vy_hands_v2.glb',rig:{contract:'cho-noi-character-rig',schema:2,metadata:'characters/ut_vy_hands_v2.rig.json'},
});
installNodeImageHeader();
class LocalRegistry extends AssetRegistry {
  async _loadManifest() {
    this.manifest = config;
    this.options.readBytes = async path => Uint8Array.from(await readFile(stage ? join(stage,'candidate',path.split('/').at(-1)) : new URL(path,web))).buffer;
    const sources = new Map();
    for (const [id,spec] of Object.entries(config.models)) {
      if (!spec.file.startsWith('characters/')) continue;
      const path = 'assets3d/'+spec.file;
      if (!spec.rig && !sources.has(path)) {
        // Preserve the binary buffer, skipping only JPEG decoding in Node.
        const bytes = await readFile(new URL(path,web));
        const end = bytes.readUInt32LE(12)+20;
        const doc = JSON.parse(bytes.toString('utf8',20,end));
        delete doc.materials[0].pbrMetallicRoughness.baseColorTexture;
        delete doc.images;
        delete doc.textures;
        bytes.fill(32,20,end);
        bytes.write(JSON.stringify(doc),20,end-20);
        const gltf = await this.loader.parseAsync(Uint8Array.from(bytes).buffer,'');
        gltf.scene.getObjectByName('MarketCharacter').material.map = new T.Texture();
        sources.set(path,gltf);
      }
      await this._loadGlb(id,spec,sources);
    }
    assert.equal(sources.size,CAST.length);
  }
}
const registry = new LocalRegistry();
await registry.readyPromise;
const create = id => registry.create(id);
const vector = new T.Vector3();
const matrix = new T.Matrix4();
const world = obj => obj.getWorldPosition(new T.Vector3());
const angles = mesh => mesh.skeleton.bones.map(b=>b.quaternion.clone());
const maxChange = (mesh,prev) => Math.max(...mesh.skeleton.bones.map((b,i)=>b.quaternion.angleTo(prev[i])));

for (const [w,h] of [[320,568],[390,844],[568,320],[940,530],[1280,720],[1920,800]]) {
  const l = albumLayout(w,h);
  assert.ok(l.size>=36 && l.row<w && l.base+l.size<=h);
  assert.ok(l.cardX>=0 && l.cardY>0 && l.cardX+l.cardW<=w && l.cardY+l.cardH<l.base);
}
// Reserve the two named roles on the days on which they can place orders.
const live = JSON.parse(await readFile(new URL('../live-features.json', web), 'utf8'));
const orders = [1,2,3].map(i=>({ id:'C'+i, table_id:'T'+i }));
const first = guestLooks(orders, new Map(), {}, live.vision.guests, 3);
assert.deepEqual([...first.values()], ['guest_young_woman','guest_girl_mai','guest_elder']);
const seated = new Map(orders.map(order=>[order.table_id,{
  customerId: order.id, guestKind: first.get(order.table_id),
}]));
const busy = guestLooks([{ id:'C4', table_id:'T4', guest_sprite:'guest_man' },...orders.reverse()], seated, {}, live.vision.guests, 3);
for(const [table, id] of first) assert.equal(busy.get(table),id,'guest changed during a visit');
assert.equal(new Set(busy.values()).size,4);
assert.ok(![...busy.values()].includes('guest_woman'));
let minFloor = Infinity, maxFloor = -Infinity, maxRotation = 0, maxLipError = 0;
for (const [index,person] of CAST.entries()) {
  const actor = create(person.id), p = actor.userData.parts;
  const mesh = actor.getObjectByName('MarketCharacter');
  assert.ok(p.marketRig && mesh.isSkinnedMesh && p.lips && (p.rig ? p.rig.fingerBones.length===30 : p.fingersR && p.tipsL),person.id);
  const second = create(person.id), other = second.getObjectByName('MarketCharacter');
  assert.notEqual(other.skeleton,mesh.skeleton);
  assert.notEqual(other.material,mesh.material);
  assert.equal(other.geometry,mesh.geometry);
  assert.equal(other.material.map,mesh.material.map);
  const original = angles(other);
  const pos = mesh.geometry.attributes.position;
  const soles = [];
  for (let i=0;i<pos.count;i++) if (pos.getY(i)<.02) soles.push(i);
  assert.ok(soles.length>25);
  const check = () => {
    actor.updateMatrixWorld(true);
    mesh.skeleton.update();
    assert.ok(mesh.skeleton.boneMatrices.every(Number.isFinite));
    for (const bone of mesh.skeleton.bones) assert.ok(Math.abs(bone.quaternion.length()-1)<1e-5,bone.name);
    for(const channel of p.expression.toArray()) assert.ok(channel>=0 && channel<=1);
  };
  // Measure the actual skinned sandal vertices, not just an ankle joint.
  let previous;
  for (let frame=0;frame<=120;frame++) {
    p.motion={speed:2.35,carry:0,stride:frame*Math.PI/60};
    poseService(p,frame/60,0,2.35,false,null,false);
    check();
    let floor=Infinity;
    for(const i of soles) {
      vector.fromBufferAttribute(pos,i);
      mesh.applyBoneTransform(i,vector);
      floor=Math.min(floor,vector.y);
    }
    minFloor=Math.min(minFloor,floor); maxFloor=Math.max(maxFloor,floor);
    if (previous) maxRotation=Math.max(maxRotation,maxChange(mesh,previous));
    previous=angles(mesh);
  }
  let stepsInAir=0;
  for (let frame=0;frame<92;frame++) {
    p.motion={speed:4,carry:0,stride:frame*Math.PI/46};
    poseService(p,frame/60,0,4,false,null,false);
    check();
    let floor=Infinity;
    for(const i of soles) {
      mesh.applyBoneTransform(i,vector.fromBufferAttribute(pos,i));
      floor=Math.min(floor,vector.y);
    }
    assert.ok(floor>=-.009 && floor<.065,person.id+' jog floor '+floor);
    if(floor>.012) stepsInAir++;
  }
  assert.ok(stepsInAir>12 && stepsInAir<50,person.id+' jog support '+stepsInAir);
  // A transition starts exactly at the last rendered rotation, even on a
  // rapid second click. Changes must stop when motion is reduced.
  for (let pose=0;pose<POSES.length;pose++) {
    const album={index,pose,since:pose};
    poseAlbum(p,album,pose,1/60,false);check();
    if (pose>0) assert.ok(maxChange(mesh,previous)<1e-5,'gesture snapped');
    for(let k=1;k<=55;k++) { poseAlbum(p,album,pose+k/60,1/60,false);check(); }
    previous=angles(mesh);
    if (pose===1) {
      const again = {...album,since:pose+.93};
      poseAlbum(p,again,again.since,1/60,false);
      assert.ok(maxChange(mesh,previous)<1e-5,'restarting a wave snapped');
      if (person.id==='guest_girl_mai') assert.ok(p.leftArm.rotation.z<-.4,'Mai should wave both hands');
    }
  }
  poseDock(p,6,true,{greeting:true});
  assert.ok(maxChange(mesh,previous)<1e-5,'reduced toggle snapped');
  poseDock(p,7,true,{greeting:true}); previous=angles(mesh);
  poseDock(p,8,true,{greeting:true}); assert.ok(maxChange(mesh,previous)<1e-5);
  assert.ok(maxChange(other,original)<1e-5,'pose leaked to another actor');
  if (person.table || person.id==='guest_woman') {
    const diner=create(person.id), d=diner.userData.parts;
    const child=person.id==='guest_girl_mai';
    poseDining(d,0,0,child,false,false,false,0);
    for (let i=1;i<=210;i++) {
      const time = i/60;
      poseDining(d,time,1/60,child,true,false,false,0);
      diner.updateMatrixWorld(true);
      assert.ok(d.spoon.grip.matrixWorld.elements.every(Number.isFinite));
      if (i===Math.round(65/(child ? 1.11 : 1))) {
        const lip = d.head.localToWorld(d.lips.clone());
        maxLipError = Math.max(maxLipError,world(d.spoon.cup).distanceTo(lip)/config.models[person.id].targetHeight);
      }
    }
    for(let i=0;i<75;i++) poseDining(d,4+i/60,1/60,child,false,true,false,0);
    assert.ok(!d.spoon.grip.visible);
  }
}
console.log('Skinned floor range',minFloor,maxFloor,'maximum joint step',maxRotation,'spoon to lip',maxLipError);
assert.ok(minFloor>-.006 && maxFloor<.006,'foot missed the deck');
assert.ok(maxRotation<.14,'walk discontinuity');
assert.ok(maxLipError<.035,'spoon missed the mouth');

const host=create('ut_vy_quan'), swimmer=create('ut_vy_river');
const hp=host.userData.parts, sp=swimmer.userData.parts;
assert.equal(host.getObjectByName('MarketCharacter').geometry,swimmer.getObjectByName('MarketCharacter').geometry);
assert.ok(!hp.oxyTank && sp.oxyTank && hp.apronFront && hp.apronBack);
for (let k=0;k<180;k++) {
  poseService(hp,k/60,1/60,3.5,k>9,null,false);
  const dive=poseSwim(swimmer,{divePitch:.37,facingX:k<85?1:-1},k/60,1/60,4,k>20 && k<128,false);
  assert.ok(Number.isFinite(dive) && dive>=0 && dive<=1);
  host.updateMatrixWorld(true);
  if(k>30) {
    matrix.extractRotation(hp.handAnchor.matrixWorld);
    assert.ok(new T.Quaternion().setFromRotationMatrix(matrix).angleTo(new T.Quaternion())<1e-5,'dish tilts');
    assert.ok(hp.handAnchor.position.z>.19 && hp.handAnchor.visible);
  }
}
const underwaterMesh = swimmer.getObjectByName('MarketCharacter');
const pausedSwim=angles(underwaterMesh), facing=swimmer.quaternion.clone();
poseSwim(swimmer,{divePitch:.37,facingX:1},179/60,0,0,false,false);
assert.ok(maxChange(underwaterMesh,pausedSwim)<1e-5 && swimmer.quaternion.angleTo(facing)<1e-5,'dive advanced while paused');
assert.equal(hp.recovery.value,0);
sp.recovery.value=1;
assert.equal(hp.recovery.value,0,'damage leaked into a portrait');
const stopped=angles(host.getObjectByName('MarketCharacter'));
poseService(hp,179/60,0,0,true,null,false);
assert.ok(maxChange(host.getObjectByName('MarketCharacter'),stopped)<1e-5,'paused rig advanced');
console.log('Checked',CAST.length,'actors, independent skeletons, walk, gestures, meal, serving and swimming.');
