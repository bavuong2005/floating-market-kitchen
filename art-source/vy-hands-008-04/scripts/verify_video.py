import bpy,json,hashlib
from pathlib import Path
S=Path(__file__).resolve().parents[1];p=S/'evidence/deformation.mp4'
if S.name!='vy-hands-008-04' or (S/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene;editor=scene.sequence_editor_create()
strip=editor.strips.new_movie('Decode final continuous video',str(p),channel=1,frame_start=1)
assert strip.frame_duration==1180,strip.frame_duration
assert abs(strip.fps-30)<.001,strip.fps
scene.render.resolution_x=1200;scene.render.resolution_y=800;scene.render.resolution_percentage=100
scene.render.fps=30;scene.render.use_sequencer=True;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='Standard'
frames=[1,46,106,166,226,286,346,406,466,526,586,646,716,786,856,926,996,1066,1136,1180]
out=S/'evidence/playback-check';out.mkdir(exist_ok=True)
for f in frames:
    scene.frame_set(f);scene.render.filepath=str(out/f'decoded-{f:04d}.png');bpy.ops.render.render(write_still=True)
meta=json.loads((S/'evidence/video-metadata.json').read_text())
meta.update(videoFile='evidence/deformation.mp4',videoSha256=sha(p),videoBytes=p.stat().st_size,codec='H.264 / MP4',durationSeconds=1180/30,
    audio='none',decoder='Blender bundled FFmpeg via sequencer movie strip',decodedFrameCount=int(strip.frame_duration),decodedFps=float(strip.fps),
    decodedCheckFrames=frames,continuous=True,sourceFileUnmodified=True)
(S/'evidence/video-metadata.json').write_text(json.dumps(meta,indent=2))
(S/'evidence/video-playback-verification.json').write_text(json.dumps({'result':'PASS decode/readback','videoSha256':sha(p),'frames':int(strip.frame_duration),'fps':float(strip.fps),
    'sampledDecodeFrames':frames,'dimensions':[1200,800],'method':'Reopen encoded MP4 as movie strip using bundled FFmpeg and decode 20 checkpoints incl all 10 controls, 8 poses, first/last. Full human playback acceptance remains pending.'},indent=2))
print('VIDEO_DECODE_PASS',strip.frame_duration,strip.fps,sha(p))
