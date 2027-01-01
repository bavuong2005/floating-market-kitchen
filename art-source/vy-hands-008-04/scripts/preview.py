import bpy,sys,json,math
from pathlib import Path
from mathutils import Vector,Matrix
import numpy as np
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
bpy.ops.wm.open_mainfile(filepath=str(STAGE/'source/vy_hands.blend'))
author=json.loads((STAGE/'source/authoring.json').read_text())
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=8
scene.render.resolution_x=560;scene.render.resolution_y=560;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.world=bpy.data.worlds.new('QA world');scene.world.color=(.22,.22,.22)
scene.view_settings.view_transform='Standard'
scene.view_settings.exposure=-1.6
def conv(p):return Vector((p[0],-p[2],p[1]))
for k,(loc,power,size) in enumerate([((1,-1,2),80,2),((-1,-.5,1),55,2),((0,1,1),60,1)]):
    light=bpy.data.lights.new('QA light '+str(k),'AREA');light.energy=power;light.shape='DISK';light.size=size
    ob=bpy.data.objects.new(light.name,light);scene.collection.objects.link(ob);ob.location=loc;ob.rotation_euler=(Vector((0,0,.35))-ob.location).to_track_quat('-Z','Y').to_euler()
camera=bpy.data.objects.new('QA Camera',bpy.data.cameras.new('QA Camera'));scene.collection.objects.link(camera);scene.camera=camera;camera.data.type='ORTHO';camera.data.ortho_scale=.16
camera.data.clip_start=.25;camera.data.clip_end=.395
timeline=json.loads((STAGE/'source/deformation-timeline.json').read_text())
poses={s['label'].split(':')[0].replace('Pose ',''):s['start']+25 for s in timeline['segments'] if s['label'].startswith('Pose ')}
for pose,frame_number in poses.items():
    scene.frame_set(frame_number);bpy.context.view_layer.update()
    for side in ['L','R']:
        frame=author['handFrames'][side];B=np.array(frame['basisColumns']).T;w=np.array(frame['wrist']);center=w+B@np.array([-.004,.025,-.005])
        for label,axis in [('palm',-B[:,2]),('back',B[:,2]),('side',B[:,0])]:
            camera.location=conv(center+axis*.32);direction=conv(center)-camera.location;up=conv(B[:,1]);right=direction.normalized().cross(up).normalized();up=right.cross(direction).normalized()
            rotation=Matrix((right,up,-direction.normalized())).transposed();camera.rotation_euler=rotation.to_euler()
            scene.render.filepath=str(STAGE/f'evidence/pose-{pose}-{side}-{label}.png');bpy.ops.render.render(write_still=True)
print('PREVIEW DONE')
