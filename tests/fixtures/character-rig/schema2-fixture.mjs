// Synthetic loader/math fixture only. Not a Vy candidate, topology or art asset.
import * as T from '../../../chonoi/web/vendor/three.module.min.js';
import {GLTFLoader} from '../../../chonoi/web/vendor/GLTFLoader.js';
import {VY_BODY_PROFILE,sha256} from '../../../chonoi/web/render3d/character-rig.js';
import {FINGERS,HAND_POSES} from '../../../chonoi/web/render3d/character-hand-poses.js';
export async function rigFixture() {
  const nodes=[],joints={},hands={},sockets={},skinJoints=[],index=new Map();
  function node(name,parent,translation=[0,0,0],rotation=[0,0,0,1],bone=false) {
    const i=nodes.length;index.set(name,i);nodes.push({name,translation,rotation,scale:[1,1,1],extras:{name:'untrusted-extras'}});
    if(parent)(nodes[index.get(parent)].children??=[]).push(i);
    if(bone){skinJoints.push(i);joints[name]={parent,rest:{translation:[...translation],rotation:[...rotation],scale:[1,1,1]}};}
    return i;
  }
  for(const p of VY_BODY_PROFILE)node(p.name,p.parent,p.translation,p.rotation,true);
  for(const side of ['L','R']) {
    const legacy=side==='L'?'R':'L';
    const hand=hands[side]={upperArm:'Arm'+legacy,forearm:'Forearm'+legacy,wrist:'Hand'+legacy,fingers:{}};
    for(const finger of FINGERS) {
      let parent=hand.wrist;hand.fingers[finger]=[];
      for(let k=1;k<=3;k++) {
        const name=finger+'_'+String(k).padStart(2,'0')+'.'+side;
        const rotation=k===1?new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),.21).toArray():[0,0,0,1];
        node(name,parent,[.004,.006,0],rotation,true);parent=name;hand.fingers[finger].push(name);
        Object.assign(joints[name],{flexAxis:[1,0,0],flexRangeRad:[-.1,1.2]});
        if(k===1)Object.assign(joints[name],{spreadAxis:[0,0,1],spreadRangeRad:[-.2,.3]});
        if(k===1&&finger==='thumb')Object.assign(joints[name],{oppositionAxis:[0,1,0],oppositionRangeRad:[0,.8]});
      }
    }
  }
  // Deliberate sanitize collision: thumb_01.L and thumb_01L.
  node('thumb_01L',null,[.7,0,0]);
  function socket(name,parent,translation) {
    node(name,parent,translation);sockets[name]={node:name,parent,translation,rotation:[0,0,0,1],scale:[1,1,1]};
  }
  for(const side of ['L','R']) {
    for(const key of ['palm','grip','support'])socket(key+'.'+side,hands[side].wrist,[0,.01,.02]);
    for(const finger of FINGERS)socket('tip.'+finger+'.'+side,hands[side].fingers[finger][2],[0,.01,0]);
    socket('sole.'+side,'Foot'+(side==='L'?'R':'L'),[0,-.065,0]);
  }
  socket('lips','Head',[0,.049,.138]);socket('portrait','Head',[0,.181,0]);
  socket('ornament','Head',[.149,.304,.087]);socket('tank','Body',[0,-.015,0]);
  node('HandAnchor','Body',[0,-.007,.26]);
  const matrices=[];
  for(let i=0;i<nodes.length;i++) {
    const n=nodes[i],local=new T.Matrix4().compose(new T.Vector3(...n.translation),new T.Quaternion(...n.rotation),new T.Vector3(1,1,1));
    const parent=nodes.findIndex(n=>n.children?.includes(i));
    matrices[i]=parent<0?local:matrices[parent].clone().multiply(local);
  }
  const positions=[],normal=[],uv=[],weights=[],ids=[],ibm=[],indices=[];
  skinJoints.forEach((n,j)=>{
    ibm.push(...matrices[n].clone().invert().toArray());
    for(const v of [[0,0,0],[.001,0,0],[0,.001,0]]) {
      positions.push(...new T.Vector3(v[0]+j*.00001,v[1],v[2]).applyMatrix4(matrices[n]).toArray());normal.push(0,0,1);uv.push(0,0);weights.push(1,0,0,0);ids.push(j,0,0,0);indices.push(indices.length);
    }
  });
  positions[1]=0;positions[4]=1; // Synthetic fixture bounds, not body geometry.
  const bounds={min:[0,1,2].map(k=>Math.min(...positions.filter((_,i)=>i%3===k))),
    max:[0,1,2].map(k=>Math.max(...positions.filter((_,i)=>i%3===k)))};
  const views=[],accessors=[],chunks=[];let offset=0;
  function attr(values,type,componentType,ArrayType) {
    const a=new ArrayType(values),b=new Uint8Array(a.buffer);
    views.push({buffer:0,byteOffset:offset,byteLength:b.byteLength});
    const size={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type];
    const acc={bufferView:views.length-1,componentType,count:values.length/size,type};
    if(type==='VEC3'){acc.min=[0,1,2].map(k=>Math.min(...values.filter((_,i)=>i%3===k)));acc.max=[0,1,2].map(k=>Math.max(...values.filter((_,i)=>i%3===k)));}
    accessors.push(acc);chunks.push(b);offset+=b.byteLength;const padding=(4-offset%4)%4;if(padding){chunks.push(new Uint8Array(padding));offset+=padding;}
    return accessors.length-1;
  }
  const attributes={POSITION:attr(positions,'VEC3',5126,Float32Array),NORMAL:attr(normal,'VEC3',5126,Float32Array),
    TEXCOORD_0:attr(uv,'VEC2',5126,Float32Array),JOINTS_0:attr(ids,'VEC4',5121,Uint8Array),WEIGHTS_0:attr(weights,'VEC4',5126,Float32Array),
    _CHONOI_SKIN:attr(positions.filter((_,i)=>i%3===0).map(()=>1),'SCALAR',5126,Float32Array)};
  const primitive={attributes,indices:attr(indices,'SCALAR',5123,Uint16Array),material:0};
  const inverseBindMatrices=attr(ibm,'MAT4',5126,Float32Array);
  const meshIndex=node('MarketCharacter',null);nodes[meshIndex].mesh=0;nodes[meshIndex].skin=0;
  const data=new Uint8Array(offset);let cursor=0;for(const c of chunks){data.set(c,cursor);cursor+=c.length;}
  const roots=nodes.map((_,i)=>i).filter(i=>!nodes.some(n=>n.children?.includes(i)));
  const doc={asset:{version:'2.0'},nodes,scene:0,scenes:[{nodes:roots}],skins:[{joints:skinJoints,inverseBindMatrices,skeleton:index.get('Hips')}],
    meshes:[{primitives:[primitive]}],materials:[{name:'market_ut_vy'}],buffers:[{byteLength:data.length}],bufferViews:views,accessors};
  const json=JSON.stringify(doc),encoded=new TextEncoder().encode(json+' '.repeat((4-new TextEncoder().encode(json).length%4)%4));
  const container=new Uint8Array(12+8+encoded.length+8+data.length),header=new DataView(container.buffer);
  header.setUint32(0,0x46546c67,true);header.setUint32(4,2,true);header.setUint32(8,container.length,true);
  header.setUint32(12,encoded.length,true);header.setUint32(16,0x4e4f534a,true);container.set(encoded,20);
  header.setUint32(20+encoded.length,data.length,true);header.setUint32(24+encoded.length,0x004e4942,true);container.set(data,28+encoded.length);
  const bytes=container.buffer;
  const metadata={contract:'cho-noi-character-rig',schema:2,revision:'007-r2',asset:{character:'ut_vy',file:'ut_vy_hands_v2.glb',sha256:await sha256(bytes)},
    capabilities:['anatomical_hands','per_finger_3j','thumb_opposition','rest_delta','explicit_skin_mask','contact_sockets','procedural_body'],
    coordinateSystem:{up:'+Y',forward:'+Z',anatomicalLeft:'+X',unitMeters:1,restHeight:1},bodyProfile:'vy-legacy-body-1',joints,hands,sockets,
    dimensions:{restHeight:1,hipsHeight:.292,thighLength:.132,shinLength:.095,bounds},
    face:{features:[.072,.697,.058,.042,.614,.028,0xedba9e,.138],bounds:{min:[-.2,.56,.05],max:[.2,.81,.2]}},
    deformationLandmarks:Object.fromEntries(['L','R'].map(s=>[s,Object.fromEntries(FINGERS.map(f=>[f,{primitive:0,triangle:skinJoints.indexOf(index.get(hands[s].fingers[f][2])),barycentric:[1/3,1/3,1/3]}]))])),
    handPoses:{},animation:{mode:'procedural',clips:[],clipMap:{}},mask:{attribute:'_CHONOI_SKIN',component:'SCALAR',meaning:'exposed-hand-skin'},
    budgets:{bytes:bytes.byteLength,vertices:positions.length/3,tris:indices.length/3,joints:47,influences:1,materials:1,textures:1},
    provenance:{fixture:true,note:'Synthetic math only; no JPEG/art candidate. Texture decoding omitted in Node.'}};
  for(const pose of HAND_POSES)metadata.handPoses[pose]=Object.fromEntries(['L','R'].map(s=>[s,Object.fromEntries(FINGERS.map(f=>[f,{curl:[0,0,0].map(()=>pose==='fist'?1:pose==='open_wave'?0:.2),spread:0,...(f==='thumb'?{opposition:pose==='pinch'?.8:0}:{})}]))]));
  const gltf=await new GLTFLoader().parseAsync(bytes,'');
  // Node does not decode JPEG. Supply document declarations separately for
  // registry plumbing tests; this fixture is deliberately not an asset proof.
  gltf.parser.json.images=[{mimeType:'image/jpeg',bufferView:0}];
  gltf.parser.json.textures=[{source:0}];
  gltf.scene.getObjectByName('MarketCharacter').material.map=new T.Texture({width:64,height:64});
  return {gltf,metadata,doc,bytes};
}
