import json, struct, hashlib
from pathlib import Path
import numpy as np

def sha(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()

class GLB:
    def __init__(self,path):
        self.path=Path(path); raw=self.path.read_bytes(); chunks={}; offset=12
        assert raw[:4]==b'glTF'
        while offset<len(raw):
            size,kind=struct.unpack_from('<II',raw,offset); chunks[kind]=raw[offset+8:offset+8+size]; offset+=size+8
        self.doc=json.loads(chunks[0x4e4f534a]); self.bin=bytearray(chunks[0x004e4942])
        self.parents={c:i for i,n in enumerate(self.doc['nodes']) for c in n.get('children',[])}
        self.names={n.get('name'):i for i,n in enumerate(self.doc['nodes']) if n.get('name')}
    def read(self,idx,normalize=False):
        a=self.doc['accessors'][idx]; v=self.doc['bufferViews'][a['bufferView']]
        dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        dtype=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
        out=np.ndarray((a['count'],dim),dtype,buffer=self.bin,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dim*dtype.itemsize),dtype.itemsize)).copy()
        if normalize and a.get('normalized'):out=out.astype(float)/np.iinfo(dtype).max
        return out
    def blob(self,view):
        v=self.doc['bufferViews'][view]; o=v.get('byteOffset',0); return bytes(self.bin[o:o+v['byteLength']])
    def matrix(self,i,world=False):
        n=self.doc['nodes'][i]
        if 'matrix' in n:m=np.array(n['matrix']).reshape(4,4).T
        else:
            x,y,z,w=n.get('rotation',[0,0,0,1]); m=np.eye(4)
            m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])@np.diag(n.get('scale',[1,1,1]));m[:3,3]=n.get('translation',[0,0,0])
        return self.matrix(self.parents[i],True)@m if world and i in self.parents else m
    def add(self,array,kind,normalized=False):
        array=np.ascontiguousarray(array); dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[kind]
        self.bin.extend(bytes(-len(self.bin)%4));off=len(self.bin);data=array.tobytes();self.bin.extend(data)
        v=len(self.doc['bufferViews']);self.doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(data)})
        a={'bufferView':v,'componentType':{'uint8':5121,'uint16':5123,'uint32':5125,'float32':5126}[str(array.dtype)],'count':array.size//dim,'type':kind}
        if normalized:a['normalized']=True
        if kind=='VEC3':a.update(min=array.reshape(-1,3).min(0).tolist(),max=array.reshape(-1,3).max(0).tolist())
        self.doc['accessors'].append(a);return len(self.doc['accessors'])-1
    def save(self,path):
        self.bin.extend(bytes(-len(self.bin)%4));self.doc['buffers']=[{'byteLength':len(self.bin)}]
        js=json.dumps(self.doc,separators=(',',':'),allow_nan=False).encode();js+=b' '*(-len(js)%4)
        raw=struct.pack('<4sII',b'glTF',2,28+len(js)+len(self.bin))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(self.bin),0x004e4942)+self.bin
        Path(path).write_bytes(raw)

def body_compare(original,result):
    errors=[]; rows=[]
    for name,i in original.names.items():
        if name not in ('Hips','Body','Head','ApronFront','ApronBack','ArmL','ArmR','ForearmL','ForearmR','HandL','HandR','LegL','LegR','ShinL','ShinR','FootL','FootR'):continue
        j=result.names.get(name)
        if j is None:errors.append('missing '+name);continue
        a,b=original.doc['nodes'][i],result.doc['nodes'][j]
        ap=original.doc['nodes'][original.parents[i]].get('name') if i in original.parents else None
        bp=result.doc['nodes'][result.parents[j]].get('name') if j in result.parents else None
        t=float(np.max(np.abs(np.array(a.get('translation',[0,0,0]))-b.get('translation',[0,0,0]))))
        q1=np.array(a.get('rotation',[0,0,0,1]),dtype=float);q2=np.array(b.get('rotation',[0,0,0,1]),dtype=float);q1/=np.linalg.norm(q1);q2/=np.linalg.norm(q2)
        angle=float(2*np.arccos(np.clip(abs(q1@q2),0,1)))
        s=float(np.max(np.abs(np.array(a.get('scale',[1,1,1]))-b.get('scale',[1,1,1]))))
        ok=t<=1e-5 and angle<=1e-5 and s<=1e-6 and ap==bp
        rows.append({'name':name,'translationError':t,'rotationErrorRad':angle,'scaleError':s,'parentBefore':ap,'parentAfter':bp,'pass':ok})
        if not ok:errors.append(name)
    return {'pass':len(rows)==17 and not errors,'errors':errors,'records':rows}
