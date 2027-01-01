"""DCC retopology recipe. Explicit branching palm/finger loops, fitted to source.
Only hand/wrist/cuff transition changes; original body per-corner data retained.
"""
import bpy,sys,json,math,collections,bmesh
from pathlib import Path
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).parent))
from glb import GLB,sha
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
FINGERS=['little','ring','middle','index','thumb']
legacy=GLB(STAGE/'ta0/copies/runtime.glb');ref=GLB(STAGE/'ta0/copies/reference.glb')
pr=legacy.doc['meshes'][0]['primitives'][0];at=pr['attributes']
oldp=legacy.read(at['POSITION']).astype(float);oldf=legacy.read(pr['indices']).reshape(-1,3)
oldn=legacy.read(at['NORMAL']).astype(float);olduv=legacy.read(at['TEXCOORD_0'],True).astype(float)
oldj=legacy.read(at['JOINTS_0']);oldw=legacy.read(at['WEIGHTS_0'],True)
names=[legacy.doc['nodes'][i]['name'] for i in legacy.doc['skins'][0]['joints']]
rp=ref.doc['meshes'][0]['primitives'][0];rpos=ref.read(rp['attributes']['POSITION']).astype(float)
rpos[:,1]-=rpos[:,1].min();rpos/=rpos[:,1].max();rpos[:,2]-=.031
rf=ref.read(rp['indices']).reshape(-1,3)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.import_scene.gltf(filepath=str(STAGE/'ta0/copies/runtime.glb'),bone_heuristic='BLENDER',merge_vertices=False)
oldmesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');arm.name='Vy_Deform_47'
material=oldmesh.data.materials[0];material.name='market_ut_vy'
atlas=legacy.blob(legacy.doc['images'][0]['bufferView']);(STAGE/'source/ut_vy_atlas.jpg').write_bytes(atlas)
for node in material.node_tree.nodes:
    if node.type=='TEX_IMAGE':
        im=bpy.data.images.load(str(STAGE/'source/ut_vy_atlas.jpg'),check_existing=False)
        node.image=im;im.pack();im.filepath='//ut_vy_atlas.jpg'
original_bvh=BVHTree.FromPolygons([Vector(p) for p in oldp],oldf.tolist(),all_triangles=True)
ref_bvhs={}
for side,sign in [('L',1),('R',-1)]:
    select=(rpos[:,0]*sign>.16)&(rpos[:,1]<.43)&(rpos[:,1]>.21)
    ff=rf[select[rf].all(1)];used=np.unique(ff);mapping=np.full(len(rpos),-1);mapping[used]=np.arange(len(used))
    ref_bvhs[side]=BVHTree.FromPolygons([Vector(p) for p in rpos[used]],mapping[ff].tolist(),all_triangles=True)
verts=[];faces=[];uvs=[];weights=[];masks=[];tags=[];old_ids=[]
def addv(p,w,mask,tag,oldid=-1):
    verts.append(np.array(p,dtype=float));weights.append(dict(w));masks.append(float(mask));tags.append(tag);old_ids.append(oldid)
    return len(verts)-1
# Restrict projections to intact diffuse swatches in the original 1536 atlas.
# All non-seam corners in a chart share a projection. The folded hem gets
# its own strip, so the sleeve never interpolates across painted skin.
def addface(ids,oldtri=None):
    faces.append(list(ids))
    if oldtri is not None:uvs.append(olduv[oldtri].tolist());return
    skin=min(masks[i] for i in ids)>.99
    rolled=any(tags[i].startswith('hem') for i in ids)
    chart=[100,1216] if skin else ([586,1325] if rolled else [264,514])
    q=np.array([verts[i] for i in ids]);u=q[:,2]+.008
    v=(abs(q[:,0])-.242-q[:,1]+.35)/2**.5;h=(abs(q[:,0])-.242+q[:,1]-.35)/2**.5
    coords=np.stack([u+.13*h,.042-v+.17*h if skin else -.044-v+.05*h],axis=1)
    uvs.append(((chart+coords*(219 if skin else 245))/1536.).tolist())
