import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import * as T from '../chonoi/web/vendor/three.module.min.js';
import {RiverScene3D} from '../chonoi/web/render3d/river-scene.js';
import {poseDock,poseAlbum} from '../chonoi/web/render3d/character-motion.js';
import {legacyRegistry,assetHash} from './fixtures/character-rig/load-legacy.mjs';
import {candidateRegistry} from './fixtures/character-rig/load-candidate.mjs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const stage=process.env.CHARACTER_STAGE;
const legacy=process.env.CHARACTER_LEGACY==='1';
const registry=legacy?await legacyRegistry():await candidateRegistry(stage);
const file=legacy?'vy-legacy-palm.json':'vy-008-palm.json';
const calibration=JSON.parse(await readFile(new URL('./fixtures/character-rig/'+file,import.meta.url)));
const angles=mesh=>mesh.skeleton.bones.map(b=>b.quaternion.clone());
const change=(mesh,prev)=>Math.max(...mesh.skeleton.bones.map((b,i)=>b.quaternion.angleTo(prev[i])));
function showcase(width,height) {
  const s=Object.create(RiverScene3D.prototype);
  for(const k of ['storyGroup','playerMesh','interactRing','tideBand','tideGateGroup','swimRipple','dialogueBaTu','albumShadow','feet'])s[k]=new T.Group();
  s.registry=registry;s.time=0;s.albumActors=new Map();s.fx={update(){}};
  s._updateShadersAndClouds=()=>{};
  s.dialogueVy=registry.create('ut_vy_quan');s.dialogueVy.position.set(2.68,.49,-1.95);s.dialogueVy.rotation.y=-.29;
  s.camera=new T.PerspectiveCamera(43,width/height,.2,320);
  return s;
}
function palmSample(actor,camera) {
  actor.updateMatrixWorld(true);
  const mesh=actor.getObjectByName('MarketCharacter'),normal=new T.Vector3(),center=new T.Vector3();
  const patches=calibration.triangles.map(patch=>{
    const v=patch.vertices.map(i=>mesh.applyBoneTransform(i,new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i)).applyMatrix4(mesh.matrixWorld));
    const n=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
    const c=v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
    normal.add(n);center.add(c);
    return n.dot(camera.position.clone().sub(c).normalize());
  });
  center.divideScalar(patches.length);normal.normalize();
  return {dot:normal.dot(camera.position.clone().sub(center).normalize()),patches};
}
test('W01/W02 real title/album camera methods, two full 60Hz cycles',async()=>{
  const actual=legacy?await assetHash():createHash('sha256').update(await readFile(stage?join(stage,calibration.asset):new URL('../chonoi/web/assets3d/characters/ut_vy_hands_v2.glb',import.meta.url))).digest('hex');
  assert.equal(actual,calibration.sha256);
  const g=registry.create('ut_vy_quan').getObjectByName('MarketCharacter').geometry;
  for(const mark of calibration.triangles) {
    assert.deepEqual(Array.from(g.index.array.slice(3*mark.triangle,3*mark.triangle+3)),mark.vertices);
    mark.vertices.forEach((v,k)=>assert.deepEqual(new T.Vector3().fromBufferAttribute(g.attributes.position,v).toArray(),mark.positions[k]));
  }
  const samples=[];
  for(const [width,height]of [[1024,576],[1280,720]]) for(const mode of ['menu','album']) {
    const s=showcase(width,height);const album={index:0,pose:1,since:0,yaw:0};
    for(let frame=0;frame<1080;frame++) {
      const time=frame/60;s.time=time-1/60;
      s.updateShowcase(1/60,mode,false,{time,album},width,height);
      const actor=mode==='menu'?s.dialogueVy:s.albumActors.get('ut_vy_quan');
      const cycle=(time+1.15)%5.93;
      const lift=T.MathUtils.smoothstep(cycle,.32,.91)*(1-T.MathUtils.smoothstep(cycle,2.83,3.54));
      const value=palmSample(actor,s.camera);
      const swing=Math.sin(7.91*time);
      samples.push({mode,width,height,time,lift,swing,...value});
      if(time>=6 && lift>=.9 && Math.abs(swing)>.99)assert.ok(value.dot>=.50);
      if(time>=6 && lift>=.9)assert.ok(value.dot>=.7,JSON.stringify(samples.at(-1)));
    }
  }
  if(process.env.WAVE_EVIDENCE)await writeFile(process.env.WAVE_EVIDENCE,JSON.stringify({revision:'007-r2',asset:calibration.sha256,samples},null,2)+'\n');
});
test('W04/W05 transitions, replay, reduced toggles and pause retain displayed rotation',()=>{
  const actor=registry.create('ut_vy_quan'),p=actor.userData.parts,m=actor.getObjectByName('MarketCharacter');
  let time=0;
  for(const pose of [0,1,1,0,2,3,1]) {
    const album={index:0,pose,since:time};const before=angles(m);
    if(time) {poseAlbum(p,album,time,1/60,false);assert.ok(change(m,before)<1e-5);}
    for(let k=0;k<80;k++)poseAlbum(p,album,time+k/60,1/60,false);
    time+=80/60;
  }
  for(const phase of [0,.5,1.3,2.1,5.1]) {
    const a=registry.create('ut_vy_quan'),parts=a.userData.parts,mesh=a.getObjectByName('MarketCharacter');
    poseDock(parts,phase,false,{greeting:true});
    let before=angles(mesh);poseDock(parts,phase,true,{greeting:true});assert.ok(change(mesh,before)<1e-5);
    for(let k=1;k<=25;k++)poseDock(parts,phase+k/60,true,{greeting:true});
    before=angles(mesh);poseDock(parts,phase+2,true,{greeting:true});assert.ok(change(mesh,before)<1e-5);
    poseDock(parts,phase+2,false,{greeting:true});assert.ok(change(mesh,before)<1e-5);
    for(let k=0;k<10;k++){poseDock(parts,phase+2,false,{greeting:true});assert.ok(change(mesh,before)<1e-5);}
    assert.ok(mesh.skeleton.bones.every(b=>b.quaternion.toArray().every(Number.isFinite)));
  }
});
test('W03 album yaw is actor-owned; palm does not chase the camera',()=>{
  const rows=[];
  for(const yaw of [0,Math.PI/4,-Math.PI/4,Math.PI/2,Math.PI]) {
    const s=showcase(1280,720),album={index:0,pose:1,since:0,yaw};
    for(let f=0;f<=120;f++)s.updateShowcase(1/60,'album',false,{time:f/60,album},1280,720);
    rows.push(angles(s.albumActors.get('ut_vy_quan').getObjectByName('MarketCharacter')));
  }
  for(const row of rows)row.forEach((q,i)=>assert.ok(q.angleTo(rows[0][i])<1e-5));
});
