"""Write a plain indexed, single-atlas GLB for each decimated mesh."""
import argparse
from io import BytesIO
import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageFilter
from student_glb import KINDS, SOURCES, normalize, read_glb, sha


def project_uv(points, coords, src, tex):
    """Refit UVs to the source surface within the local chart, including seams.

    Edge collapse can extrapolate a loop UV right off its chart, particularly
    on the eyes and sleeves. A spatial grid keeps this search offline and small.
    """
    def keys(cells):
        return cells @ np.array([65536,256,1])

    step = .009
    key = keys(np.floor(src/step).astype(int))
    idx = np.argsort(key)
    base = keys(np.floor(points/step-.5).astype(int))
    bins = base[:,None] + keys(np.indices((2,2,2)).reshape(3,-1).T)
    first = np.searchsorted(key[idx], bins)
    end = np.searchsorted(key[idx], bins, side='right')
    result = coords.copy()
    for i, (point, uv) in enumerate(zip(points, coords)):
        near = np.concatenate([idx[lo:hi] for lo,hi in zip(first[i],end[i]) if hi>lo] or [idx[:0]])
        if not len(near):
            continue
        delta = src[near] - point
        residual = tex[near] - uv
        dist = (delta**2).sum(axis=1)
        diff = (residual**2).sum(axis=1)
        pick = np.argmin(dist + .018*diff)
        anchor = tex[near[pick]]
        if diff[pick] > .007**2:
            continue
        # Resolve coplanar UV charts independently. Only tiny adjustments are
        # allowed past a seam. A nearest-only lookup visibly stair-steps pupils.
        keep = ((tex[near]-anchor)**2).sum(axis=1)<.004**2
        x = delta[keep]
        y = tex[near[keep]]
        if len(x) >= 3:
            center = x.mean(axis=0)
            linear = np.linalg.lstsq(x-center, y-y.mean(axis=0), rcond=.18)[0]
            anchor = np.clip(y.mean(axis=0)-center@linear, y.min(axis=0)-.0002, y.max(axis=0)+.0002)
        result[i] = anchor if np.linalg.norm(anchor-uv) < .005 else uv
    return result.clip(.0008, .9992)


def repair_spikes(p, coords, faces):
    # Restore a seam point from the two intact edges of its own UV chart
    # when a near-zero-area source triangle extrapolated it off the island.
    edges = np.vstack([faces[:,[0,1]], faces[:,[1,2]], faces[:,[2,0]]])
    edges = np.unique(np.concatenate([edges, edges[:,::-1]]), axis=0)
    a,b = edges.T
    length = np.linalg.norm(p[a]-p[b],axis=1)
    for _ in range(3):
        bad = np.linalg.norm(coords[a]-coords[b],axis=1) > 1.65*length + .001
        ratio = np.bincount(a[bad],minlength=len(p))/np.bincount(a,minlength=len(p))
        for i in np.flatnonzero(ratio >= .6):
            neighborhood = (a==i) & (ratio[b]<ratio[i])
            if not neighborhood.any():
                continue
            j = b[neighborhood]
            w = 1 / np.maximum(length[neighborhood], .0001)**2
            coords[i] = np.average(coords[j],axis=0,weights=w)
    return coords


