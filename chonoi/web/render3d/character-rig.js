import * as T from '../vendor/three.module.min.js';
import {FINGERS,HAND_POSES,validateHandPose,evaluateHandPose,updateHandPose} from './character-hand-poses.js';
export const RIG_CONTRACT='cho-noi-character-rig';
export const RIG_REVISION='007-r2';
const SOURCE_INDEX='__chonoiRigSourceIndex';
const CAPABILITIES=['anatomical_hands','per_finger_3j','thumb_opposition','rest_delta','explicit_skin_mask','contact_sockets','procedural_body'];
const fail=message=>{throw new Error('Character rig: '+message);};
const requireRig=(ok,message)=>{if(!ok)fail(message);};
const vector=(v,n,label)=>requireRig(Array.isArray(v)&&v.length===n&&v.every(Number.isFinite),label);
const close=(a,b,epsilon)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=epsilon);
function trs(spec,label) {
  vector(spec?.translation,3,label+' translation');vector(spec.rotation,4,label+' rotation');vector(spec.scale,3,label+' scale');
  requireRig(Math.abs(new T.Quaternion().fromArray(spec.rotation).length()-1)<1e-6,label+' quaternion normalization');
  requireRig(close(spec.scale,[1,1,1],1e-6),label+' scale');
}
function checkRest(node,spec,label) {
  trs(spec,label);
  requireRig(close(node.position.toArray(),spec.translation,1e-5),label+' translation mismatch');
  // angleTo assumes two unit quaternions. Check export error first, then
  // normalize copies only. Float32 rounding is not a rotation of the joint.
  const actual=node.quaternion.clone();
  requireRig(actual.toArray().every(Number.isFinite)&&Math.abs(actual.length()-1)<1e-6,label+' exported quaternion normalization');
  requireRig(actual.normalize().angleTo(new T.Quaternion().fromArray(spec.rotation).normalize())<=1e-5,label+' rotation mismatch');
  requireRig(close(node.scale.toArray(),spec.scale,1e-6),label+' scale mismatch');
}
// Source identity is captured from parser associations, never from sanitized
// Object3D.name or untrusted extras/userData.name. JSON-safe tags survive clone.
export function captureSourceNodes(gltf) {
  const nodes=gltf.parser?.json?.nodes;
  requireRig(Array.isArray(nodes)&&gltf.parser.associations instanceof Map,'parser source associations required');
  const source=nodes.map(n=>({name:n.name,children:[...(n.children??[])]}));
  gltf.scene.traverse(object=>{
    delete object.userData[SOURCE_INDEX];
    const index=gltf.parser.associations.get(object)?.nodes;
    if(index!==undefined){requireRig(Number.isInteger(index)&&nodes[index],'invalid source index');object.userData[SOURCE_INDEX]=index;}
  });
  return source;
}
export function sourceResolver(root,source) {
  const byIndex=new Map(),indicesByName=new Map(),sourceName=new Map();
  source.forEach((node,i)=>{if(typeof node.name==='string'&&node.name.trim()){
    const list=indicesByName.get(node.name)??[];list.push(i);indicesByName.set(node.name,list);
  }});
  root.traverse(object=>{const i=object.userData[SOURCE_INDEX];if(i===undefined)return;
    requireRig(Number.isInteger(i)&&source[i],'unrecognized source index');
    requireRig(!byIndex.has(i),'duplicate parsed source index '+i);byIndex.set(i,object);sourceName.set(object,source[i].name);
  });
  const resolve=name=>{
    requireRig(typeof name==='string'&&name.trim(),'empty source name');
    const indices=indicesByName.get(name);
    requireRig(indices?.length===1,indices?'duplicate source name '+name:'missing source name '+name);
    requireRig(byIndex.has(indices[0]),'source node not parsed '+name);return byIndex.get(indices[0]);
  };
  return {resolve,sourceName,byIndex};
}
const BODY=[['Hips',null,[0,.292,0]],['Body','Hips',[0,.125,0]],['Head','Body',[0,.148,0]],
  ['ApronFront','Hips',[0,.008,0]],['ApronBack','Hips',[0,.008,0]],
  ...['L','R'].flatMap(s=>{const sign=s==='L'?-1:1;return [
    ['Arm'+s,'Body',[sign*.106,.084,-.011]],['Forearm'+s,'Arm'+s,[sign*.077,-.087,.003]],
    ['Hand'+s,'Forearm'+s,[sign*.059,-.064,0]],['Leg'+s,'Hips',[sign*.07,0,0]],
    ['Shin'+s,'Leg'+s,[0,-.132,0]],['Foot'+s,'Shin'+s,[0,-.095,0]]];})];
