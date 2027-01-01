import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as T from '../chonoi/web/vendor/three.module.min.js';
import {GLTFLoader} from '../chonoi/web/vendor/GLTFLoader.js';
import {cloneWithSkeleton} from '../chonoi/web/render3d/asset-registry.js';
import {bindPupil} from '../chonoi/web/render3d/pupil-rig-adapter.js';
import {installNodeImageHeader} from './fixtures/character-rig/pupil-image-header.mjs';
import {pupilKinds,pupilState,pupilFrames} from './fixtures/character-rig/pupil-sequence.mjs';

const folder=process.env.PUPIL_STAGE||fileURLToPath(new URL('../chonoi/web/assets3d/students/',import.meta.url));
const same=(a,b)=>a.every((v,i)=>v===b[i]);
const snapshot=mesh=>mesh.skeleton.bones.flatMap(b=>[...b.position,...b.quaternion]);
installNodeImageHeader();
for(const [sex,kind] of pupilKinds.entries()) test(kind+' actors-v1 • forked skeleton, rest, motion, pause, materials', {skip:!folder}, async()=>{
  const bytes=await readFile(join(folder,kind+'.glb'));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  assert.equal(gltf.animations.length,0);
  const template=gltf.scene,root=cloneWithSkeleton(template),other=cloneWithSkeleton(template);
  const first=root.getObjectByName(kind),second=other.getObjectByName(kind),src=template.getObjectByName(kind);
  assert.equal(first.skeleton.bones.length,sex?25:20);
  assert.ok(first.skeleton.bones.every(b=>!/(finger|thumb|toe|tip)/i.test(b.name)));
  const bind=snapshot(src),shared=src.material;
  assert.throws(()=>bindPupil(root,pupilKinds[1-sex]));
  assert.throws(()=>bindPupil(template.clone(true),kind));
  const ctrl=bindPupil(root,kind),ctrl2=bindPupil(other,kind);
  assert.throws(()=>bindPupil(root,kind));
  assert.notEqual(first.skeleton,second.skeleton);assert.notEqual(first.material,second.material);
  assert.equal(first.geometry,src.geometry);assert.equal(first.material.map,src.material.map);
  assert.equal(first.frustumCulled,false);assert.equal(first.material.map.image.width,1536);
  function shader(m){const s={fragmentShader:'#include <common>\n#include <map_fragment>',vertexShader:'#include <common>\n#include <begin_vertex>',uniforms:{}};m.onBeforeCompile(s);return s.uniforms.pupilBlink;}
  const eye=shader(first.material),eye2=shader(second.material); assert.notEqual(eye,eye2);
  const attrs=first.geometry.attributes;const seam=new Map(),p=new T.Vector3(),v=new T.Vector3();let restError=0;
  root.updateMatrixWorld(true);first.skeleton.update();
  for(let i=0;i<attrs.position.count;i++){
    p.fromBufferAttribute(attrs.position,i);const key=p.toArray().join('/');
    const values=[...new T.Vector4().fromBufferAttribute(attrs.skinIndex,i),...new T.Vector4().fromBufferAttribute(attrs.skinWeight,i)];
    assert.ok(Math.abs(values.slice(4).reduce((a,b)=>a+b)-1)<1e-6);
    if(seam.has(key))assert.deepEqual(values,seam.get(key));else seam.set(key,values);
    restError=Math.max(restError,first.getVertexPosition(i,v).distanceTo(p));
  }
  assert.ok(restError<1e-6);
  other.rotation.y=.42; other.position.set(1,2,3);other.scale.setScalar(.72);
  const frameSize=first.skeleton.bones.length*16, all=new Float32Array(pupilFrames*frameSize), alternate=new Float32Array(all.length);
  let worst,prev=snapshot(first),oldBlink=0,maxStep=0,different=0,asyncEyes=0;
  for(let f=0;f<pupilFrames;f++) {
    const state=pupilState(f,0,sex),before=snapshot(second);
    ctrl.update(state);root.updateMatrixWorld(true);first.skeleton.update();
    assert.deepEqual(before,snapshot(second));assert.deepEqual(bind,snapshot(src));
    all.set(first.skeleton.boneMatrices,frameSize*f);
    const now=snapshot(first);assert.ok(now.every(Number.isFinite));
    if(state.paused){assert.deepEqual(now,prev);assert.equal(eye.value,oldBlink);}
    else assert.equal(eye.value,state.reducedMotion?0:state.blink);
    if(f && f!==320)for(let i=0;i<now.length;i+=7){
      const a=new T.Quaternion().fromArray(now,i+3),b=new T.Quaternion().fromArray(prev,i+3);
      if(a.angleTo(b)>maxStep){maxStep=a.angleTo(b);worst=[f,first.skeleton.bones[i/7].name];}
    }
    ctrl.update({...state,dt:0,time:9000,blink:1});assert.deepEqual(snapshot(first),now);
    ctrl2.update(pupilState(f,1,sex));other.updateMatrixWorld(true);second.skeleton.update();
    assert.deepEqual(other.position.toArray(),[1,2,3]);assert.equal(other.rotation.y,.42);assert.equal(other.scale.x,.72);
    // Remove the test parent before measuring intrinsic deformation in pass 2.
    const worldInverse=other.matrixWorld.clone().invert();
    second.skeleton.bones.forEach((bone,i)=>{
      const m=worldInverse.clone().multiply(bone.matrixWorld).multiply(second.skeleton.boneInverses[i]);
      m.toArray(alternate,f*frameSize+i*16);
    });
    if(!same(now,snapshot(second)))different++; if(eye.value!==eye2.value)asyncEyes++;
    prev=now;oldBlink=eye.value;
  }
  if(process.env.PUPIL_CAPTURE) await writeFile(join(process.env.PUPIL_CAPTURE,kind+'.f32'),new Uint8Array(all.buffer));
  if(process.env.PUPIL_CAPTURE) await writeFile(join(process.env.PUPIL_CAPTURE,kind+'-alt.f32'),new Uint8Array(alternate.buffer));
  console.log({kind,sha256:createHash('sha256').update(bytes).digest('hex'),restError,different,asyncEyes,maxStep,worst});
  assert.ok(different>250&&asyncEyes>30);assert.ok(maxStep<.38);
  ctrl.reset();assert.deepEqual(snapshot(first),bind);assert.equal(eye.value,0);
  let freed=0,leaked=0;
  first.material.addEventListener('dispose',()=>freed++);
  for(const item of [src.geometry,src.material,src.material.map,second.material])item.addEventListener('dispose',()=>leaked++);
  ctrl.dispose();ctrl.dispose();ctrl.update({time:3,dt:1});assert.equal(freed,1);assert.equal(leaked,0);
  assert.equal(first.material,shared);assert.equal(second.material.map,shared.map);ctrl2.dispose();
});