position_ids={};orig_to_new={}
for i,p in enumerate(oldp):
    key=tuple(np.round(p,7))
    if key not in position_ids:
        w={names[int(j)]:float(v) for j,v in zip(oldj[i],oldw[i]) if v>0}
        position_ids[key]=addv(p,w,0,'legacy',i)
    orig_to_new[i]=position_ids[key]
cut=(((abs(oldp[:,0])-.242)-(oldp[:,1]-.350))/2**.5>-.045)&(abs(oldp[:,0])>.16)
kept=0
for tri in oldf:
    if cut[tri].any():continue
    addface([orig_to_new[int(i)] for i in tri],tri);kept+=1
counts=collections.Counter(tuple(sorted((a,b))) for f in faces for a,b in zip(f,f[1:]+f[:1]))
neighbors=collections.defaultdict(list)
for (a,b),count in counts.items():
    if count==1:neighbors[a].append(b);neighbors[b].append(a)
assert all(len(x)==2 for x in neighbors.values()),'Unexpected boundary topology'
loops=[];unvisited=set(neighbors)
while unvisited:
    first=min(unvisited);loop=[first];prev=None;cur=first
    while True:
        unvisited.discard(cur);nxt=next(n for n in neighbors[cur] if n!=prev)
        if nxt==first:break
        loop.append(nxt);prev,cur=cur,nxt
    loops.append(loop)
cut_loops=[l for l in loops if abs(np.mean([verts[i][0] for i in l]))>.16 and .32<np.mean([verts[i][1] for i in l])<.45]
assert len(cut_loops)==4,[(len(l),np.mean([verts[i] for i in l],0).tolist()) for l in loops]
# Baseline cuff has an inner remnant shell as well as the external sleeve loop.
# Close the small inner cut locally; leave pre-existing remote foot/hat boundaries alone.
for sign,suffix in [(1,'R'),(-1,'L')]:
    side_loops=[l for l in cut_loops if np.mean([verts[i][0] for i in l])*sign>0]
    small=min(side_loops,key=len);mid=addv(np.mean([verts[i] for i in small],0),{'Forearm'+suffix:1},0,'inner-cuff-cap')
    for a,b in zip(small,small[1:]+small[:1]):addface([mid,a,b])
joint_defs={};hand_frames={};finger_mesh={};tips={};boundaries={}
def unit(v):return np.array(v,dtype=float)/np.linalg.norm(v)
def join(a,b,loop=True):
    # Minimum-cost ordered zipper. Match the *traversal*, including old
    # concavities, while favouring short edges over uniform index ratios.
    if loop:
        k=int(np.argmin([np.linalg.norm(verts[a[0]]-verts[i]) for i in b]));b=b[k:]+b[:k]
        a=a+[a[0]]; b=b+[b[0]]
    na,nb=len(a),len(b);cost=np.full((na,nb),np.inf);cost[0,0]=0;prev={}
    for i in range(na):
        for j in range(nb):
            if not i and not j:continue
            e=np.linalg.norm(verts[a[i]]-verts[b[j]])**2
            for ii,jj in ((i-1,j),(i,j-1)):
                if min(ii,jj)<0:continue
                tri=[a[ii],a[i],b[j]] if ii!=i else [a[i],b[j],b[jj]]
                if len(set(tri))<3:continue
                A,B,C=(verts[v] for v in tri);area=np.linalg.norm(np.cross(B-A,C-A))
                penalty=1.e-8*(e/max(1e-10,area))**2
                val=cost[ii,jj]+e+penalty
                if val<cost[i,j]:cost[i,j]=val;prev[i,j]=(ii,jj,tri)
    i=na-1;j=nb-1
    while i or j:
        i,j,tri=prev[i,j];addface(tri)

