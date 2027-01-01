import bpy,json
from pathlib import Path
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
bpy.ops.wm.read_factory_settings(use_empty=True)
assert bpy.app.build_options.codec_ffmpeg,'Blender build lacks FFmpeg codec support'
scene=bpy.context.scene;editor=scene.sequence_editor_create();folder=STAGE/'evidence/video-frames'
files=sorted(folder.glob('*.png'));strips=editor.strips
strip=strips.new_image('Actual DCC deformation frames',str(files[0]),channel=1,frame_start=1)
for p in files[1:]:strip.elements.append(p.name)
scene.frame_start=1;scene.frame_end=len(files);scene.render.fps=30
scene.render.resolution_x=1200;scene.render.resolution_y=800;scene.render.resolution_percentage=100
scene.render.use_sequencer=True;scene.render.image_settings.file_format='FFMPEG';scene.render.ffmpeg.format='MPEG4';scene.render.ffmpeg.codec='H264'
scene.render.ffmpeg.constant_rate_factor='MEDIUM';scene.render.ffmpeg.ffmpeg_preset='GOOD'
scene.render.filepath=str(STAGE/'evidence/deformation.mp4')
scene.view_settings.view_transform='Standard'
bpy.ops.render.render(animation=True)
print('ENCODED',len(files),'frames, H264, Blender bundled FFmpeg')
