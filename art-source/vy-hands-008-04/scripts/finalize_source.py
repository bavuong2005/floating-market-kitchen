import bpy,sys,json,math
from pathlib import Path
import numpy as np
from mathutils import Matrix,Vector
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
bpy.ops.wm.open_mainfile(filepath=str(STAGE/'source/vy_hands.blend'))
bpy.context.preferences.filepaths.save_version=0
if any(ob.get('runtime_socket') for ob in bpy.data.objects):raise RuntimeError('Rebuild clean editable mesh before finalizing')
author=json.loads((STAGE/'source/authoring.json').read_text());poses=json.loads((STAGE/'source/hand-poses.json').read_text())
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE');mesh=bpy.data.objects['MarketCharacter']
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
def apply(book,frame=None):
    for side,fingers in author['controls'].items():
        for finger,name in fingers.items():
            ob=bpy.data.objects[name];v=book[side][finger]
            for k in range(3):ob[f'curl_{k+1:02d}']=v[k]['curl']
            ob['spread']=v[0].get('spread',0)
            if finger=='thumb':ob['opposition']=v[0].get('opposition',0)
            for key in ob.keys():
                if key.startswith(('curl_','spread','opposition')) and frame is not None:ob.keyframe_insert(data_path=f'["{key}"]',frame=frame)
            ob.update_tag()
    bpy.context.view_layer.update()
def zero():return {s:{f:[{'curl':0.,'spread':0.,'opposition':0.},{'curl':0.},{'curl':0.}] for f in author['controls'][s]} for s in author['controls']}
def evalpoint(vertex):
    deps=bpy.context.evaluated_depsgraph_get();m=mesh.evaluated_get(deps);return C.inverted()@(m.matrix_world@m.data.vertices[vertex].co)
apply(zero());bpy.context.scene.frame_set(0)
socket_specs=[]
def socket(name,parent,p,R):socket_specs.append({'name':name,'parent':parent,'worldTranslation':list(p),'worldRotationColumns':np.array(R).T.tolist()})
for side in ['L','R']:
    suffix='R' if side=='L' else 'L';frame=author['handFrames'][side];B=np.array(frame['basisColumns']).T;w=np.array(frame['wrist'])
    Y=B[:,1];Z=-B[:,2];X=np.cross(Y,Z);palmR=np.stack([X,Y,Z],axis=1);p=np.array(evalpoint(min((i for i,tag in enumerate(author['tags']) if tag=='palm.'+side),key=lambda i:np.linalg.norm(np.array(evalpoint(i))-w-B@np.array([-.008,.021,-.020])))))
    socket('palm.'+side,'Hand'+suffix,p,palmR)
    # The outer phalanx pads form a three-point shelf with a 0.49-rad rake.
    apply(poses['tray_support']);pitch=.49
    normal=Z*math.cos(pitch)+Y*math.sin(pitch);forward=Y*math.cos(pitch)-Z*math.sin(pitch)
    supportR=np.stack([np.cross(normal,forward),normal,forward],axis=1)
    supportP=np.array(evalpoint(author['tips'][side]['middle']['vertex']))
    socket('support.'+side,'Hand'+suffix,supportP,supportR);apply(zero())
    for finger,d in author['tips'][side].items():
        R=np.array(author['joints'][f'{finger}_03.{side}']['worldRotationColumns']).T
        socket(f'tip.{finger}.{side}',f'{finger}_03.{side}',d['position'],R)
    # Handle centreline jointly fitted against the game stem, ferrule and end.
    grip=w+B@np.array([.01695,.030,-.026]);forward=B@np.array([1.,.16,.06772]);forward/=np.linalg.norm(forward)
    up=B@np.array([0.,math.sin(.33265),math.cos(.33265)]);up-=forward*(forward@up);up/=np.linalg.norm(up)
    gripR=np.stack([np.cross(up,forward),up,forward],axis=1)
    socket('grip.'+side,'Hand'+suffix,grip,gripR)
    apply(zero())
    foot=arm.data.bones['Foot'+suffix];fp=C.inverted()@(arm.matrix_world@foot.head_local)
    socket('sole.'+side,'Foot'+suffix,[fp.x,.0013061379,fp.z],np.eye(3))
