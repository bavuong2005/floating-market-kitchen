import bpy,sys,json
import numpy as np
import collections
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from glb import GLB,body_compare,sha
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
target=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'first'
bpy.ops.wm.open_mainfile(filepath=str(STAGE/'source/vy_hands.blend'))
for ob in bpy.context.scene.objects:
    if ob.name.startswith('CTRL_'):
        for p in list(ob.keys()):
            if p.startswith(('curl_','spread','opposition')):ob[p]=0.
        if ob.animation_data:ob.animation_data_clear()
arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');mesh=bpy.data.objects['MarketCharacter']
bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);mesh.select_set(True)
for ob in bpy.context.scene.objects:
    if ob.get('runtime_socket'):ob.select_set(True)
out=STAGE/('candidate/ut_vy_hands_v2.glb' if target=='first' else ('evidence/closeout-export.glb' if target=='closeout' else 'evidence/second-export.glb'))
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_yup=True,
    export_animations=False,export_skins=True,export_morph=False,export_attributes=True,
    export_image_format='JPEG',export_jpeg_quality=93,export_keep_originals=False,
    export_leaf_bone=False,export_armature_object_remove=True,export_def_bones=True,export_extras=False)
g=GLB(out);original=GLB(STAGE/'ta0/copies/runtime.glb')
# Blender custom split normals are internally quantized. Restore exact original
# corner normals only on retained body triangles using authored source vertex ids
# and matching UV variant. This is deterministic packaging, never a geometry edit.
author=json.loads((STAGE/'source/authoring.json').read_text())
primitive=g.doc['meshes'][0]['primitives'][0];a=primitive['attributes'];sourceids=g.read(a['_TA_SOURCE_ID']).ravel().astype(int)
positions=g.read(a['POSITION']);uvs=g.read(a['TEXCOORD_0'],True);triangles=g.read(primitive['indices']).reshape(-1,3)
retained=np.array([all(author['tags'][sourceids[int(v)]]=='legacy' for v in f) for f in triangles])
retained_vertices=set(triangles[retained].ravel().tolist())
op=original.doc['meshes'][0]['primitives'][0];oa=op['attributes'];oldpos=original.read(oa['POSITION']);olduv=original.read(oa['TEXCOORD_0'],True);oldnormal=original.read(oa['NORMAL'])
lookup=collections.defaultdict(list)
for i,p0 in enumerate(oldpos):lookup[tuple(np.round(p0,7))].append(i)
acc=g.doc['accessors'][a['NORMAL']];view=g.doc['bufferViews'][acc['bufferView']]
actual=np.ndarray((acc['count'],3),dtype='<f4',buffer=g.bin,offset=view.get('byteOffset',0)+acc.get('byteOffset',0),strides=(view.get('byteStride',12),4))
rawhash=sha(out);maxbefore=0.
for idx in retained_vertices:
    original_id=author['originalVertexIds'][sourceids[idx]];options=lookup[tuple(np.round(oldpos[original_id],7))]
    best=min(options,key=lambda i:np.linalg.norm(olduv[i]-uvs[idx]));maxbefore=max(maxbefore,float(np.linalg.norm(actual[idx]-oldnormal[best])))
    assert np.max(abs(olduv[best]-uvs[idx]))<2e-6
    actual[idx]=oldnormal[best]
del actual
g.save(out);g=GLB(out)
(STAGE/f'evidence/normal-preservation-{target}.json').write_text(json.dumps({'rawDccExportSha256':rawhash,'packagedSha256':sha(out),
    'method':'Restore retained body corner normals by authored source id + original UV variant; positions/UV/weights/joints/mask unchanged',
    'retainedVertices':len(retained_vertices),'maxNormalVectorErrorBeforePackaging':maxbefore,'afterPackaging':0},indent=2))
check=body_compare(original,g)
assert check['pass'],check
p=g.doc['meshes'][0]['primitives'][0];attrs=p['attributes']
assert len(g.doc['skins'][0]['joints'])==47
assert '_CHONOI_SKIN' in attrs
assert len(g.doc['images'])==1 and 'bufferView' in g.doc['images'][0] and 'uri' not in g.doc['images'][0]
report={'file':out.name,'sha256':sha(out),'bytes':out.stat().st_size,'bodyRest':check,
    'joints':[{'sourceNodeIndex':i,'sourceName':g.doc['nodes'][i]['name']} for i in g.doc['skins'][0]['joints']],
    'vertices':g.doc['accessors'][attrs['POSITION']]['count'],'triangles':len(g.read(p['indices']))//3,
    'images':g.doc['images'],'skinMask':g.doc['accessors'][attrs['_CHONOI_SKIN']]}
(STAGE/f'evidence/export-{target}.json').write_text(json.dumps(report,indent=2))
print('EXPORT_REPORT',json.dumps({k:v for k,v in report.items() if k not in ['bodyRest','joints']}))
