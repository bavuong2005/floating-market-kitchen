"""Rig exactly the two verified mesh-v1 surfaces. No resampling or mesh edits."""
import sys, json, shutil
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))
from surface import Surface, sha, GLB

HERE=Path(__file__).resolve().parent
KIND=('hoc_sinh_nam','hoc_sinh_nu')

def smooth(a,b,x):
    u=np.clip((x-a)/(b-a),0,1)
    return u*u*(3-2*u)

def quantize(weights):
    # Rank and apportion the last counts by fractional part. Enforce 65535 per row.
    sel=np.argsort(-weights,axis=1,kind='stable')[:,:4]
    v=np.take_along_axis(weights,sel,axis=1)
    assert np.all(v[:,0]>0)
    ideal=v*(65535/v.sum(1)[:,None]);q=np.floor(ideal).astype(int)
    order=np.argsort(q-ideal,axis=1,kind='stable');err=65535-q.sum(1)
    for n in range(4):
        m=err>n;q[m,order[m,n]]+=1
    sel[q==0]=0
    assert np.all((q>=0)&(q<=65535)) and np.all(q.sum(1)==65535)
    return sel.astype(np.uint8),q.astype('<u2')

def paint(a,girl):
    p=a.pp;x,y,z=p.T;u=abs(x);r,green,blue=a.colors.T
    names=[];parents=[];centers=[];columns={}
    def joint(name,parent,x,y,z):
        if parent:assert parent in names
        names.append(name);parents.append(parent);centers.append([x,y,z]);columns[name]=np.zeros(len(p))
    def give(name,w):columns[name]+=w
    hip=.227 if girl else .211
    joint('Hips',None,0,hip,-.016)
    joint('Spine','Hips',0,.286,-.018)
    joint('Chest','Spine',0,.375,-.018)
    joint('Neck','Chest',0,.471,-.019)
    joint('Head','Neck',0,.514,-.024)
    for sign,s in [(1,'L'),(-1,'R')]:
        joint('Shoulder'+s,'Chest',sign*.064,.452,-.019)
        joint('Arm'+s,'Shoulder'+s,sign*.139,.446,-.019)
        joint('Elbow'+s,'Arm'+s,sign*.194,.365,-.019)
        joint('Wrist'+s,'Elbow'+s,sign*(.224 if girl else .219),.318 if girl else .322,-.020)
        joint('Thigh'+s,'Hips',sign*.075,hip,-.016)
        joint('Knee'+s,'Thigh'+s,sign*.071,.122 if girl else .115,-.012)
        joint('Ankle'+s,'Knee'+s,sign*.063,.036,-.016)
    if girl:
        joint('Skirt','Hips',0,.298,-.018)
        joint('HairBack','Head',0,.551,-.024)
        for sign,s in [(1,'L'),(-1,'R')]:
            joint('HairSide'+s,'HairBack',sign*.225,.495,-.142)
            joint('Fringe'+s,'Head',sign*.218,.598,.109)
    else:
        joint('Fringe','Head',-.058,.781,.152)
    # Components on each side of a section are determined on the welded surface.
    # Separate inner arches of the skirt and detached ends of the long hair.
    skirt=np.zeros(len(p),bool);back=skirt.copy();locks=skirt.copy();legs=skirt.copy()
    if girl:
        lower=a.components(y<.268)
        legs[lower[0]]=True;skirt[lower[1]]=True
        assert y[lower[0]].min()==0 and y[lower[1]].min()>.14
        below=a.components(y<.524)
        back[below[1]]=True
        assert z[below[1]].max()<0
        locks[[i for c in below[2:] if np.mean(z[c])>.065 for i in c]]=True
        back |= (y>=.524)&(y<.67)&(z<0)
        locks |= (y>=.514)&(y<.643)&(r<108)&(z>.044)&(u>.15)
    else:legs=y<.268
    knee= .122 if girl else .115
    for sign,s in [(1,'L'),(-1,'R')]:
        side=(sign*x>0)
        leg=legs*side*smooth(hip+.024,hip-.055,y)*smooth(.000,.042,u+.04*smooth(hip-.016,hip-.055,y))
        shank=leg*smooth(knee+.047,knee-.038,y)
        foot=shank*smooth(.095,.043,y)
        give('Thigh'+s,leg-shank);give('Knee'+s,shank-foot);give('Ankle'+s,foot)
    if girl:
        give('Skirt',skirt*smooth(.295,.207,y))
    leg_weight=np.sum(list(columns.values()),axis=0)
    hair=back|locks
    # Give the face and cranial hair a rigid block. The lower collar interpolates
    # through the neck. Low side locks must not inadvertently follow a sleeve.
    head=smooth(.469,.533,y+.014*smooth(.08,.16,abs(z)))
    head=np.where(hair,1.,head)
    if girl:
        rear=back*smooth(.599,.414,y)
        side=rear*smooth(.073,.244,u)
        give('HairBack',rear-side)
        fringe=locks*smooth(.577,.489,y)
        for sign,s in [(1,'L'),(-1,'R')]:
            give('HairSide'+s,side*(x*sign>0));give('Fringe'+s,fringe*(x*sign>0))
        give('Head',head-rear-fringe)
    else:
        fringe=head*smooth(.862,.74,y)*smooth(.681,.726,y)*smooth(.099,.148,z)*smooth(.101,.014,x)*smooth(-.237,-.160,x)
        give('Fringe',fringe);give('Head',head-fringe)
    free=np.maximum(0.,1-head-leg_weight)
    # A sleeve is fused to the white shirt above each armpit. At the wrist the
    # projection along the arm distinguishes the mitten from the lower sleeve.
    outer=smooth(.118,.181,u+.12*(y-.37))*smooth(.325,.399,y)
    distal=np.zeros(len(p),bool)
    for c in a.components(y<.363):
        if np.mean(u[c])>.186 and np.mean(z[c])>-.061:distal[c]=True
    outer[distal]=1.
    # At the waist the jacket and skirt share very short folds. Avoid borrowing
    # hand motion there, even when a vertex lies near a cuff in projection.
    outer[(~distal)&(y<.363)]=0.
    outer*=smooth(.497,.431,y)
    arm=free*outer
    clav=free*(1-outer)*smooth(.046,.144,u)*smooth(.352,.442,y)*smooth(.51,.457,y)
    along=(u-.139)*.54+(.446-y)*.842
    for sign,s in [(1,'L'),(-1,'R')]:
        side=(x*sign>0)
        lower=smooth(.058,.134,along)*arm*side
        hand=smooth(.128 if girl else .122,.181 if girl else .174,along)*lower
        give('Shoulder'+s,clav*side);give('Arm'+s,arm*side-lower)
        give('Elbow'+s,lower-hand);give('Wrist'+s,hand)
    trunk=free-(arm+clav)
    neck=trunk*smooth(.427,.485,y)
    top=(trunk-neck)*smooth(.303,.418,y)
    middle=(trunk-neck-top)*smooth(.232,.332,y)
    give('Hips',trunk-neck-top-middle);give('Spine',middle);give('Chest',top);give('Neck',neck)
    w=np.stack(list(columns.values()),axis=1)
    assert w.min()>=-1e-8 and np.max(abs(w.sum(1)-1))<1e-6
    # Diffuse along geodesic neighbours, with the face, soles and palms pinned.
    rows,cols=np.array([(i,j) for i,nb in enumerate(a.nb) for j in sorted(nb)]).T
    length=np.linalg.norm(p[rows]-p[cols],axis=1)
    strength=1/np.maximum(.004,length);strength/=np.bincount(rows,strength)[rows]
    slide=np.where((y>.54)|(y<.024),0.,.58)[:,None]
    for it in range(5):
        adjacent=np.zeros_like(w);np.add.at(adjacent,rows,strength[:,None]*w[cols]);w+=slide*(adjacent-w)
    # A short edge at a crease may be tens of times shorter than an adjacent
    # triangle. Reconcile the field across nearby folds before quantization.
    labels=np.where(back,1,np.where(locks,2,np.where(skirt,3,np.where(legs,4,0))))
    # Diffuse continuously around the axilla, not across the air gap to a wrist.
    arm_band=smooth(.121,.19,u)*smooth(.412,.325,y)
    w0=w.copy()
    for i,point in enumerate(p):
        if y[i]>.674 and girl:continue
        radius=.012+.006*smooth(.12,.26,y[i])+.006*smooth(.375,.454,y[i])
        if labels[i] in (1,2):radius=.016
        if y[i]<.024:continue
        d=p-point;d2=np.einsum('ij,ij->i',d,d);same=(labels==labels[i])
        if labels[i]==0:d2+=((arm_band-arm_band[i])*.018)**2
        near=(d2<(3.3*radius)**2)&same;k=np.exp(-.5*d2[near]/radius**2)
        w[i]=(k@w0[near])/k.sum()
    # Keep both sides of folded cloth and the caudal locks travelling together.
    if girl:
        m=skirt*smooth(.271,.227,y)
        w*=1-m[:,None];w[:,names.index('Skirt')]+=m
        for sign,side in ((1,'L'),(-1,'R')):
            lock=back*smooth(.128,.221,x*sign)*smooth(.567,.504,y)
            w*=1-lock[:,None]; w[:,names.index('HairSide'+side)]+=lock
    for sign,s in ((1,'L'),(-1,'R')):
        # Preserve the front placket on the chest and diffuse elbow strain
        # down the inside seam. The seam turns with the arm below the axilla.
        overlay=smooth(.145,.182,u)*smooth(.42,.334,y)
        m=distal*(.24+.1*overlay)*smooth(.364,.331,y)*smooth(.285,.327,y)
        m*=smooth(.168,.209,u)+smooth(.209,.168,u)*smooth(.033,.068,along)
        mask=((x>0) if s=='L' else (x<0));m*=mask
        w*=1-m[:,None]
        fore=smooth(.049,.13,along);hand=smooth(.129,.185,along)
        w[:,names.index('Arm'+s)]+=m*(1-fore)
        w[:,names.index('Elbow'+s)]+=m*(fore-hand)
        w[:,names.index('Wrist'+s)]+=m*hand
        if girl:
            # Large split triangles on the lower left V of the back locks.
            # Keep both faces of that groove rigid together at the same pivot.
            if sign==1:
                d=np.linalg.norm((p-[.257,.478,-.209])*[1,1,.94],axis=1)
                m=back*smooth(.089,.062,d)
                w*=1-m[:,None];w[:,names.index('HairSideL')]+=m
            f=np.linalg.norm((p-[sign*.127,.38,.046])*[1,.63,1],axis=1)
            center=np.argmin(f); m=smooth(.046,.027,f)
            w=w*(1-m[:,None])+w[center][None,:]*m[:,None]
    if not girl:
        # A tucked fold at the lower left rear hem creases against itself when
        # the chest counter-rotates. Carry its two layers on the same skin field.
        d=np.linalg.norm((p-[.126,.299,-.082])*[1,1,1],axis=1)
        m=smooth(.019,.008,d);w=w*(1-m[:,None])+w[np.argmin(d)][None,:]*m[:,None]
    return names,parents,np.array(centers),w