cuffWeights={}
for side,sign in [('L',1),('R',-1)]:
    suffix='R' if side=='L' else 'L';wrist=legacy.matrix(legacy.names['Hand'+suffix],True)[:3,3]
    U=np.array([0,0,1.]);D=np.array([sign,-1,0])/2**.5;N=np.array([sign,1,0])/2**.5;B=np.stack([U,D,N],axis=1)
    hand_frames[side]={'wrist':wrist.tolist(),'basisColumns':B.T.tolist(),'palmarNormal':(-N).tolist()}
    to_world=lambda q:wrist+B@np.array(q)*.001
    to_local=lambda p:1000*B.T@(np.array(p)-wrist)
    # Authored in millimetres in the reference wrist frame. The central digits
    # are a little longer. Their roots form a shallow transverse metacarpal arch.
    layout={
        'little':([-39.5,35.,-6.6],[-43.,73.,-8.],7.5),
        'ring':([-21.8,39.,-6.],[-24.1,82.,-6.6],8.45),
        'middle':([-2.3,41.,-5.],[-2.3,87.,-5.3],8.85),
        'index':([17.,39.,-6.],[20.8,81.,-6.5],8.6),
        'thumb':([30.,10.,-17.],[54.,39.,-30.],9.35)}
    bases={};finger_mesh[side]={};tips[side]={};wristname='Hand'+suffix
    for finger,(start,end,radius) in layout.items():
        c0,c1=np.array(start),np.array(end);direction=unit(c1-c0);length=np.linalg.norm(c1-c0)
        palmar=np.array([0,0,-1.]);palmar=unit(palmar-direction*(palmar@direction));across=unit(np.cross(direction,palmar))
        worldY=B@direction;worldZ=B@palmar;worldX=unit(np.cross(worldY,worldZ));worldR=np.stack([worldX,worldY,worldZ],axis=1)
        thumb=finger=='thumb'
        chain=[f'{finger}_{k:02d}.{side}' for k in range(1,4)]
        pivots=[0,.413,.735,1.]
        for k,(name,t) in enumerate(zip(chain,pivots)):
            joint_defs[name]={'worldPosition':to_world(c0+(c1-c0)*t).tolist(),'worldRotationColumns':worldR.T.tolist(),
                'parent':chain[k-1] if k else wristname,
                'flexMax':([{'middle':1.252,'little':1.235}.get(finger,1.27),1.503 if finger=='middle' else 1.525,{'index':1.275,'little':1.32,'middle':.992}.get(finger,1.07)] if not thumb else [.83,1.01,.87])[k],
                'length':float(length*(pivots[k+1]-t)*.001)}
        rings=[];all_indices=[]
        # A blended root, a proximal rigid span and independently supported
        # knuckles. Distal loops taper into the round, fully distal surface pad.
        for k,(t,count,taper) in enumerate([(0,8,1.0),(.23,8,.978),(.416,8,1.02),(.558,6,.89),(.732,6,.88),(.855,6,.811),(.953,6,.50)]):
            center=c0+(c1-c0)*t
            if k==0:w={wristname:.53,chain[0]:.47} if not thumb else {wristname:.24,chain[0]:.76}
            elif k==1:w={chain[0]:1.}
            elif k==2:w={chain[0]:.52,chain[1]:.48}
            elif k==3:w={chain[1]:1.}
            elif k==4:w={chain[1]:.51,chain[2]:.49}
            else:w={chain[2]:1.}
            ring=[]
            for j in range(count):
                angle=(j-count//4)*math.tau/count+math.pi/2
                radial=across*math.cos(angle)+palmar*math.sin(angle)*(.93 if k<4 else .89)
                # A longer dorsal arc and a shorter palmar arc keep opposing
                # crease rings on their own side of each hinge at full flex.
                shift=([0,-.034,0,.037,0,.022,0][k] if k in (1,3,5) else 0.)*length
                point=center+radius*taper*radial+direction*shift*max(0,math.sin(angle))
                idx=addv(to_world(point),w,1,f'{finger}.{side}');ring.append(idx);all_indices.append(idx)
            if rings:join(rings[-1],ring)
            rings.append(ring)
        end=addv(to_world(c1),{chain[2]:1},1,f'{finger}.{side}');all_indices.append(end)
        for a,b in zip(rings[-1],rings[-1][1:]+rings[-1][:1]):addface([a,b,end])
        pad=rings[-1][1]
        bases[finger]=rings[0];finger_mesh[side][finger]=all_indices;tips[side][finger]={'vertex':pad,'position':verts[pad].tolist()}
    oldloop=max((l for l in cut_loops if np.mean([verts[i][0] for i in l])*sign>0),key=len)
    # Isolate the newly stitched border only. In the legacy mesh a few
    # sleeve vertices receive roughly 16% influence from the pelvis/trunk.
    # Rotating the wrist then drags a spike into the inner cloth shell.
    for i in oldloop:
        w=weights[i];leak=w.get('Body',0)+w.get('Hips',0)
        if not leak:continue
        assert w.get('Forearm'+suffix,0)>.46
        cuffWeights[i]={'side':side,'old':dict(w)}
        w.pop('Hips',None);w.pop('Body',None);w['Forearm'+suffix]+=leak
        cuffWeights[i]['new']=dict(w)
    local=np.array([to_local(verts[i]) for i in oldloop]);cross=np.column_stack([local[:,0],-local[:,2]])
    if sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(cross,np.roll(cross,-1,axis=0)))<0:oldloop=oldloop[::-1]
    start=max(range(len(oldloop)),key=lambda k:to_local(verts[oldloop[k]])[0]);oldloop=oldloop[start:]+oldloop[:start]
    def band(count,cu,v,cw,rx,rw,flex,tag,mask):
        row=[]
        for j in range(count):
            angle=j*math.tau/count;point=[cu+rx*math.cos(angle),v,cw-rw*math.sin(angle)]
            row.append(addv(to_world(point),{'Forearm'+suffix:1-flex,wristname:flex},mask,tag+'.'+side))
        return row
    # The original 03 ray picked up the inner cloth shell. Use the measured
    # outside ellipse and roll it round into a narrow, intentional hem instead.
    cuff=band(14,-7,-33,-13.2,42.4,43,.04,'cuff',0)
    lip=band(14,-7,-23,-12.4,40,40,.135,'cuff',0)
    inner=band(12,-7,-20.5,-11,29.2,21,.39,'hem',1)
    wrist_ring=band(12,-7,-8.5,-9.2,29.3,17.3,.72,'wrist',1)
    for a,b in [(oldloop,cuff),(cuff,lip),(lip,inner),(inner,wrist_ring)]:join(a,b)
    # Five transverse palm bands terminate in the two arcs of the thumb web.
    # Only the edge rails are shared. No triangle fan converges in the palm.
    rail=[]
    for dorsal in (False,True):
        edge=1 if dorsal else -1
        source=[wrist_ring[(6+edge*j)%12] for j in range(7)]
        arc=[bases['thumb'][(4+edge*j)%8] for j in range(5)]
        for k,(n,low,v,depth) in enumerate([(7,-38.6,.3,16.4),(7,-41.7,7.4,15.5),(8,-44.4,14.4,14.1),(9,-46.5,21.6,13.0),(11,-47.8,28.4,12.0)]):
            tip=to_local(verts[arc[k]]);row=[]
            if not dorsal:rail.append(addv(to_world([low,v,-8.3]),{wristname:1},1,'palm.'+side))
            row.append(rail[k]);hi=[21.,25.5,27.8,26.8,21.8][k]
            for j in range(1,n-1):
                t=.5-.5*math.cos(math.pi*j/(n-1));u=low+(hi-low)*t
                v1=v+(.85+3.4*k/4)*math.sin(math.pi*t)
                q=np.array([u,v1,-8.+(1.9*k/4)+edge*depth*(math.sin(math.pi*t)**.47)])
                # The thumb web shares the two edge vertices but is hollowed
                # on its dorsal face. The thenar pad rounds into its lower edge.
                m=t**6
                # Approach the root along the thumb's axis rather than across
                # its oblique section. Offset the inner fan out of the crease.
                guide=tip+np.array([-8.3,-5.2,edge*2.6+2.8])
                if k==4:
                    # Keep the first dorsal interosseous full under the index.
                    guide=np.array([17.2,17.8,-11.+edge*5.2]);m=t**10
                    q[2]-=5.2*math.exp(-((t-.78)/.12)**2) if not dorsal else 0.
                q=q*(1-m)+m*guide
                if not dorsal:q[2]-=1.1*math.exp(-((u-13)/12)**2-((v-11)/14)**2)+3.35*math.exp(-((u+38)/5.)**2-((v-23)/7)**2)
                a=.48*t**4 if k!=4 else .23*t**6
                # Keep negligible influences below the exporter threshold out of the source too.
                if a<.0001:a=0.
                row.append(addv(to_world(q),{wristname:1-a,'thumb_01.'+side:a},1,'palm.'+side))
            row.append(arc[k]);join(source,row,False);source=row
        distal=[]
        for finger in ('little','ring','middle','index'):
            distal.extend([bases[finger][(-edge*j)%8] for j in range(5)])
        join(source,distal,False)
    boundaries[side]={'legacyLoopVertexCount':len(oldloop),'oldBoundary':oldloop,'newWristRing':wrist_ring,'cuffRing':cuff}