socket('lips','Head',[0,.614,.138],np.eye(3));socket('portrait','Head',[0,.697,.138],np.eye(3))
# Body appearance is preserved, so these two source offsets reproduce current attachment origins.
headworld=C.inverted()@(arm.matrix_world@arm.data.bones['Head'].head_local)
bodyworld=C.inverted()@(arm.matrix_world@arm.data.bones['Body'].head_local)
ornament=(np.array(headworld)+np.array([.149,.304,.087])).tolist()
socket('ornament','Head',ornament,np.eye(3));socket('tank','Body',np.array(bodyworld)+np.array([0,-.015,0]),np.eye(3))
for d in socket_specs:
    ob=bpy.data.objects.new(d['name'],None);bpy.context.collection.objects.link(ob);ob.empty_display_type='ARROWS';ob.empty_display_size=.008
    ob.parent=arm;ob.parent_type='BONE';ob.parent_bone=d['parent'];ob['runtime_socket']=True;ob.hide_render=True
    bpy.context.view_layer.update()
    mat=Matrix(np.array(d['worldRotationColumns']).T.tolist()).to_4x4();mat.translation=Vector(d['worldTranslation']);ob.matrix_world=C@mat@C.inverted()
    bpy.context.view_layer.update()
    assert (ob.matrix_world.translation-(C@mat).translation).length<1e-6
(STAGE/'source/socket-calibration.json').write_text(json.dumps(socket_specs,indent=2))

timeline=[];rest=zero();apply(rest,0);apply(rest,20);frame=21
for side in ['L','R']:
    for finger in ['thumb','index','middle','ring','little']:
        target=zero();target[side][finger]=[{'curl':1.,'spread':0.,**({'opposition':.75} if finger=='thumb' else {})},{'curl':1.},{'curl':1.}]
        apply(rest,frame);apply(rest,frame+5);apply(target,frame+25);apply(target,frame+35);apply(rest,frame+55)
        timeline.append({'start':frame,'end':frame+59,'label':f'Independent {finger}.{side}: 0 -> full flex -> 0','selected':f'CTRL_{finger}.{side}'})
        frame+=60
for name,book in poses.items():
    apply(rest,frame);apply(book,frame+25);apply(book,frame+42);apply(rest,frame+65)
    timeline.append({'start':frame,'end':frame+69,'label':f'Pose {name}: full transition and hold, both hands','selected':'Both hands'})
    frame+=70
scene=bpy.context.scene;scene.frame_start=1;scene.frame_end=frame-1;scene.render.fps=30
for d in timeline:scene.timeline_markers.new(d['label'],frame=d['start'])
scene.frame_set(0);bpy.context.view_layer.update()
# Configure source viewport and text so controls and animation are discoverable when opened.
text=bpy.data.texts.get('REEXPORT_README');text.write('Timeline: independent full curl for every finger, then eight full hand poses. Play at 30 fps. Empty controls are independently keyframed. Frame0 is bind/rest; export script resets controls and excludes DCC animation. Dot-name sockets. For shader, actor and contact tests see the 008 rig handoff.')
bpy.ops.wm.save_as_mainfile(filepath=str(STAGE/'source/vy_hands.blend'))
(STAGE/'source/deformation-timeline.json').write_text(json.dumps({'fps':30,'frameStart':1,'frameEnd':frame-1,'segments':timeline},indent=2))

# Bake actual DCC evaluated skin positions, including every intermediate frame.
interesting=[i for i,t in enumerate(author['tags']) if t!='legacy']
index_set=set(interesting)
ff=[list(p.vertices) for p in mesh.data.polygons if any(v in index_set for v in p.vertices)]
used=sorted(set(v for f in ff for v in f));lookup={v:i for i,v in enumerate(used)};tri=[]
for f in ff:
    for k in range(1,len(f)-1):tri.append([lookup[f[0]],lookup[f[k]],lookup[f[k+1]]])
baked=[]
for frame in range(1,scene.frame_end+1):
    scene.frame_set(frame);bpy.context.view_layer.update();ev=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());co=np.empty(len(ev.data.vertices)*3,dtype=np.float32);ev.data.vertices.foreach_get('co',co);co=co.reshape(-1,3)
    # Blender Z-up -> exported glTF Y-up.
    baked.append(co[used][:,[0,2,1]]*np.array([1,1,-1]))
np.savez_compressed(STAGE/'evidence/dcc-deformation.npz',positions=np.array(baked,dtype=np.float32),faces=np.array(tri,dtype=np.int32),sourceIds=np.array(used,dtype=np.int32))
print('DCC_BAKE',len(baked),len(used),len(tri))