def build(kind,out):
    src=HERE/'mesh-v1'/(kind+'.glb')
    pin=next(r for r in json.loads((HERE/'intake.json').read_text())['verified']['files'] if r['path']==src.name)
    assert sha(src)==pin['sha256']
    a=Surface(src);g=a.g;doc=g.doc
    assert len(doc['nodes'])==1 and doc['nodes'][0]==dict(name=kind,mesh=0) and 'skins' not in doc
    names,parents,centers,w=paint(a,kind.endswith('_nu'))
    ji,wei=quantize(w);idx=ji[a.inv];weight=wei[a.inv]
    a.attr['JOINTS_0']=g.add(idx,'VEC4');a.attr['WEIGHTS_0']=g.add(weight,'VEC4',normalized=True)
    doc['nodes'][0]['skin']=0
    ibm=np.repeat(np.eye(4)[None,:,:],len(names),axis=0)
    for i,name in enumerate(names):
        par=parents[i];rel=centers[i].copy()
        if par:
            j=names.index(par);doc['nodes'][j+1].setdefault('children',[]).append(i+1);rel-=centers[j]
        doc['nodes'].append(dict(name=name,translation=rel.round(7).tolist()))
        ibm[i,:3,3]=-centers[i]
    doc['skins']=[dict(name=kind+'_v1',skeleton=1,joints=list(range(1,len(names)+1)),inverseBindMatrices=g.add(ibm.transpose(0,2,1).astype('<f4'),'MAT4'))]
    doc['scenes'][0]['nodes'].append(1);doc['asset']['generator']='Cho Noi 008 / pupil-v1'
    target=out/src.name;g.save(target);loaded=GLB(target)
    assert all(np.array_equal(a0,loaded.read(a.attr[k],True)) for a0,k in [(a.pos,'POSITION'),(a.uv,'TEXCOORD_0'),(a.normal,'NORMAL')])
    assert np.array_equal(a.faces,loaded.read(a.prim['indices']).reshape(-1,3))
    assert g.blob(doc['images'][0]['bufferView'])==loaded.blob(loaded.doc['images'][0]['bufferView'])
    weighted=np.bincount(idx.ravel(),(weight>0).ravel()); full=np.zeros_like(w)
    for j in range(4):np.add.at(full,(np.arange(len(w)),ji[:,j]),wei[:,j]/65535)
    assert len(weighted)==len(names) and weighted.min()>0
    result=dict(kind=kind,path=target.name,role='actor',bytes=target.stat().st_size,sha256=sha(target),inputSha256=sha(src),bounds=pin['bounds'],axes=pin['axes'],
        triangles=len(a.faces),vertices=len(a.pos),welded=len(w),atlas=pin['atlas'],materials=1,primitives=1,skin=True,rig=len(names),clips=[],face='painted capsule + per-instance rest-space shader',
        joints=[dict(name=n,parent=parents[i],pivot=centers[i].tolist(),affected=int(weighted[i])) for i,n in enumerate(names)],
        maxInfluences=int((weight>0).sum(1).max()),totalU16Weight=[int(weight.sum(1).min()),int(weight.sum(1).max())],
        maxBindError=max(float(abs(loaded.matrix(i+1,True)@ibm[i]-np.eye(4)).max()) for i in range(len(names))),
        atlasAndMeshDataPreserved=True,splitUVWeightsIdentical=True)
    print(kind,sha(target),result['bytes'],[(n,int(v)) for n,v in zip(names,weighted)])
    return result

if __name__=='__main__':
    out=Path(sys.argv[1]).resolve()
    if any((i/'READY.json').exists() for i in [out,*out.parents]) or out==HERE/'mesh-v1':raise RuntimeError('Use an unsealed output directory')
    out.mkdir(exist_ok=True,parents=True)
    reports=[build(k,out) for k in KIND]
    (out/'stats.json').write_text(json.dumps(reports,indent=2)+'\n')