# Finish and author Blender mesh, loops, custom normals, skin and independent controls.
used=sorted(set(i for face in faces for i in face));remap={i:j for j,i in enumerate(used)}
verts=[verts[i] for i in used];weights=[weights[i] for i in used];masks=[masks[i] for i in used];tags=[tags[i] for i in used];old_ids=[old_ids[i] for i in used]
faces=[[remap[i] for i in face] for face in faces]
for side in tips:
    for f in tips[side]:tips[side][f]['vertex']=remap[tips[side][f]['vertex']]
for side in finger_mesh:
    for f in finger_mesh[side]:finger_mesh[side][f]=[remap[i] for i in finger_mesh[side][f]]
for side in boundaries:
    for key in ['oldBoundary','newWristRing','cuffRing']:boundaries[side][key]=[remap[i] for i in boundaries[side][key]]
meshdata=bpy.data.meshes.new('Vy_Local_Hand_Retopology')
meshdata.from_pydata([tuple(C.to_3x3()@Vector(p)) for p in verts],[],faces);meshdata.update()
mesh=bpy.data.objects.new('MarketCharacter_new',meshdata);bpy.context.collection.objects.link(mesh);meshdata.materials.append(material)
uv=meshdata.uv_layers.new(name='UVMap')
for poly,values in zip(meshdata.polygons,uvs):
    for loop,value in zip(poly.loop_indices,values):uv.data[loop].uv=(value[0],1-value[1])
