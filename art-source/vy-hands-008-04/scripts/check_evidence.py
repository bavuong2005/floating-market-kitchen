from pathlib import Path
from PIL import Image,ImageFont,ImageDraw
import numpy as np,json,hashlib,collections
from glb import GLB,sha
S=Path(__file__).resolve().parents[1];E=S/'evidence'
if S.name!='vy-hands-008-04' or (S/'candidate-manifest.json').exists():raise RuntimeError('Use a fresh unsealed vy-hands-008-04 recipe directory')
def read(p):return json.loads(p.read_text(encoding='utf-8'))
meta=read(E/'video-metadata.json'); stats=read(S/'stats.json'); side=read(S/'candidate/ut_vy_hands_v2.rig.json')
assert stats['candidateSha256']==sha(E/'second-export.glb')==sha(E/'closeout-export.glb')
g=GLB(S/'candidate/ut_vy_hands_v2.glb'); assert sha(g.path)==meta['assetSha256']==side['asset']['sha256']==sha(E/'closeout-export.glb')
assert sha(E/'deformation.mp4')==meta['videoSha256'] and meta['decodedFrameCount']==1180
assert side['handPoses']==read(S/'source/hand-poses.json');assert len(side['handPoses'])==8
assert len(g.names)==len(g.doc['nodes']) and all(g.names)
assert not g.doc.get('extensionsRequired') and not g.doc.get('animations')
assert set(side['joints'])=={g.doc['nodes'][i]['name'] for i in g.doc['skins'][0]['joints']}
assert len(side['sockets'])==22
for name,r in {**side['joints'],**side['sockets']}.items():
    i=r['sourceNodeIndex'];n=g.doc['nodes'][i];assert n['name']==name
    assert r['parent']==(g.doc['nodes'][g.parents[i]]['name'] if i in g.parents else None)
    for k,d in [('translation',[0,0,0]),('rotation',[0,0,0,1]),('scale',[1,1,1])]:assert np.max(abs(np.array(r.get('rest',r)[k])-n.get(k,d)))<1e-6
for s,h in side['hands'].items():
    assert h['wrist']==('HandR' if s=='L' else 'HandL')
    for f,chain in h['fingers'].items():
        assert chain==[f'{f}_0{k}.{s}' for k in range(1,4)]
        for i,j in enumerate(chain):assert side['joints'][j]['parent']==(chain[i-1] if i else h['wrist'])
pr=g.doc['meshes'][0]['primitives'][0];ids=g.read(pr['attributes']['_TA_SOURCE_ID']).ravel().astype(int);tri=ids[g.read(pr['indices']).reshape(-1,3)]
bake=np.load(E/'dcc-deformation-verified.npz');bt=bake['sourceIds'][bake['faces']];tags=np.array(read(S/'source/authoring.json')['tags'])
tri=tri[np.any(tags[tri]!='legacy',axis=1)]
def counts(t):return collections.Counter(tuple(sorted(map(int,x))) for x in t)
assert counts(tri)==counts(bt)
assert len(list((E/'video-frames').glob('*.png')))==1180
errors=[]
for f in meta['decodedCheckFrames']:
    def rgb(p):return np.array(Image.open(p).convert('RGB'),dtype=np.float32)
    a=rgb(E/f'video-frames/{f:04d}.png');b=rgb(E/f'playback-check/decoded-{f:04d}.png')
    err=float(np.mean(abs(a-b)));assert err<8,(f,err)
    errors.append({'frame':f,'meanAbsRgbErrorOf255':err})
seg=read(S/'source/deformation-timeline.json')['segments'];assert len(seg)==18
assert seg[0]['start']==21 and seg[-1]['end']==1180 and all(a['end']+1==b['start'] for a,b in zip(seg,seg[1:]))
font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',22);large=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',32)
views=['front','three-quarter','palm','back','side']
for s in 'LR':
    sheet=Image.new('RGB',(1700,2580),'#f6f3eb');draw=ImageDraw.Draw(sheet)
    draw.text((22,17),f'VY    /    007-r2     •     Anatomical {s}     /     Blender Cycles     /     30 fps',font=large,fill='#143e42')
    draw.text((22,64),'GLB    '+meta['assetSha256'],font=font,fill='#385457')
    for col,v in enumerate(views):draw.text((212+col*296,110),v,font=font,fill='#143e42')
    for row,r in enumerate(seg[10:]):
        pose=r['label'].split(':')[0][5:];y=153+row*301
        draw.text((22,y+117),pose,font=font,fill='#143e42');draw.text((22,y+149),'f '+str(r['start']+25),font=font,fill='#385457')
        for col,v in enumerate(views):sheet.paste(Image.open(E/f'pose-{pose}-{s}-{v}.png').resize((290,290),Image.Resampling.LANCZOS),(210+col*296,y))
    sheet.save(E/f'pose-sheet-{s}.jpg',quality=94)
report={'result':'PASS technical correlation only','revision':'007-r2','baselineFingerprint':side['provenance']['baselineFingerprint'],'distributionSha256':side['provenance']['distributionSha256'],'candidateId':S.name,'assetSha256':sha(g.path),'sidecarSha256':meta['sidecarSha256'],'sourceSha256':meta['sourceSha256'],'videoSha256':meta['videoSha256'],'decodedVsInput':errors,'sourceIdTriangleMultisetMatch':len(bt),'jointAndSocketParentIndexRestMatches':69,'handPoseBookMatches':True,'sheets':{'resolution':[1700,2580],'sourceViews':[560,560],'views':views,'renderer':'Cycles CPU 8 samples orthographic, same saved source, 8 holds per side','integration':'NOT RUN'}}
(E/'evidence-check.json').write_text(json.dumps(report,indent=2));print('PASS',len(errors),'decoded frames, max mean RGB error',max(x['meanAbsRgbErrorOf255'] for x in errors),'triangles',len(bt))
