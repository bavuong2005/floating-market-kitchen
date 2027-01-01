from pathlib import Path
import sys,json,math,io,hashlib,collections
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).parent))
from glb import GLB,sha,body_compare
S=Path(__file__).resolve().parents[1]
if S.name!='vy-hands-008-04' or (S/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
g=GLB(S/'candidate/ut_vy_hands_v2.glb');old=GLB(S/'ta0/copies/runtime.glb');second=GLB(S/'evidence/second-export.glb')
author=json.loads((S/'source/authoring.json').read_text());poses=json.loads((S/'source/hand-poses.json').read_text());qa=json.loads((S/'evidence/rig-qa.json').read_text())
p=g.doc['meshes'][0]['primitives'][0];attrs=p['attributes'];pos=g.read(attrs['POSITION']);uv=g.read(attrs['TEXCOORD_0'],True);normal=g.read(attrs['NORMAL']);faces=g.read(p['indices']).reshape(-1,3)
ids=g.read(attrs['_TA_SOURCE_ID']).ravel().astype(int);joint_nodes=g.doc['skins'][0]['joints'];names=[g.doc['nodes'][i]['name'] for i in joint_nodes]
weights=g.read(attrs['WEIGHTS_0'],True);indices=g.read(attrs['JOINTS_0']);mask=g.read(attrs['_CHONOI_SKIN']).ravel()
FINGERS=['thumb','index','middle','ring','little']
def trs(n):
    q=np.array(n.get('rotation',[0,0,0,1]),dtype=float);q/=np.linalg.norm(q)
    return {'translation':n.get('translation',[0,0,0]),'rotation':q.tolist(),'scale':n.get('scale',[1,1,1])}
joints={}
for i in joint_nodes:
    n=g.doc['nodes'][i];name=n['name'];parent=g.doc['nodes'][g.parents[i]]['name'] if i in g.parents else None
    data={'sourceNodeIndex':i,'parent':parent,'rest':trs(n)}
    if name in author['joints']:
        d=author['joints'][name];data.update(flexAxis=[1,0,0],flexRangeRad=[0,d['flexMax']])
        if '_01.' in name:
            data.update(spreadAxis=[0,0,1],spreadRangeRad=[-.9,.9] if name.startswith('thumb') else [-.32,.32])
            if name.startswith('thumb'):data.update(oppositionAxis=[0,1 if name.endswith('.L') else -1,0],oppositionRangeRad=[0,1.35])
    joints[name]=data
hands={};sockets={};landmarks={}
for side,legacy in [('L','R'),('R','L')]:
    hands[side]={'upperArm':'Arm'+legacy,'forearm':'Forearm'+legacy,'wrist':'Hand'+legacy,'fingers':{f:[f'{f}_{j:02d}.{side}' for j in range(1,4)] for f in FINGERS}}
    landmarks[side]={}
    for f in FINGERS:
        source_id=author['tips'][side][f]['vertex'];choices=set(np.flatnonzero(ids==source_id).tolist())
        tri=next(i for i,face in enumerate(faces) if any(int(v) in choices for v in face));corner=next(j for j,v in enumerate(faces[tri]) if int(v) in choices);bc=[0,0,0];bc[corner]=1
        landmarks[side][f]={'primitive':0,'triangle':tri,'barycentric':bc,'sourceVertexId':source_id,'description':'Palmar pad surface vertex on distal ring, not bone endpoint'}
expected=[f'{k}.{s}' for s in ['L','R'] for k in ['palm','grip','support','sole']]+[f'tip.{f}.{s}' for s in ['L','R'] for f in FINGERS]+['lips','portrait','ornament','tank']
for name in expected:
    i=g.names[name];parent=g.doc['nodes'][g.parents[i]]['name'];sockets[name]={'node':name,'sourceNodeIndex':i,'parent':parent,**trs(g.doc['nodes'][i])}
image=g.blob(g.doc['images'][0]['bufferView']);jpeg=Image.open(io.BytesIO(image))
budgets={'bytes':g.path.stat().st_size,'triangles':len(faces),'vertices':len(pos),'deformJoints':len(joint_nodes),'joints':len(joint_nodes),
    'maxInfluences':int((weights>0).sum(1).max()),'meshes':len(g.doc['meshes']),'primitives':sum(len(m['primitives']) for m in g.doc['meshes']),
    'skins':len(g.doc['skins']),'materials':len(g.doc['materials']),'textures':len(g.doc['textures']),'images':len(g.doc['images']),
    'atlasMime':'image/jpeg','atlasWidth':jpeg.width,'atlasHeight':jpeg.height,'clips':len(g.doc.get('animations',[])),
    'morphTargets':sum(len(pr.get('targets',[])) for m in g.doc['meshes'] for pr in m['primitives'])}
dimensions={'restHeight':1,'measuredRestHeight':float(np.ptp(pos[:,1])),'bounds':{'min':pos.min(0).tolist(),'max':pos.max(0).tolist()},
    'hipsHeight':float(g.matrix(g.names['Hips'],True)[1,3]),'thighLength':float(np.linalg.norm(g.matrix(g.names['ShinR'])[:3,3])),
    'shinLength':float(np.linalg.norm(g.matrix(g.names['FootR'])[:3,3])),'soleReference':{s:g.matrix(g.names['sole.'+s],True)[:3,3].tolist() for s in ['L','R']}}
face={'calibrationSource':'Preserved legacy market_ut_vy FEATURES in character-face.js; unchanged head geometry/UV/atlas, not newly tuned lighting',
    'eyeCenterX':.072,'eyeCenterY':.697,'eyeRadiusX':.058,'eyeRadiusY':.042,'lipCenterY':.614,'lipHalfWidth':.028,'eyelidTone':0xedba9e,'lipDepth':.138,
    'lips':[0,.614,.138],'bounds':{'min':[-.14,.54,.03],'max':[.14,.82,.17]},'boundsKind':'legacy shader calibration region, not a newly measured anatomical crop'}
metadata={'contract':'cho-noi-character-rig','schema':2,'revision':'007-r2','asset':{'character':'ut_vy','file':'ut_vy_hands_v2.glb','sha256':sha(g.path)},
    'capabilities':['anatomical_hands','per_finger_3j','thumb_opposition','rest_delta','explicit_skin_mask','contact_sockets','procedural_body'],
    'coordinateSystem':{'up':'+Y','forward':'+Z','anatomicalLeft':'+X','unitMeters':1,'restHeight':1},'bodyProfile':'vy-legacy-body-1',
    'joints':joints,'hands':hands,'sockets':sockets,'deformationLandmarks':landmarks,'dimensions':dimensions,'face':face,'handPoses':poses,
    'handPoseEncoding':'pose[anatomicalSide][finger] = three joint control objects; curl normalized[0,1], root spread[-1,1], thumb root opposition[0,1]; axes/ranges in joints; qDelta=opposition*spread*flex',
    'animation':{'mode':'procedural','clips':[],'clipMap':{}},'mask':{'attribute':'_CHONOI_SKIN','component':'SCALAR','meaning':'exposed-hand-skin'},'budgets':budgets,
    'provenance':{'baselineFingerprint':'760004d928882d426c7b124e58306258d3c11c2e06605a9451f51576e64eea71',
        'distributionSha256':'43693a7851a3f351c70830409877d458bb57009a6c69e3d938c7ad08e944f49a',
        'sourceInputSha256':sha(S/'ta0/copies/reference.glb'),'runtimeInputSha256':sha(S/'ta0/copies/runtime.glb'),
        'dcc':'Blender 4.5.17 LTS / build 2f5ec98689b8 / Python3.11.15','exporter':'io_scene_gltf2 4.5.51',
        'exportRecipe':'../export.md','sourceFile':'../source/vy_hands.blend','authoringRecipe':'../scripts/build_hands.py'},
    'calibrationNotes':{'palm':'Source fitted palmar palm surface; axes +Z outward, +Y distal, +X=YcrossZ',
        'support':'Middle distal pad in tray_support, +Y common plane of support, +Z along fingertips',
        'grip':'Centreline of the three actual makeSpoon handle instances fitted against five digits and palm (see 008 rig contact evidence)',
        'ornamentTank':'Preserved legacy attachment origin offsets; retain dressCharacter presentation rotation/scale once, without double offsets',
        'extraAttribute':'_TA_SOURCE_ID provides source vertex association through UV split for QA; no shader use required'}}
(S/'candidate/ut_vy_hands_v2.rig.json').write_text(json.dumps(metadata,indent=2))

# Actual body preservation: retained positions, UV seam variants, normals, named weights.
op=old.doc['meshes'][0]['primitives'][0];oa=op['attributes'];ov=old.read(oa['POSITION']);ou=old.read(oa['TEXCOORD_0'],True);on=old.read(oa['NORMAL']);oj=old.read(oa['JOINTS_0']);ow=old.read(oa['WEIGHTS_0'],True);oldnames=[old.doc['nodes'][i]['name'] for i in old.doc['skins'][0]['joints']]
original_by_pos=collections.defaultdict(list)
for i,v in enumerate(ov):original_by_pos[tuple(np.round(v,6))].append(i)
maxpos=maxuv=maxnormal=maxweight=0.;tested=0
legacy_triangles=np.array([all(author['tags'][ids[int(v)]]=='legacy' for v in f) for f in faces])
retained_vertex_set=set(faces[legacy_triangles].ravel().tolist())
for i,v in enumerate(pos):
    sourceid=ids[i]
    if i not in retained_vertex_set:continue
    oldid=author['originalVertexIds'][sourceid];group=original_by_pos[tuple(np.round(ov[oldid],6))]
    best=min(group,key=lambda k:np.linalg.norm(ou[k]-uv[i]));maxpos=max(maxpos,float(np.max(abs(ov[best]-v))));maxuv=max(maxuv,float(np.max(abs(ou[best]-uv[i]))))
    maxnormal=max(maxnormal,float(np.linalg.norm(on[best]-normal[i])))
    oldweights={oldnames[int(j)]:float(w) for j,w in zip(oj[best],ow[best]) if w>0};newweights={names[int(j)]:float(w) for j,w in zip(indices[i],weights[i]) if w>0}
    repair=author['cuffWeights'].get(str(sourceid))
    if repair:
        assert sourceid in author['boundaries'][repair['side']]['oldBoundary']
        assert max(abs(repair['old'].get(k,0)-oldweights.get(k,0)) for k in set(oldweights)|set(repair['old']))<1e-5
        suffix='R' if repair['side']=='L' else 'L'
        leak=oldweights.pop('Body',0)+oldweights.pop('Hips',0);assert 0<leak<.20
        oldweights['Forearm'+suffix]+=leak
    maxweight=max(maxweight,max(abs(oldweights.get(n,0)-newweights.get(n,0)) for n in set(oldweights)|set(newweights)));tested+=1
edges=np.sort(np.concatenate([ids[faces[:,[0,1]]],ids[faces[:,[1,2]]],ids[faces[:,[2,0]]]]),axis=1);ee,ec=np.unique(edges,axis=0,return_counts=True)
bad=ee[ec!=2];newbad=[e.tolist() for e in bad if any(author['tags'][int(i)]!='legacy' for i in e)]
preservation={'testedRetainedExportVertices':tested,'maxPositionComponentError':maxpos,'maxUVComponentError':maxuv,'maxNormalVectorError':maxnormal,'maxWeightErrorVsAuthored':maxweight,'correctedBorderSourceVertices':len(author['cuffWeights']),'borderChanges':author['cuffWeights'],
    'originalAtlasByteIdentical':image==old.blob(old.doc['images'][0]['bufferView']),
    'retainedLegacyTriangles':author['retainedLegacyTriangles'],'sourceBoundaryEdges':int((ec==1).sum()),'sourceNonmanifoldEdges':int((ec>2).sum()),
    'badEdgesTouchingNewRegion':newbad,'remainingLegacyBoundaryPositions':[],
    'note':'Legacy remote tiny hat/foot holes are preserved, not repaired outside hand scope. New hand/wrist boundary must be watertight by source-index topology.'}
for edge in ee[ec==1]:
    preservation['remainingLegacyBoundaryPositions'].append([pos[np.flatnonzero(ids==int(i))[0]].tolist() for i in edge])
assert maxpos<1e-6 and maxuv<2e-6 and maxnormal<.001 and maxweight<1e-5,preservation
assert not newbad,preservation
assert budgets['triangles']<=26000 and budgets['vertices']<=20000 and budgets['bytes']<=2097152 and len(joints)==47
assert np.isfinite(pos).all() and np.isfinite(normal).all() and abs(weights.sum(1)-1).max()<1e-4
assert len(sockets)==22 and len(set(g.names))==len(g.doc['nodes'])
assert sha(g.path)==sha(second.path),'Second export bytes differ; inspect semantic invariants before accepting'
socketErrors={}
for d in json.loads((S/'source/socket-calibration.json').read_text()):
    n=np.eye(4);n[:3,:3]=np.array(d['worldRotationColumns']).T;n[:3,3]=d['worldTranslation']
    socketErrors[d['name']]=float(np.abs(g.matrix(g.names[d['name']],True)-n).max())
assert len(socketErrors)==22 and max(socketErrors.values())<1e-5,socketErrors
stats={'socketWorldMatrixMaxErrors':socketErrors,'revision':'007-r2','candidateId':S.name,'candidateSha256':sha(g.path),'sidecarSha256':sha(S/'candidate/ut_vy_hands_v2.rig.json'),
    'sourceBlendSha256':sha(S/'source/vy_hands.blend'),'localAtlasSha256':sha(S/'source/ut_vy_atlas.jpg'),'actual':budgets,
    'bodyRest':body_compare(old,g),'bodyPreservation':preservation,'rigQA':qa,
    'secondExport':{'path':'evidence/second-export.glb','sha256':sha(second.path),'byteIdentical':True,'bodyRest':body_compare(old,second)},
    'sourceNodeMap':[{'sourceIndex':i,'sourceName':n['name'],'parentSourceName':g.doc['nodes'][g.parents[i]]['name'] if i in g.parents else None} for i,n in enumerate(g.doc['nodes'])],
    'performance':'NOT RUN','runtimeIntegration':'NOT RUN','humanAcceptance':'NOT RUN'}
(S/'stats.json').write_text(json.dumps(stats,indent=2))
print(json.dumps({'actual':budgets,'bodyPreservation':{k:v for k,v in preservation.items() if k!='remainingLegacyBoundaryPositions'},'sha256':sha(g.path)},indent=2))