for poly in meshdata.polygons:poly.use_smooth=True
bm=bmesh.new();bm.from_mesh(meshdata);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(meshdata);bm.free();meshdata.update()
body_normal_candidates=collections.defaultdict(list)
for i,p in enumerate(oldp):body_normal_candidates[tuple(np.round(p,7))].append(i)
custom=[]
for loop in meshdata.loops:
    idx=loop.vertex_index;bu=meshdata.uv_layers[0].data[loop.index].uv
    key=tuple(np.round(verts[idx],7));candidate=body_normal_candidates.get(key,[])
    if candidate and tags[idx]=='legacy':
        best=min(candidate,key=lambda i:np.linalg.norm(olduv[i]-[bu.x,1-bu.y]));custom.append(tuple(C.to_3x3()@Vector(oldn[best])))
    else:custom.append(tuple(meshdata.vertices[idx].normal))
meshdata.normals_split_custom_set(custom)
for name in names:
    if name not in ['FingersL','TipsL','FingersR','TipsR']:mesh.vertex_groups.new(name=name)
for name in joint_defs:mesh.vertex_groups.new(name=name)
for i,w in enumerate(weights):
    for name,value in w.items():
        if value>1e-8:mesh.vertex_groups[name].add([i],value,'REPLACE')
mask=meshdata.attributes.new('_CHONOI_SKIN','FLOAT','POINT');mask.data.foreach_set('value',masks)
ids=meshdata.attributes.new('_TA_SOURCE_ID','FLOAT','POINT');ids.data.foreach_set('value',np.arange(len(verts),dtype=np.float32))
mesh.parent=arm;mod=mesh.modifiers.new('47 deform skin','ARMATURE');mod.object=arm;mod.use_deform_preserve_volume=False
bpy.data.objects.remove(oldmesh,do_unlink=True);mesh.name='MarketCharacter'
bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for name in ['TipsL','TipsR','FingersL','FingersR']:arm.data.edit_bones.remove(arm.data.edit_bones[name])
for name,d in joint_defs.items():
    bone=arm.data.edit_bones.new(name);mat=Matrix(np.array(d['worldRotationColumns']).T.tolist()).to_4x4();mat.translation=Vector(d['worldPosition'])
    world=C@mat;bone.parent=arm.data.edit_bones[d['parent']];bone.use_connect=False
    bone.head=world.translation;bone.tail=bone.head+world.to_3x3().col[1]*d['length'];bone.align_roll(world.to_3x3().col[2])
