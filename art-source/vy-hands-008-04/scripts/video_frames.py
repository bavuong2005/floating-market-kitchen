"""Flat shaded video of actual Blender-evaluated skin, never a bone-only mock."""
from pathlib import Path
import json,math,sys,hashlib
import numpy as np
from PIL import Image,ImageDraw,ImageFont
STAGE=Path(__file__).resolve().parents[1]
if STAGE.name!='vy-hands-008-04' or (STAGE/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
author=json.loads((STAGE/'source/authoring.json').read_text());timeline=json.loads((STAGE/'source/deformation-timeline.json').read_text())
correlation=json.loads((STAGE/'evidence/source-final-correlation.json').read_text())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert correlation['result']=='PASS'
assert correlation['assetSha256']==digest(STAGE/'candidate/ut_vy_hands_v2.glb')
assert correlation['sourceSha256']==digest(STAGE/'source/vy_hands.blend')
assert correlation['sidecarSha256']==digest(STAGE/'candidate/ut_vy_hands_v2.rig.json')
assert correlation['verifiedBakeSha256']==digest(STAGE/'evidence/dcc-deformation-verified.npz')
data=np.load(STAGE/'evidence/dcc-deformation-verified.npz');positions=data['positions'];faces=data['faces'];ids=data['sourceIds']
tags=np.array(author['tags'])[ids];rest=positions[0]
width,height=1200,800;PW,PH=400,350
font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',20);small=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',15)
sha=hashlib.sha256((STAGE/'candidate/ut_vy_hands_v2.glb').read_bytes()).hexdigest()
out=STAGE/'evidence/video-frames';out.mkdir(exist_ok=True)
views=[]
for row,side in enumerate(['L','R']):
    frame=author['handFrames'][side];B=np.array(frame['basisColumns']).T;center=np.array(frame['wrist'])+B@np.array([-.005,.02,-.005])
    side_faces=faces[((rest[faces,:,] if False else rest[faces])[:,:,0].mean(1)*(1 if side=='L' else -1))>.1]
    for col,(label,view) in enumerate([('palmar',-B[:,2]),('dorsal',B[:,2]),('side',B[:,0])]):
        up=B[:,1];right=np.cross(up,view);right/=np.linalg.norm(right);up=np.cross(view,right);up/=np.linalg.norm(up)
        views.append((side,label,row,col,center,right,up,view,side_faces))
light=np.array([.35,.55,.76]);light/=np.linalg.norm(light)
captures=set([1]+[s['start']+25 for s in timeline['segments']]+[s['start']+35 for s in timeline['segments'][:10]])
for fi,pos in enumerate(positions):
    frame=fi+1;segment=next((s for s in timeline['segments'] if s['start']<=frame<=s['end']),None)
    label=segment['label'] if segment else 'Open/rest warm-up';selected=(segment or {}).get('selected','')
    selected_tag=selected.replace('CTRL_','')
    canvas=Image.new('RGB',(width,height),'#f4f0e7');draw=ImageDraw.Draw(canvas)
    draw.text((18,9),'Vy / 007-r2 / actual Blender evaluated mesh / deformation inspection',font=font,fill='#18383d')
    draw.text((18,35),f'{frame:04d}/{len(positions)}  {label}',font=small,fill='#284a4c')
    draw.text((18,57),'Candidate SHA-256 '+sha,font=small,fill='#284a4c')
    for side,viewlabel,row,col,center,right,up,view,ff in views:
        panel=Image.new('RGB',(PW,PH),'#d9ddd7');pd=ImageDraw.Draw(panel);q=pos-center
        xy=np.column_stack([q@right,-q@up])*2050+np.array([PW/2,PH/2+20]);depth=(q@view)[ff].mean(1)
        xyz=pos[ff];normal=np.cross(xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0]);normal/=np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1e-12)
        shade=.40+.40*np.abs(normal@light)+.16*np.abs(normal@view)
        for idx in np.argsort(depth):
            tri=ff[idx];is_selected=selected_tag and np.any(tags[tri]==selected_tag)
            base=(100,178,151) if is_selected else (217,157,119)
            color=tuple(int(min(255,c*shade[idx])) for c in base)
            pd.polygon([tuple(p) for p in xy[tri]],fill=color)
            if frame in captures:pd.line([tuple(p) for p in xy[np.r_[tri,tri[0]]]],fill='#87634e',width=1)
        pd.rectangle((0,0,PW,23),fill='#f4f0e7');pd.text((8,3),f'Anatomical {side} / {viewlabel}',font=small,fill='#18383d')
        canvas.paste(panel,(col*PW,85+row*PH))
    draw.text((18,786),'30 fps | flat shading for geometry inspection; texture shown separately | no runtime/FPS acceptance claimed',font=small,fill='#284a4c')
    canvas.save(out/f'{frame:04d}.png')
    if frame in captures:canvas.save(STAGE/f'evidence/frame-{frame:04d}.png')
(STAGE/'evidence/video-metadata.json').write_text(json.dumps({'revision':'007-r2','assetSha256':sha,'fps':30,'frames':len(positions),'resolution':[width,height],
    'sourceSha256':correlation['sourceSha256'],'sidecarSha256':correlation['sidecarSha256'],
    'data':'dcc-deformation-verified.npz, freshly evaluated from saved source; all frames matched final GLB LBS',
    'dataSha256':correlation['verifiedBakeSha256'],'correlationReport':'evidence/source-final-correlation.json',
    'render':'CPU flat shaded triangles, palmar/dorsal/side simultaneously for both hands','timeline':'source/deformation-timeline.json',
    'staticWireOverlayFrames':sorted(captures),'performance':'NOT RUN; DCC/offline raster time is not game performance'},indent=2))
print('VIDEO_FRAMES',len(positions))
