"""Offline helpers for the two embedded, single-primitive pupil sources and derivatives."""
import hashlib
import json
from pathlib import Path
import struct

import numpy as np

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / 'raw'
KINDS = ('hoc_sinh_nam', 'hoc_sinh_nu')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_glb(path):
    raw = path.read_bytes()
    magic, version, length, size, fmt = struct.unpack_from('<4sIII4s', raw)
    assert (magic, version, length, fmt) == (b'glTF', 2, len(raw), b'JSON')
    doc = json.loads(raw[20:20+size])
    data = memoryview(raw)[28+size:]
    prim, = doc['meshes'][0]['primitives']

    def view(i):
        v = doc['bufferViews'][i]
        start = v.get('byteOffset', 0)
        return data[start:start+v['byteLength']]

    def attr(i, components):
        a = doc['accessors'][i]
        dtype = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
        assert doc['bufferViews'][a['bufferView']].get('byteStride', np.dtype(dtype).itemsize*components) == np.dtype(dtype).itemsize*components
        return np.frombuffer(view(a['bufferView']), dtype, a['count']*components,
                             a.get('byteOffset', 0)).reshape(-1, components)

    at = prim['attributes']
    p, n, uv = (attr(at[key], c) for key, c in [('POSITION', 3), ('NORMAL', 3), ('TEXCOORD_0', 2)])
    indices = attr(prim['indices'], 1).reshape(-1, 3)
    pbr = doc['materials'][prim.get('material', 0)]['pbrMetallicRoughness']
    texture = doc['textures'][pbr['baseColorTexture']['index']]
    image = view(doc['images'][texture['source']]['bufferView'])
    # In particular, do not lose the 1.2 depth authored on the girl's parent.
    node = doc['scenes'][doc.get('scene', 0)]['nodes'][0]
    mat = np.eye(4)
    while True:
        item = doc['nodes'][node]
        assert not any(key in item for key in ('scale', 'rotation', 'translation'))
        if 'matrix' in item:
            mat = mat @ np.array(item['matrix']).reshape(4, 4).T
        if 'mesh' in item:
            break
        node, = item['children']
    p = (p @ mat[:3, :3].T + mat[:3, 3]).astype(np.float32)
    n = (n @ np.linalg.inv(mat[:3, :3])).astype(np.float32)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-8)
    return p, indices, uv, n, image, doc


def normalize(p):
    """Unit rest height, origin centred between soles, +Y up, +Z front."""
    p[:, 1] -= p[:, 1].min()
    p /= p[:, 1].max()
    soles = p[p[:, 1] < .025]
    center = (soles.min(axis=0) + soles.max(axis=0)) * .5
    p[:, (0, 2)] -= center[[0, 2]]
    return p