bpy.ops.object.mode_set(mode='OBJECT');arm.show_in_front=True
controls={}
for side in ['L','R']:
    controls[side]={}
    for finger in FINGERS:
        ob=bpy.data.objects.new(f'CTRL_{finger}.{side}',None);bpy.context.collection.objects.link(ob);ob.empty_display_type='SPHERE';ob.empty_display_size=.004
        ob.location=C.to_3x3()@Vector(joint_defs[f'{finger}_01.{side}']['worldPosition']);ob.hide_render=True;controls[side][finger]=ob.name
        for j in range(1,4):
            prop=f'curl_{j:02d}';ob[prop]=0.;ob.id_properties_ui(prop).update(min=0.,max=1.,description=f'Independent {finger} joint {j} curl')
            pb=arm.pose.bones[f'{finger}_{j:02d}.{side}'];pb.rotation_mode='XZY'
            driver=pb.driver_add('rotation_euler',0).driver;var=driver.variables.new();var.name='curl';var.targets[0].id=ob;var.targets[0].data_path=f'["{prop}"]'
            driver.expression=f'curl*{joint_defs[pb.name]["flexMax"]}'
        ob['spread']=0.;ob.id_properties_ui('spread').update(min=-1.,max=1.)
        pb=arm.pose.bones[f'{finger}_01.{side}'];driver=pb.driver_add('rotation_euler',2).driver
        var=driver.variables.new();var.name='spread';var.targets[0].id=ob;var.targets[0].data_path='["spread"]';driver.expression='spread*'+str(.9 if finger=='thumb' else .32)
        if finger=='thumb':
            ob['opposition']=0.;ob.id_properties_ui('opposition').update(min=0.,max=1.)
            driver=pb.driver_add('rotation_euler',1).driver;var=driver.variables.new();var.name='opp';var.targets[0].id=ob;var.targets[0].data_path='["opposition"]';driver.expression='opp*'+str(1.35 if side=='L' else -1.35)
metadata={'revision':'007-r2','joints':joint_defs,'handFrames':hand_frames,'tips':tips,'fingerMeshSourceIndices':finger_mesh,
    'controls':controls,'boundaries':boundaries,'retainedLegacyTriangles':kept,'removedLegacyTriangles':len(oldf)-kept,
    'sourceVertexCount':len(verts),'sourceTriangles':sum(len(f)-2 for f in faces),'tags':tags,'originalVertexIds':old_ids,
    'topologyRecipe':'Measured reference arch, continuous transverse thenar bands, 8/6 section knuckles and pads, ordered cuff zipper plus double rolled hem. Original atlas charts.',
    'cuffWeights':{remap[k]:v for k,v in cuffWeights.items()},'cutScope':'Topology distal to -45 mm. Transfer stray Body and Hips weights to Forearm on the stitched border only. All retained positions/UV/normals unchanged.'}
(STAGE/'source/authoring.json').write_text(json.dumps(metadata,indent=2))
text=bpy.data.texts.new('REEXPORT_README');text.write('007-r2. Select CTRL_<finger>.L/R and edit independent curl_01/02/03, spread, thumb opposition Custom Properties. Export using scripts/export_candidate.py. All controls zero = bind/rest. Do not apply armature modifier. See export.md.')
mesh['rig_revision']='007-r2';arm['body_profile']='vy-legacy-body-1'
bpy.context.view_layer.update();bpy.ops.object.select_all(action='DESELECT');mesh.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=arm
bpy.ops.wm.save_as_mainfile(filepath=str(STAGE/'source/vy_hands.blend'))
print('SOURCE_STATS',json.dumps({k:metadata[k] for k in ['sourceVertexCount','sourceTriangles','removedLegacyTriangles','retainedLegacyTriangles']}))
