"""Weld split UVs for analysis only. All writes preserve original corner identities."""
import sys, json, os, io, collections
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
OUT=Path(__file__).resolve().parents[1]
S=OUT/'vy-hands-008-04'
sys.path.insert(0,str(S/'scripts'))
from glb import GLB, sha

class Surface:
    def __init__(self,filename):
        self.g=g=GLB(filename); self.kind=Path(filename).stem
        self.prim=pr=g.doc['meshes'][0]['primitives'][0]; self.attr=a=pr['attributes']
        self.pos=p=g.read(a['POSITION']).astype(float);self.normal=g.read(a['NORMAL']);self.uv=uv=g.read(a['TEXCOORD_0'],True)
        self.faces=f=g.read(pr['indices']).reshape(-1,3)
        self.image=Image.open(io.BytesIO(g.blob(g.doc['images'][0]['bufferView']))).convert('RGB');rgb=np.asarray(self.image)
        iu,iv=np.round(np.clip(uv,0,1)*(np.array(self.image.size)-1)).astype(int).T
        self.rgb=rgb[iv,iu].astype(float)
        self.verts,self.index,inv=np.unique(np.round(p,7),axis=0,return_index=True,return_inverse=True);self.inv=inv.ravel();self.ff=self.inv[f]
        self.pp=self.pos[self.index]; self.nb=[set() for _ in self.pp]
        for tri in self.ff.tolist():
            for i,j in zip(tri,[tri[1],tri[2],tri[0]]):
                self.nb[i].add(j);self.nb[j].add(i)
        self.colors=np.zeros_like(self.pp);np.add.at(self.colors,self.inv,self.rgb);self.colors/=np.bincount(self.inv)[:,None]
        self.component=self.components(np.ones(len(self.pp),bool))
    def components(self,keep):
        groups=[]; todo=set(np.flatnonzero(keep).tolist())
        while todo:
            first=todo.pop(); stack=[first]; found=[first]
            while stack:
                i=stack.pop(); ns=self.nb[i]&todo;todo.difference_update(ns);stack+=ns;found+=ns
            groups.append(np.array(found))
        return sorted(groups,key=len,reverse=True)
    def describe(self,group):
        a=self.pp[group]*1000
        return [len(group),np.rint(a.min(0)).astype(int).tolist(),np.rint(a.max(0)).astype(int).tolist(),np.rint(a.mean(0)).astype(int).tolist(),np.rint(self.colors[group].mean(0)).astype(int).tolist()]
    def slice(self,levels):
        # Contour per component using true intersections at a plane through triangles.
        p=self.pp
        for y in levels:
            cut=np.min(p[self.ff,1],1)<y;cut&=np.max(p[self.ff,1],1)>=y
            edges=collections.defaultdict(set)
            for tri in self.ff[cut].tolist():
                pair=[tuple(sorted((i,j))) for i,j in zip(tri,[tri[1],tri[2],tri[0]]) if (p[i,1]<y)!=(p[j,1]<y)]
                a,b=pair;edges[a].add(b);edges[b].add(a)
            todo=set(edges); groups=[]
            while todo:
                stack=[todo.pop()]; pts=[]
                while stack:
                    i,j=e=stack.pop();ns=edges[e]&todo;todo.difference_update(ns);stack+=ns
                    pts.append(p[i]+(y-p[i,1])/(p[j,1]-p[i,1])*(p[j]-p[i]))
                a=np.array(pts)*1000
                if len(pts)>5:groups.append(np.rint([*a[:,[0,2]].min(0),*a[:,[0,2]].max(0)]).astype(int).tolist())
            print(round(y*1000), sorted(groups))
    def raster(self,center,extent,res,axes=(0,1,2)):
        # Orthographic surface and interpolated UVs in rest space, nearest depth wins.
        origin=[center[0]-extent[0]/2,center[1]+extent[1]/2]; mult=np.array([res,-res]);w,h=np.rint(np.array(extent)*res).astype(int)
        p=self.pos[:,axes];xy=(p[:,:2]-origin)*mult;depth=np.full((h,w),-np.inf);uvs=np.zeros((h,w,2));idx=np.full((h,w),-1)
        for n,(a,b,c) in enumerate(self.faces):
            tri=xy[[a,b,c]];lo=np.maximum(0,np.floor(tri.min(0)).astype(int));hi=np.minimum([w,h],np.ceil(tri.max(0)).astype(int)+1)
            if np.any(hi<=lo):continue
            m=(tri[1:]-tri[0]).T
            if abs(np.linalg.det(m))<1e-10:continue
            yy,xx=np.mgrid[lo[1]:hi[1],lo[0]:hi[0]];bc=(np.stack([xx,yy],axis=2)-tri[0])@np.linalg.inv(m).T
            bh=np.concatenate([1-bc.sum(2)[:,:,None],bc],2);z=bh@p[[a,b,c],2];keep=(bh.min(2)>=-1e-7)&(z>depth[yy,xx]); ii=(yy[keep],xx[keep]);depth[ii]=z[keep];uvs[ii]=bh[keep]@self.uv[[a,b,c]];idx[ii]=n
        iu,iv=np.rint(uvs*(np.array(self.image.size)-1)).astype(int).transpose(2,0,1);rgb=np.asarray(self.image)[iv,iu];rgb[idx<0]=[102,155,148]
        return rgb,depth,np.arange(w)/res+origin[0],-np.arange(h)/res+origin[1]

if __name__=='__main__':
    for name in sys.argv[1:]:
        a=Surface(name);print(name,len(a.component),[a.describe(c) for c in a.component[:12]])
        a.slice([.02,.05,.10,.138,.16,.195,.24,.26,.295,.34,.38,.42,.455,.475,.49,.505,.518,.53,.55,.58])
        rgb,z,x,y=a.raster((0,.635),(.43,.23),2600);Image.fromarray(rgb).save(Path(os.environ['RIG_TMP'])/(a.kind+'-rest.png'))
        for sign in [-1,1]:
            mask=(rgb[:,:,0]<80)&(rgb[:,:,2]<80)&(z>.095)&(sign*x[None,:]>.064)&(sign*x[None,:]<.162)&(y[:,None]>.565)&(y[:,None]<.683)
            js,is_=np.where(mask);print('ink',sign,[[v.min(),v.max()] for v in [x[is_],y[js],z[mask]]]);
