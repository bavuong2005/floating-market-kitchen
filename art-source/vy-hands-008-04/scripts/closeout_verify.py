"""Read saved source; correlate every baked frame with final candidate skin. Never save source."""
import bpy, sys, json, math, hashlib
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).parent))
from glb import GLB,sha
S=Path(__file__).resolve().parents[1]
if S.name!='vy-hands-008-04' or (S/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
source=S/'source/vy_hands.blend'; candidate=S/'candidate/ut_vy_hands_v2.glb'
before=sha(source); bpy.ops.wm.open_mainfile(filepath=str(source))
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE'); mesh=bpy.data.objects['MarketCharacter']
author=json.loads((S/'source/authoring.json').read_text()); old=np.load(S/'evidence/dcc-deformation.npz')
ids=old['sourceIds']; positions=old['positions']; faces=old['faces']
g=GLB(candidate); pr=g.doc['meshes'][0]['primitives'][0]; at=pr['attributes']
gid=g.read(at['_TA_SOURCE_ID']).ravel().astype(int); gp=g.read(at['POSITION'])
slots=g.read(at['JOINTS_0']); weights=g.read(at['WEIGHTS_0'],True)
jnodes=g.doc['skins'][0]['joints']; names=[g.doc['nodes'][i]['name'] for i in jnodes]
ibm=g.read(g.doc['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
lookup={int(i):int(np.flatnonzero(gid==i)[0]) for i in ids}; select=np.array([lookup[int(i)] for i in ids])
p=np.column_stack([gp[select],np.ones(len(ids))]); sl=slots[select]; we=weights[select]
C=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]],dtype=float); Ci=np.linalg.inv(C)
def rot(axis,t):
    x,y,z=axis;c=math.cos(t);s=math.sin(t);d=1-c
    return np.array([[c+x*x*d,x*y*d-z*s,x*z*d+y*s],[y*x*d+z*s,c+y*y*d,y*z*d-x*s],[z*x*d-y*s,z*y*d+x*s,c+z*z*d]])
def worlds():
    cache={}
    def world(i):
        if i in cache:return cache[i]
        m=g.matrix(i).copy(); name=g.doc['nodes'][i].get('name','')
        if name in author['joints']:
            finger=name.split('_')[0];side=name[-1];k=int(name.split('_')[1].split('.')[0])
            ob=bpy.data.objects[author['controls'][side][finger]]
            flex=ob[f'curl_{k:02d}']*author['joints'][name]['flexMax']
            spread=ob['spread']*(.9 if finger=='thumb' else .32) if k==1 else 0
            opp=ob.get('opposition',0)*1.35*(1 if side=='L' else -1) if k==1 else 0
            m[:3,:3]=m[:3,:3]@rot([0,1,0],opp)@rot([0,0,1],spread)@rot([1,0,0],flex)
        if i in g.parents:m=world(g.parents[i])@m
        cache[i]=m;return m
    return np.array([world(i)@ibm[k] for k,i in enumerate(jnodes)])
mask=g.read(at['_CHONOI_SKIN']).ravel();sm=np.array([a.value for a in mesh.data.attributes['_CHONOI_SKIN'].data])
assert np.max(abs(mask-sm[gid]))<1e-7
weight_error=0.
for j,name in enumerate(names):
    group=mesh.vertex_groups.get(name); sw=np.zeros(len(mesh.data.vertices))
    if group:
        for v in mesh.data.vertices:
            for x in v.groups:
                if x.group==group.index:sw[v.index]=x.weight
    gw=np.sum(np.where(slots==j,weights,0),axis=1)
    weight_error=max(weight_error,float(np.max(abs(gw-sw[gid]))))
assert weight_error<1e-6
allpos=[];max_bake=max_glb=0.; rows=[]
for frame in range(1,len(positions)+1):
    bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
    ev=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());co=np.empty(len(ev.data.vertices)*3,dtype=np.float32);ev.data.vertices.foreach_get('co',co)
    co=co.reshape(-1,3)[ids][:,[0,2,1]]*np.array([1,1,-1]);co=co.astype(np.float32)
    bake_error=float(np.max(abs(co-positions[frame-1])));max_bake=max(max_bake,bake_error)
    mat=worlds(); out=np.zeros((len(ids),3))
    for k in range(4):out+=np.einsum('nij,nj->ni',mat[sl[:,k]],p)[:,:3]*we[:,k,None]
    err=float(np.max(abs(co-out)));max_glb=max(max_glb,err)
    rows.append({'frame':frame,'savedBakeMaxAbsError':bake_error,'candidateLbsMaxAbsError':err});allpos.append(co)
assert max_bake<1e-6, max_bake
assert max_glb<2e-6,max_glb
assert sha(source)==before
np.savez_compressed(S/'evidence/dcc-deformation-verified.npz',positions=np.array(allpos),faces=faces,sourceIds=ids)
report={'result':'PASS','revision':'007-r2','sourceSha256':before,'assetSha256':sha(candidate),'sidecarSha256':sha(S/'candidate/ut_vy_hands_v2.rig.json'),
 'savedBakeSha256':sha(S/'evidence/dcc-deformation.npz'),'verifiedBakeSha256':sha(S/'evidence/dcc-deformation-verified.npz'),
 'sourceUnmodified':True,'frames':len(rows),'verticesPerFrame':len(ids),'trianglesPerFrame':len(faces),'maxSavedBakeError':max_bake,'maxFinalCandidateLbsError':max_glb,'maxWeightError':weight_error,'maskMatchesSource':True,
 'method':'Fresh evaluation of saved Blender source on all 1180 frames; compare old bake and final GLB LBS driven by actual animated source control values using contract opposition*spread*flex. GLB source IDs match source vertices, all exported weights and mask checked.',
 'blenderVersion':bpy.app.version_string,'blenderExecutable':bpy.app.binary_path,'pythonVersion':sys.version,'rows':rows}
(S/'evidence/source-final-correlation.json').write_text(json.dumps(report,indent=2))
print('CORRELATION_PASS',max_bake,max_glb,weight_error,sha(source))
