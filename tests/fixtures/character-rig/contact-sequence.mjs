// Actual scene methods and instanced props. No simulation state or active
// manifest changes. step() always advances a consecutive 1/60 s sample.
export async function setup() {
  const T=await import('/vendor/three.module.min.js');
  const {AssetRegistry}=await import('/render3d/asset-registry.js');
  const pose=await import('/render3d/character-motion.js');
  const {QuanScene3D,seatGuest}=await import('/render3d/quan-scene.js');
  const reg=new AssetRegistry();await reg.readyPromise;
  if(reg.errors.size)throw Error([...reg.errors].map(([id,e])=>id+' '+e.stack).join());
  const models=['ca_loc_nuong_trui','goi_bong_sung','lau_ca_linh_dien_dien','canh_chua_ca_loc','ca_keo_nuong','lau_mam','chao_trang'];
  const scene=new T.Scene(),world=new T.Group();scene.add(world);
  const host=reg.create('ut_vy_quan'),diner=reg.create('ut_vy_quan');
  const table=reg.create('table'),counter=reg.create('counter'),stove=reg.create('stove_basic');
  const cp=counter.userData.parts,tp=table.userData.parts,sp=stove.userData.parts;
  const stash={registry:reg,playerMesh:host,playerState:{initialized:true,x:0,z:0},tableEntries:new Map([['t',{mesh:table}]]),stoveEntries:new Map([['s',{mesh:stove}]]),counterEntry:{mesh:counter},transfers:[]};
  const sync=QuanScene3D.prototype._syncDishAnchor.bind(stash);
  const gesture=QuanScene3D.prototype._serviceGesture.bind(stash);
  const snap={counter:{pos:[0,-1.25]},tables:[{id:'t',pos:[0,-1.22]}],stoves:[{id:'s',pos:[0,-1.22]}]};
  const vec=()=>new T.Vector3(),mat=()=>new T.Matrix4(),quat=()=>new T.Quaternion();
  let actor,p,mode,dish,source,props,last,geometry,worldToRig,unit,dishId,trace,prior,lowMotion;
  function start(action,recipe,reduced=false) {
    lowMotion=reduced;mode=action;dishId=recipe;last=-1;prior=null;stash.transfers=[];stash.playerState.servicePose=null;
    world.clear();world.add(table);table.position.set(0,0,mode==='dining'?0:1.22);table.rotation.set(0,mode==='dining'?0:Math.PI,0);
    counter.position.set(.58,0,1.25);stove.position.set(0,0,1.22);
    actor=mode==='dining'?diner:host;p=actor.userData.parts;
    p.motion=null;p.blend=null;p.gesture=undefined;p.reducedMotion=undefined;p.handAnchor.visible=false;
    if(p.rig){p.rig.motionOwner=null;p.rig.handState={};p.rig.bodyDeltas=null;for(const [bone,b] of p.rig.rest){bone.quaternion.copy(b.rotation);bone.position.copy(b.translation);}}
    if(p.spoon)p.spoon.grip.visible=false;
    sync(p.handAnchor,'x',null);sync(tp.dishAnchor,'x',null);sync(sp.dishAnchor,'x',null);sync(cp.slotAnchors[0],'x',null);
    geometry={};props=[];unit=null;trace=[];
    if(mode==='dining'){
      seatGuest(actor,false,false);tp.seatAnchor.add(actor);tp.dishAnchor.position.z=-.025;
      p.foodY=p.tableY+(['ca_loc_nuong_trui','ca_keo_nuong'].includes(recipe)?.134:.233)*.94/p.seatedHeight;
      sync(tp.dishAnchor,null,recipe,.87);dish=tp.dishAnchor.children[0];
    }else{
      source=mode==='counter'?cp.slotAnchors[0]:sp.dishAnchor;
      world.add(actor,mode==='counter'?counter:stove);actor.scale.setScalar(1.24);actor.position.set(0,0,0);actor.rotation.set(0,0,0);
      sync(source,null,recipe);dish=source.children[0];
    }
    scene.updateMatrixWorld(true);unit=actor.getObjectByName('MarketCharacter').getWorldScale(vec()).y;
    return {action,recipe,unit,tableY:p.tableY,foodY:p.foodY,frames:mode==='dining'?284:216};
  }
  function describe(root,group) {
    if(!root||!root.visible)return;
    const m=mat();let n=0;
    root.traverseVisible(obj=>{
      if(!obj.isMesh)return;
      const g=obj.geometry,slot=group+'-'+n++,attr=g.attributes.position;
      if(!geometry[slot])geometry[slot]={coords:Array.from(attr.array),faces:g.index?Array.from(g.index.array):Array.from({length:attr.count},(_,i)=>i)};
      for(let i=0;i<(obj.isInstancedMesh?obj.count:1);i++){
        if(obj.isInstancedMesh)obj.getMatrixAt(i,m);else m.identity();
        m.premultiply(obj.matrixWorld).premultiply(worldToRig);
        props.push([slot,i,m.toArray()]);
      }
    });
  }
  function step(i,measure=true){
    if(i!==last+1)throw Error('non-sequential frame '+i);last=i;
    const time=i/60,dt=i?1/60:0;stash.time=time;let phase;
    if(mode==='dining'){
      const eating=i>=30&&i<239;
      phase=i<30?'sit':i<46?'grasp':i<57?'scoop':i<87?'raise':i<110?'bite':i<160?'lower':i<239?'scoop2':'release';
      pose.poseDining(p,time,dt,false,eating,false,lowMotion,0,.08);
    }else{
      const carrying=i>=30&&i<162;
      phase=i<30?'idle':i<47?'receive':i<72?'lift':i<162?'carry':i<165?'handOff':i<184?'transfer':'released';
      if(i===30){
        gesture(mode==='counter'?'counter_picked':'dish_picked',mode==='counter'?{slot:0}:{stove_id:'s'},snap,lowMotion);
        sync(source,dishId,null);
      }
      if(i===162)gesture('served',{table_id:'t'},snap,lowMotion);
      pose.poseService(p,time,dt,i>=67&&i<145?3.5:0,carrying,stash.playerState.servicePose,lowMotion);
      if(i===30){sync(p.handAnchor,null,dishId,.39);dish=p.handAnchor.children[0];}
      if(i===162){sync(p.handAnchor,dishId,null);sync(tp.dishAnchor,null,dishId,.87);dish=tp.dishAnchor.children[0];}
      stash.transfers=stash.transfers.filter(t=>t.update(time,lowMotion));
    }
    scene.updateMatrixWorld(true);
    const mesh=actor.getObjectByName('MarketCharacter');mesh.skeleton.update();
    worldToRig=mat().copy(mesh.matrixWorld).invert();
    const point=obj=>obj.getWorldPosition(vec()).applyMatrix4(worldToRig).toArray();
    const axes=obj=>vec().set(0,1,0).transformDirection(obj.matrixWorld).angleTo(vec().set(0,1,0));
    const spoon=p.spoon?.grip?.visible;
    const lip=p.head.localToWorld(p.lips.clone()).applyMatrix4(worldToRig);
    const row={i,phase,time,transfer:!!stash.transfers.length,spoon:!!spoon,dish:point(dish),dishTilt:axes(dish),wrist:point(p.handR),lip:lip.toArray()};
    if(spoon)Object.assign(row,{cup:point(p.spoon.cup),cupTilt:axes(p.spoon.cup),grip:point(p.spoon.grip),lipGap:lip.distanceTo(vec().fromArray(point(p.spoon.cup)))});
    for(const s of ['L','R'])if(p.rig)row['support'+s]=point(p.rig.sockets['support.'+s]);
    const quats=mesh.skeleton.bones.map(b=>b.quaternion.clone().normalize());
    if(prior){const ds=quats.map((q,j)=>q.angleTo(prior[j]));row.step=Math.max(...ds);row.stepBone=mesh.skeleton.bones[ds.indexOf(row.step)].name;}
    prior=quats;
    if(measure){
      props=[];describe(dish,'dish');
      if(spoon){describe(p.spoon.grip,'spoon');}
      row.props=props;
      row.skin=mesh.skeleton.bones.flatMap((b,j)=>mat().copy(b.matrixWorld).multiply(mesh.skeleton.boneInverses[j]).premultiply(worldToRig).toArray());
      trace.push(row);
    }
    return row;
  }
  function finish(){return {geometry,trace};}
  return {reg,scene,T,models,start,step,finish,host,diner};
}
