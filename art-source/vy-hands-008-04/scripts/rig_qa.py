from pathlib import Path
import json,sys,math,collections
import numpy as np
sys.path.insert(0,str(Path(__file__).parent))
from glb import GLB,sha,body_compare
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
AUTHOR=json.loads((STAGE/'source/authoring.json').read_text())
FINGERS=['thumb','index','middle','ring','little']
g=GLB(STAGE/'candidate/ut_vy_hands_v2.glb')
pr=g.doc['meshes'][0]['primitives'][0];attr=pr['attributes']
pos=g.read(attr['POSITION']);norm=g.read(attr['NORMAL']);faces=g.read(pr['indices']).reshape(-1,3)
ids=g.read(attr['_TA_SOURCE_ID']).ravel().astype(int)
joints=g.doc['skins'][0]['joints'];jointnames=[g.doc['nodes'][i]['name'] for i in joints]
ji=g.read(attr['JOINTS_0']);wei=g.read(attr['WEIGHTS_0'],True)
ibm=g.read(g.doc['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
def rot(axis,rad):
    a=np.array(axis);x,y,z=a;c=math.cos(rad);s=math.sin(rad);C=1-c
    return np.array([[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]])
def value(curl=(0,0,0),spread=0,opposition=0):
    return [dict(curl=float(curl[0]),spread=float(spread),**({'opposition':float(opposition)})),{'curl':float(curl[1])},{'curl':float(curl[2])}]
def empty():return {s:{f:value() for f in FINGERS} for s in ['L','R']}
def delta(name,controls):
    finger=name.split('_')[0];side=name[-1];k=int(name.split('_')[1].split('.')[0])-1
    d=controls[side][finger][k];mx=AUTHOR['joints'][name]['flexMax'];flex=d['curl']*mx
    spread=d.get('spread',0)*(.9 if finger=='thumb' else .32)
    opp=d.get('opposition',0)*1.35*(1 if side=='L' else -1)
    return rot([0,1,0],opp)@rot([0,0,1],spread)@rot([1,0,0],flex)
def worlds(controls):
    cache={}
    def world(i):
        if i in cache:return cache[i]
        m=g.matrix(i).copy();name=g.doc['nodes'][i].get('name')
        if name in AUTHOR['joints']:m[:3,:3]=m[:3,:3]@delta(name,controls)
        if i in g.parents:m=world(g.parents[i])@m
        cache[i]=m;return m
    for i in joints:world(i)
    return cache
def pad(side,finger,controls):
    v=AUTHOR['tips'][side][finger]['vertex'];idx=int(np.flatnonzero(ids==v)[0]);p=np.r_[pos[idx],1]
    # Pad lies exclusively in distal joint, not merely a bone endpoint.
    chain=[g.names[f'{finger}_{k:02d}.{side}'] for k in range(1,4)]
    hand=g.names['Hand'+('R' if side=='L' else 'L')];m=g.matrix(hand,True)
    for i in chain:
        local=g.matrix(i).copy();local[:3,:3]=local[:3,:3]@delta(g.doc['nodes'][i]['name'],controls);m=m@local
    slot=joints.index(chain[-1]);q=m@ibm[slot]
    return (q@p)[:3],q[:3,:3]@norm[idx]
def skin(controls):
    w=worlds(controls);m=np.array([w[i]@ibm[k] for k,i in enumerate(joints)])
    hom=np.column_stack([pos,np.ones(len(pos))]);out=np.zeros((len(pos),3))
    for k in range(4):out+=np.einsum('nij,nj->ni',m[ji[:,k]],hom)[:,:3]*wei[:,k,None]
    return out
poses={};optim=[]
pinch=[1.,.046343,0.,.404181,1.,.753249,.376988,.693307,-.86]
for name in ['relaxed','open_wave','fist','pinch','point','tray_support','spoon_grip','swim_open']:
    book=empty()
    for side in ['L','R']:
        for i,finger in enumerate(FINGERS):
            thumb=i==0
            if name=='relaxed':u=[.06,.08,.04,0,.1] if thumb else [.05+.014*i,.067+.017*i,.063+.008*i,0,0]
            elif name in ('open_wave','swim_open'):u=[0.,0.,0.,[.06,.18,0,-.11,-.22][i],0]
            elif name=='fist':u=[.69,.675,.50,0,.557] if thumb else [1.,1.,1.,0,0]
            elif name=='pinch':u=pinch[:5] if thumb else pinch[5:]+[0] if i==1 else [.66,.81,.60,[0,0,-.29,-.32,-.33][i],0.]
            elif name=='point':u=[1.,.87,.45,.15,.77] if thumb else [0,.02,.015,.1,0] if i==1 else [1,1,1,0,0]
            elif name=='tray_support':u=[0,0,0,-.6,.7] if thumb else [[0],[.158,.078,.02,0,0],[.10,.07,.02,0,0],[.139,.077,.02,0,0],[.245,.086,.025,0,0]][i]
            elif name=='spoon_grip':u=[[.82210,.80074,.42062,.754,.7338],[.68916,.684,.47682,0,0],
                [.762,.836,.55712,0,0],[.70176,.76,.33212,0,0],[.69528,.84037,.57252,0,0]][i]
            v=value(u[:3],u[3]*(1 if side=='L' else -1),u[4])
            if not thumb:v[0].pop('opposition',None)
            book[side][finger]=v
    poses[name]=book
for side in ['L','R']:
    a,an=pad(side,'thumb',poses['pinch']);b,bn=pad(side,'index',poses['pinch'])
    optim.append({'side':side,'controls':poses['pinch'][side],'padGap':float(np.linalg.norm(a-b)),'padNormalDot':float(an@bn/(np.linalg.norm(an)*np.linalg.norm(bn))),
        'thumbOpposition':pinch[4],'wristRotated':False})
(STAGE/'source/hand-poses.json').write_text(json.dumps(poses,indent=2))

baseline=skin(empty());independence=[]
for side in ['L','R']:
    for finger in FINGERS:
        c=empty();c[side][finger]=value((.8,.8,.8),opposition=.65 if finger=='thumb' else 0)
        if finger!='thumb':c[side][finger][0].pop('opposition',None)
        transformed=skin(c);padvertex=AUTHOR['tips'][side][finger]['vertex'];sel=int(np.flatnonzero(ids==padvertex)[0])
        other=[int(np.flatnonzero(ids==AUTHOR['tips'][s][f]['vertex'])[0]) for s in ['L','R'] for f in FINGERS if (s,f)!=(side,finger)]
        displacement=np.linalg.norm(transformed-baseline,axis=1)
        independence.append({'side':side,'finger':finger,'selectedPadDisplacement':float(displacement[sel]),
            'maxUnselectedPadDisplacement':float(displacement[other].max()),'pass':bool(displacement[other].max()<=.001 and displacement[sel]>.003)})
mask=g.read(attr['_CHONOI_SKIN']).ravel()
_,groups,counts=np.unique(np.round(pos,6),axis=0,return_inverse=True,return_counts=True)
order=np.argsort(groups);starts=np.r_[0,np.cumsum(counts)];seams=[]
for name,pose in poses.items():
    deformed=skin(pose);maximum=0.
    for group in np.flatnonzero(counts>1):
        rows=deformed[order[starts[group]:starts[group+1]]];maximum=max(maximum,float(np.max(np.linalg.norm(rows-rows[0],axis=1))))
    seams.append({'pose':name,'maxCoincidentRestVertexSeparation':maximum,'pass':maximum<1e-5})
fullweights=np.zeros((len(pos),47))
for k in range(4):fullweights[np.arange(len(pos)),ji[:,k]]+=wei[:,k]
binderr=max(float(np.max(abs(g.matrix(n,True)@ibm[k]-np.eye(4)))) for k,n in enumerate(joints))
report={'revision':'007-r2','assetSha256':sha(g.path),'triangles':len(faces),'vertices':len(pos),'bytes':g.path.stat().st_size,
    'deformJoints':len(joints),'usedJoints':int((fullweights.max(0)>0).sum()),'maxInfluences':int((wei>0).sum(1).max()),
    'maxWeightSumError':float(abs(wei.sum(1)-1).max()),'bodyRest':body_compare(GLB(STAGE/'ta0/copies/runtime.glb'),g),
    'maxFullMatrixBindError':binderr,'mask':{'min':float(mask.min()),'max':float(mask.max()),'oneVertices':int((mask==1).sum()),'zeroVertices':int((mask==0).sum())},
    'pinch':optim,'independence':independence,'seams':seams,
    'visualContactCollisionVolume':'NOT AUTOMATICALLY CERTIFIED; inspect full DCC deformation video and shaded views',
    'runtimeIntegration':'NOT RUN','performance':'NOT RUN'}
(STAGE/'evidence/rig-qa.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:v for k,v in report.items() if k not in ['bodyRest','seams']},indent=2))