def save_glb(name, p, n, uv, indices, jpeg, path):
    blob = bytearray()
    views, accessors = [], []

    def view(raw, target=None):
        blob.extend(b'\0' * (-len(blob) % 4))
        item = dict(buffer=0, byteOffset=len(blob), byteLength=len(raw))
        if target:
            item['target'] = target
        views.append(item)
        blob.extend(raw)
        return len(views) - 1

    def attr(array, fmt):
        index = fmt == 'SCALAR'
        item = dict(bufferView=view(array.astype('<u2' if index else '<f4').tobytes(), 34963 if index else 34962),
                    count=len(array), type=fmt, componentType=5123 if index else 5126)
        if not accessors:
            item.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
        accessors.append(item)
        return len(accessors) - 1

    assert len(p) < 65535 and indices.max() < len(p)
    attributes = dict(POSITION=attr(p, 'VEC3'), NORMAL=attr(n, 'VEC3'), TEXCOORD_0=attr(uv, 'VEC2'))
    primitive = dict(attributes=attributes, indices=attr(indices.ravel(), 'SCALAR'), material=0)
    material = dict(name=name+'_uniform', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),
                    metallicFactor=0, roughnessFactor=.87))
    image = dict(bufferView=view(jpeg), mimeType='image/jpeg')
    blob.extend(b'\0' * (-len(blob) % 4))
    doc = dict(asset=dict(version='2.0', generator='Cho Noi / student_pack'), scene=0,
               scenes=[dict(nodes=[0])], nodes=[dict(name=name, mesh=0)], meshes=[dict(primitives=[primitive])],
               materials=[material], images=[image], textures=[dict(source=0)],
               buffers=[dict(byteLength=len(blob))], bufferViews=views, accessors=accessors)
    header = json.dumps(doc, separators=(',', ':')).encode('utf-8')
    header += b' ' * (-len(header) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28+len(header)+len(blob), len(header), b'JSON') +
                     header + struct.pack('<I4s', len(blob), b'BIN\0') + blob)


def pack(name, folder):
    source = SOURCES / (name + '.glb')
    out = folder / (name + '.glb')
    data = np.load(folder / (name+'.npz'))
    p, n, f, uv = (data[key] for key in ('p', 'n', 'f', 'uv'))
    tri = p[f]
    area = np.linalg.norm(np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0]), axis=1)
    valid = area > 1e-10
    uv = uv.reshape(-1, 3, 2)[valid].reshape(-1, 2)
    f = f[valid]
    _, split, indices = np.unique(np.column_stack((f.ravel(), uv)), axis=0, return_index=True, return_inverse=True)
    original = f.ravel()[split]
    src, _, tex, _, image, _ = read_glb(source)
    coords = uv[split].clip(.0008, .9992)
    # On the flat middle of the face keep the eye and smile contours round.
    x, y, z = p[original].T
    mask = (abs(x)<.171) & (y>.52) & (y<.69) & (z>.115)
    adjusted = project_uv(p[original][mask], coords[mask], normalize(src), tex)
    coords[mask] = .66*coords[mask] + .34*adjusted
    coords = repair_spikes(p[original], coords, indices.reshape(-1, 3))
    im = Image.open(BytesIO(image))
    if name == 'hoc_sinh_nam':
        # A thin triangle beside the bare forearm can reach the next island
        # even when its edges are short. Keep it within the sleeve's skin patch.
        texture = np.asarray(im)
        tx, ty = (coords * im.width).astype(int).T
        bare = (abs(x) > .19) & (y > .24) & (y < .38)
        tris = indices.reshape(-1, 3)
        for i in np.flatnonzero(bare & (texture[ty, tx, 0] < 150)):
            ring = np.unique(tris[(tris == i).any(axis=1)])
            ring = ring[(ring != i) & (texture[ty[ring],tx[ring],0] > 175)]
            if len(ring):
                coords[i] = coords[ring].mean(axis=0)
    im = im.resize((1536, 1536), Image.Resampling.LANCZOS).filter(ImageFilter.UnsharpMask(1, 36, 3))
    jpeg = BytesIO()
    im.save(jpeg, format='JPEG', quality=94, subsampling=0, optimize=True)
    save_glb(name, p[original], n[original], coords, indices, jpeg.getvalue(), out)
    print(name, len(original), 'vertices', len(f), 'tris', len(jpeg.getvalue()), 'atlas bytes',
          out.stat().st_size, 'bytes', sha(out))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    args = parser.parse_args()
    for kind in KINDS:
        pack(kind, args.folder)