export const VY_BODY_PROFILE=BODY.map(([name,parent,translation])=>({name,parent,translation,rotation:[0,0,0,1],scale:[1,1,1]}));
export async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
}
export function validateRigHeader(metadata,actualHash,file,clips=[]) {
  requireRig(metadata?.contract===RIG_CONTRACT&&metadata.schema===2&&metadata.revision===RIG_REVISION,'unsupported schema/contract/revision');
  requireRig(metadata.asset?.character==='ut_vy'&&metadata.asset.file===file.split('/').at(-1),'asset identity');
  requireRig(/^[a-f0-9]{64}$/.test(actualHash)&&actualHash===metadata.asset.sha256,'asset SHA-256 mismatch');
  requireRig(Array.isArray(metadata.capabilities)&&metadata.capabilities.length===CAPABILITIES.length&&
    new Set(metadata.capabilities).size===CAPABILITIES.length&&CAPABILITIES.every(c=>metadata.capabilities.includes(c)),'capabilities');
  const c=metadata.coordinateSystem;
  requireRig(c?.up==='+Y'&&c.forward==='+Z'&&c.anatomicalLeft==='+X'&&c.unitMeters===1&&c.restHeight===1,'coordinate system');
  requireRig(metadata.bodyProfile==='vy-legacy-body-1','body profile');
  requireRig(metadata.animation?.mode==='procedural'&&Array.isArray(metadata.animation.clips)&&metadata.animation.clips.length===0&&
    metadata.animation.clipMap&&Object.keys(metadata.animation.clipMap).length===0&&clips.length===0,'procedural ownership rejects runtime clips');
}
export function validateRigDocument(doc) {
  requireRig(doc.asset?.version==='2.0'&&doc.buffers?.length===1&&!doc.buffers[0].uri,'embedded uncompressed GLB');
  requireRig(!doc.extensionsRequired?.length&&!doc.extensionsUsed?.length,'unsupported extensions');
  requireRig(doc.skins?.length===1&&doc.meshes?.length===1&&doc.meshes[0].primitives?.length===1,'one skin/mesh/primitive');
  requireRig(doc.materials?.length===1&&doc.materials[0].name==='market_ut_vy','one Vy material');
  requireRig(doc.textures?.length===1&&doc.images?.length===1&&doc.images[0].mimeType==='image/jpeg'&&
    Number.isInteger(doc.images[0].bufferView)&&!doc.images[0].uri,'one embedded JPEG atlas');
  requireRig(!doc.animations?.length&&!doc.meshes[0].weights&&!doc.meshes[0].primitives[0].targets,'no runtime clips/morphs');
}
function axisRange(spec,key,label) {
  vector(spec[key+'Axis'],3,label+' '+key+' axis');vector(spec[key+'RangeRad'],2,label+' '+key+' range');
  requireRig(Math.abs(new T.Vector3().fromArray(spec[key+'Axis']).length()-1)<1e-6,label+' unit axis');
  const [min,max]=spec[key+'RangeRad'];requireRig(min<=0&&max>=0&&max>min,label+' rest range');
}
const FACE_KEYS=['eyeCenterX','eyeCenterY','eyeRadiusX','eyeRadiusY','lipCenterY','lipHalfWidth','eyelidTone','lipDepth'];
function faceCalibration(face) {
  const named=FACE_KEYS.some(key=>Object.hasOwn(face,key)) ? FACE_KEYS.map(key=>face[key]) : undefined;
  const data=named??face.features;
  vector(data,8,'face features');
  if(face.features!==undefined) {
    vector(face.features,8,'face features');
    requireRig(close(data,face.features,0),'conflicting face calibration');
  }
  requireRig(close(data,[.072,.697,.058,.042,.614,.028,0xedba9e,.138],1e-5)&&data[6]===0xedba9e,'body face calibration');
  if(named||face.lips!==undefined) {
    vector(face.lips,3,'face lips');
    requireRig(close(face.lips,[0,data[4],data[7]],1e-5),'face lips');
  }
  vector(face.bounds?.min,3,'face bounds min');vector(face.bounds?.max,3,'face bounds max');
  const {min,max}=face.bounds;
  requireRig(min[0]<=-data[0]&&max[0]>=data[0]&&min[1]<=data[4]&&max[1]>=data[1]&&min[2]<=data[7]&&max[2]>=data[7],'face bounds');
  if(named)requireRig(close(min,[-.14,.54,.03],1e-5)&&close(max,[.14,.82,.17],1e-5),'legacy face bounds');
  return data;
}
export function buildRig(root,metadata,source) {
  const resolver=sourceResolver(root,source),{resolve,sourceName}=resolver;
  const joints=metadata.joints;requireRig(joints&&Object.keys(joints).length===47,'47 deform joints required');
  const rest=new Map(),bodyBones=[],fingerBones=[],hands={};
  for(const [name,spec]of Object.entries(joints)) {
    const bone=resolve(name);
    if(spec.sourceNodeIndex!==undefined)requireRig(spec.sourceNodeIndex===bone.userData[SOURCE_INDEX],name+' source index');
    requireRig(bone.isBone,name+' must be a deform bone');
    requireRig((spec.parent===null&&!sourceName.has(bone.parent))||(typeof spec.parent==='string'&&resolve(spec.parent)===bone.parent),name+' parent mismatch');
    checkRest(bone,spec.rest,name);
    rest.set(bone,{translation:bone.position.clone(),rotation:bone.quaternion.clone().normalize(),scale:bone.scale.clone()});
  }
  for(const profile of VY_BODY_PROFILE) {
    const spec=joints[profile.name];requireRig(spec&&spec.parent===profile.parent,'body hierarchy '+profile.name);
    checkRest(resolve(profile.name),profile,'legacy body profile '+profile.name);bodyBones.push(resolve(profile.name));
  }
  for(const side of ['L','R']) {
    const legacy=side==='L'?'R':'L',map=metadata.hands?.[side];requireRig(map,'hand '+side);
    requireRig(map.upperArm==='Arm'+legacy&&map.forearm==='Forearm'+legacy&&map.wrist==='Hand'+legacy,'anatomy '+side);
    const hand=hands[side]={upperArm:resolve(map.upperArm),forearm:resolve(map.forearm),wrist:resolve(map.wrist),fingers:{}};
    for(const finger of FINGERS) {
      const names=map.fingers?.[finger];requireRig(Array.isArray(names)&&names.length===3,'finger chain '+side+'.'+finger);
      let parent=map.wrist;
      hand.fingers[finger]=names.map((name,i)=>{
        requireRig(name===finger+'_'+String(i+1).padStart(2,'0')+'.'+side,'anatomical finger identifier '+name);
        const spec=joints[name];requireRig(spec?.parent===parent,'finger parent '+name);parent=name;
        axisRange(spec,'flex',name);
        if(i===0)axisRange(spec,'spread',name);else requireRig(!spec.spreadAxis&&!spec.spreadRangeRad,'spread owner '+name);
        if(i===0&&finger==='thumb') {
          axisRange(spec,'opposition',name);requireRig(new T.Vector3().fromArray(spec.flexAxis).cross(new T.Vector3().fromArray(spec.oppositionAxis)).length()>1e-4,'parallel opposition '+name);
        } else requireRig(!spec.oppositionAxis&&!spec.oppositionRangeRad,'opposition owner '+name);
        const bone=resolve(name);fingerBones.push(bone);return bone;
      });
    }
  }
  requireRig(new Set([...bodyBones,...fingerBones]).size===47,'joint ownership collision');
  requireRig(metadata.handPoses&&Object.keys(metadata.handPoses).length===HAND_POSES.length,'eight hand poses');
  const poses=HAND_POSES.map(name=>[name,validateHandPose(metadata.handPoses[name],name,metadata.handPoseEncoding)]);
  const sockets={};
  const expected={lips:'Head',portrait:'Head',ornament:'Head',tank:'Body'};
  for(const side of ['L','R']) {
    for(const name of ['palm','grip','support'])expected[name+'.'+side]=metadata.hands[side].wrist;
    for(const finger of FINGERS)expected['tip.'+finger+'.'+side]=metadata.hands[side].fingers[finger][2];
    expected['sole.'+side]='Foot'+(side==='L'?'R':'L');
  }
  requireRig(Object.keys(metadata.sockets??{}).length===Object.keys(expected).length,'22 sockets required');
  const socketNodes=new Set();
  for(const [name,parent]of Object.entries(expected)) {
    const spec=metadata.sockets?.[name];requireRig(spec&&spec.parent===parent,'socket '+name);
    requireRig(spec.node===name,'socket identifier '+name);
    const node=resolve(spec.node);
    if(spec.sourceNodeIndex!==undefined)requireRig(spec.sourceNodeIndex===node.userData[SOURCE_INDEX],name+' source index');
    requireRig(node.parent===resolve(parent)&&!rest.has(node)&&!socketNodes.has(node),'socket parent/identity '+name);
    checkRest(node,spec,'socket '+name);socketNodes.add(node);sockets[name]=node;
  }
  const d=metadata.dimensions;requireRig(d?.restHeight===1,'rest height');
  for(const name of ['hipsHeight','thighLength','shinLength'])requireRig(Number.isFinite(d[name])&&d[name]>0,'dimensions '+name);
  requireRig(Math.abs(d.hipsHeight-.292)<1e-5&&Math.abs(d.thighLength-.132)<1e-5&&Math.abs(d.shinLength-.095)<1e-5,'body dimensions');
  vector(d.bounds?.min,3,'bounds min');vector(d.bounds?.max,3,'bounds max');
  // restHeight denotes the authoring unit. The retained sole/hat of the
  // legacy mesh do not lie exactly on the 0 and 1 planes. A measured
  // declaration must agree both with those pinned planes and the actual skin.
  const span=d.bounds.max[1]-d.bounds.min[1];
  const measured=d.measuredRestHeight===undefined?d.restHeight:d.measuredRestHeight;
  requireRig(d.bounds.max.every((v,i)=>v>d.bounds.min[i])&&Number.isFinite(measured)&&Math.abs(span-measured)<1e-5,'rest bounds');
  if(d.measuredRestHeight!==undefined) {
    requireRig(close([d.bounds.min[1],d.bounds.max[1]],[.0013061402691528223,.9987581396102905],1e-5),'legacy sole and hat profile');
    for(const side of ['L','R']) {
      const sole=d.soleReference?.[side];vector(sole,3,'sole reference '+side);
      requireRig(close(sole,[side==='L'?.07:-.07,d.bounds.min[1],0],1e-5),'sole reference '+side);
    }
  }
  requireRig(metadata.face&&metadata.deformationLandmarks&&metadata.provenance,'face/landmarks/provenance required');
  const faceFeatures=faceCalibration(metadata.face);
  const mesh=resolve('MarketCharacter');requireRig(mesh.isSkinnedMesh&&!Array.isArray(mesh.material)&&mesh.material.name==='market_ut_vy','MarketCharacter mesh/material');
  requireRig(mesh.material.map,'embedded atlas failed to load');
  if(mesh.material.map.image)requireRig(mesh.material.map.image.width>0&&mesh.material.map.image.height>0&&mesh.material.map.image.width<=1536&&mesh.material.map.image.height<=1536,'atlas dimensions');
  requireRig(mesh.skeleton.bones.length===47&&mesh.skeleton.bones.every(b=>rest.has(b)),'skin joint set');
  requireRig(metadata.mask?.attribute==='_CHONOI_SKIN'&&metadata.mask.component==='SCALAR'&&metadata.mask.meaning==='exposed-hand-skin','explicit mask declaration');
  const g=mesh.geometry,mask=g.getAttribute('_chonoi_skin'),count=g.getAttribute('position')?.count;
  checkRest(mesh,{translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]},'mesh root');
  requireRig(mask&&mask.itemSize===1&&mask.count===count&&mask.array instanceof Float32Array,'explicit skin mask attribute');
  requireRig(Array.from(mask.array).every(v=>Number.isFinite(v)&&v>=0&&v<=1),'mask values');
  requireRig(count<=20000&&g.index?.count%3===0&&g.index.count/3<=26000,'geometry budget');
  g.computeBoundingBox();
  requireRig(close(g.boundingBox.min.toArray(),d.bounds.min,1e-5)&&close(g.boundingBox.max.toArray(),d.bounds.max,1e-5),'measured rest bounds');
  const budgets=metadata.budgets;
  requireRig(budgets&&budgets.vertices===count&&budgets.joints===47&&budgets.materials===1&&budgets.textures===1,'actual budgets');
  const actual=(short,long)=>{
    if(Object.hasOwn(budgets,short)&&Object.hasOwn(budgets,long))requireRig(budgets[short]===budgets[long],'conflicting budgets '+long);
    return Object.hasOwn(budgets,long)?budgets[long]:budgets[short];
  };
  requireRig(actual('tris','triangles')===g.index.count/3,'actual triangle count');
  const image=mesh.material.map.image;
  for(const [key,value]of Object.entries({meshes:1,skins:1,primitives:1,images:1,deformJoints:47,clips:0,morphTargets:0,
    atlasWidth:image?.width,atlasHeight:image?.height,atlasMime:'image/jpeg'})) {
    if(Object.hasOwn(budgets,key))requireRig(budgets[key]===value,'actual budget '+key);
  }
  for(const name of ['position','normal','uv','skinIndex','skinWeight']) {
    const attr=g.getAttribute(name);requireRig(attr&&attr.count===count&&Array.from(attr.array).every(Number.isFinite),'attribute '+name);
  }
  requireRig(g.getAttribute('skinIndex').itemSize===4&&g.getAttribute('skinWeight').itemSize===4,'four influences');
  const used=new Set(),weights=g.getAttribute('skinWeight'),indices=g.getAttribute('skinIndex');
  requireRig((indices.array instanceof Uint8Array||indices.array instanceof Uint16Array)&&!indices.normalized,'joint component type');
  requireRig(weights.array instanceof Float32Array||((weights.array instanceof Uint8Array||weights.array instanceof Uint16Array)&&weights.normalized),'weight component type');
  requireRig(Array.from(g.index.array).every(i=>Number.isInteger(i)&&i>=0&&i<count),'triangle indices');
  let maxInfluences=0;
  const seams=new Map();
  for(let i=0;i<count;i++) {
    let sum=0, influences=0;const influence=new Map();for(let j=0;j<4;j++) {
      const index=indices.getComponent(i,j),weight=weights.getComponent(i,j);
      requireRig(Number.isInteger(index)&&index>=0&&index<47&&weight>=0&&weight<=1,'skin index/weight');
      sum+=weight;if(weight>0){used.add(mesh.skeleton.bones[index]);influences++;influence.set(index,(influence.get(index)??0)+weight);}
    }requireRig(Math.abs(sum-1)<=1e-4,'skin weight sum');maxInfluences=Math.max(maxInfluences,influences);
    const position=new T.Vector3().fromBufferAttribute(g.attributes.position,i).toArray().join(',');
    const first=seams.get(position);
    if(first)requireRig([...new Set([...first.keys(),...influence.keys()])].every(j=>Math.abs((first.get(j)??0)-(influence.get(j)??0))<=1e-4),'UV seam influences');
    else seams.set(position,influence);
  }
  requireRig(actual('influences','maxInfluences')===maxInfluences,'actual maximum influences');
  requireRig(fingerBones.every(b=>used.has(b)),'finger without skin influence');
  for(const side of ['L','R'])for(const finger of FINGERS) {
    const mark=metadata.deformationLandmarks[side]?.[finger];
    requireRig(mark&&mark.primitive===0&&Number.isInteger(mark.triangle)&&mark.triangle>=0&&mark.triangle<g.index.count/3,'surface landmark '+side+'.'+finger);
    vector(mark.barycentric,3,'landmark barycentric');requireRig(mark.barycentric.every(v=>v>=0&&v<=1)&&Math.abs(mark.barycentric.reduce((a,b)=>a+b,0)-1)<1e-6,'landmark barycentric sum');
  }
  const rig={schema:2,metadata,faceFeatures,source,resolve,sourceName,rest,bodyBones,fingerBones,hands,sockets,mesh,root,handState:{},depth:0};
  root.updateWorldMatrix(true,true);root.updateMatrixWorld(true);mesh.skeleton.update();
  const inMesh=node=>mesh.worldToLocal(node.getWorldPosition(new T.Vector3())).toArray();
  requireRig(close(inMesh(sockets.lips),[0,faceFeatures[4],faceFeatures[7]],1e-5),'lip socket calibration');
  if(d.soleReference)for(const side of ['L','R'])requireRig(close(inMesh(sockets['sole.'+side]),d.soleReference[side],1e-5),'sole socket '+side);
  mesh.skeleton.bones.forEach((bone,i)=>{
    const matrix=new T.Matrix4().copy(mesh.bindMatrixInverse).multiply(bone.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix);
    requireRig(matrix.elements.every((v,i)=>Math.abs(v-(i%5===0?1:0))<=1e-5),'full inverse bind '+sourceName.get(bone));
  });
  // Full hierarchy and bind matrices: a rest vertex must survive skinning.
  const skinnedBounds=new T.Box3();
  for(let i=0;i<count;i++) {
    const original=new T.Vector3().fromBufferAttribute(g.attributes.position,i);
    const skinned=mesh.applyBoneTransform(i,original.clone());
    requireRig(skinned.distanceTo(original)<1e-5,'inverse bind mismatch at vertex '+i);
    skinnedBounds.expandByPoint(skinned);
  }
  requireRig(close(skinnedBounds.min.toArray(),d.bounds.min,1e-5)&&close(skinnedBounds.max.toArray(),d.bounds.max,1e-5)&&
    Math.abs(skinnedBounds.max.y-skinnedBounds.min.y-measured)<1e-5,'skinned rest bounds');
  rig.measuredHeight=skinnedBounds.max.y-skinnedBounds.min.y;
  rig.poseTargets=new Map(poses.map(([name,pose])=>[name,evaluateHandPose(rig,pose)]));
  mesh.frustumCulled=false;return rig;
}
export function beginRigPose(parts,time,reduced,pose) {
  const rig=parts.rig;if(!rig)return false;
  if(rig.depth++>0)return false;
  rig.frame={time,reduced,pose,displayed:new Map([...rig.rest.keys()].map(b=>[b,b.quaternion.clone()]))};
  rig.afterPose=null;
  for(const bone of rig.bodyBones) {
    bone.quaternion.copy(rig.bodyDeltas?.get(bone)??new T.Quaternion());
    if(bone!==parts.hips)bone.position.copy(rig.rest.get(bone).translation);
  }
  return true;
}
export function finishRigPose(parts,outer,blend) {
  const rig=parts.rig;if(!rig)return;
  if(--rig.depth>0||!outer)return;
  rig.bodyDeltas=new Map(rig.bodyBones.map(b=>[b,b.quaternion.clone()]));
  for(const bone of rig.bodyBones)bone.quaternion.premultiply(rig.rest.get(bone).rotation);
  const {time,reduced,pose,displayed}=rig.frame;
  updateHandPose(rig,pose,time,parts.gesture??pose,reduced,displayed);
  if(rig.deferredBlend){const duration=rig.deferredBlend;rig.deferredBlend=0;blend(parts,time,duration,true);}
  rig.root.updateMatrixWorld(true);rig.mesh.skeleton.update();
  rig.afterPose?.();rig.root.updateMatrixWorld(true);
}
export function socketInBody(parts,name,target=new T.Vector3()) {
  const socket=parts.rig.sockets[name];
  parts.rig.root.updateMatrixWorld(true);
  return parts.bodyPivot.worldToLocal(socket.getWorldPosition(target));
}
export function actorHeight(actor) {
  actor.updateMatrixWorld(true);
  const rig=actor.userData.parts?.rig;
  if(rig) {
    const p=new T.Vector3(),scale=rig.mesh.getWorldScale(p);return rig.measuredHeight*scale.y;
  }
  return new T.Box3().setFromObject(actor).getSize(new T.Vector3()).y;
}
