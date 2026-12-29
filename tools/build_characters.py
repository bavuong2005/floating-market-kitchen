"""Prepare compact, skinned GLBs from the full-resolution textured A-pose cast."""
import argparse
import io
import json
import struct
from pathlib import Path

import fast_simplification
import numpy as np
from PIL import Image, ImageFilter
import point_cloud_utils as pcu
from scipy import ndimage, sparse
import xatlas
import mcubes

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'docs' / 'concepts3d'
OUTPUT = ROOT / 'chonoi' / 'web' / 'assets3d' / 'characters'


def load_raw(path):
    data = path.read_bytes()
    if data[:4] != b'glTF':
        raise ValueError(f'Not a glTF binary: {path}')
    size = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20+size])
    chunk = memoryview(data)[28+size:]
    if len(doc['meshes']) != 1 or len(doc['meshes'][0]['primitives']) != 1:
        raise ValueError('Expected one textured A-pose mesh with one material')
    primitive = doc['meshes'][0]['primitives'][0]

    def view(index):
        item = doc['bufferViews'][index]
        start = item.get('byteOffset', 0)
        return chunk[start:start+item['byteLength']]

    def read(index, components):
        a = doc['accessors'][index]
        if 'byteStride' in doc['bufferViews'][a['bufferView']]:
            raise ValueError('Interleaved vertex attributes are unsupported')
        dtype = {5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]
        return np.frombuffer(view(a['bufferView']), dtype, a['count'] * components,
                             a.get('byteOffset', 0)).reshape(-1, components)

    pos = read(primitive['attributes']['POSITION'], 3).copy()
    pos[:, 1] -= pos[:, 1].min()
    pos /= pos[:, 1].max()
    uv = read(primitive['attributes']['TEXCOORD_0'], 2)
    normal = read(primitive['attributes']['NORMAL'], 3)
    faces = read(primitive['indices'], 1).reshape(-1, 3).astype(np.int32)
    pbr = doc['materials'][primitive['material']]['pbrMetallicRoughness']
    tex = doc['textures'][pbr['baseColorTexture']['index']]
    image = Image.open(io.BytesIO(view(doc['images'][tex['source']]['bufferView'])))
    return pos, faces, uv, normal, np.asarray(image.convert('RGB'))


def raster_points(points, faces, uv, res):
    # Map texel centers to the new surface. Work in batches to bound memory.
    pixels = np.zeros((res, res, 3), np.float32)
    valid = np.zeros((res, res), bool)
    for start in range(0, len(faces), 1000):
        tri = faces[start:start+1000]
        xy = uv[tri] * res - .5
        low = np.ceil(xy.min(axis=1)).astype(int).clip(0, res-1)
        wh = (np.floor(xy.max(axis=1)).astype(int).clip(0, res-1) - low + 1).clip(min=0)
        sizes = wh[:, 0] * wh[:, 1]
        idx = np.repeat(np.arange(len(tri)), sizes)
        off = np.arange(len(idx)) - (np.cumsum(sizes)-sizes)[idx]
        x = low[idx, 0] + off % wh[idx, 0]
        y = low[idx, 1] + off // wh[idx, 0]
        a, b, c = xy.transpose(1, 2, 0)
        bx, by = b - a
        cx, cy = c - a
        den = bx*cy - by*cx
        den[den == 0] = np.nan
        dx, dy = x - a[0, idx], y - a[1, idx]
        u = (dx*cy[idx] - dy*cx[idx]) / den[idx]
        v = (dy*bx[idx] - dx*by[idx]) / den[idx]
        keep = (u >= 0) & (v >= 0) & (u + v <= 1)
        bc = np.column_stack((1-u-v, u, v))[keep]
        x, y = x[keep], y[keep]
        pixels[y, x] = np.einsum('ij,ijk->ik', bc, points[tri[idx[keep]]])
        valid[y, x] = True
    return pixels[valid], valid


def remesh(p, f, count):
    # Closed voxel hull discards the internal layers of generated hair and
    # clothing. Sample each source triangle at sub-voxel intervals.

    scale = 420
    origin = p.min(axis=0).astype(float) - 5.0 / scale
    v = (p-origin) * scale
    solid = np.zeros(v.max(axis=0).astype(int) + 6, dtype=bool)
    edges = np.linalg.norm(v[f]-v[f[:,[1,2,0]]], axis=-1).max(axis=1)
    steps = np.ceil(edges*1.65).astype(int).clip(min=1)
    for n in np.unique(steps):
        ii,jj = np.tril_indices(n+1)
        bary = np.column_stack((n-ii, ii-jj, jj))/n
        t = f[steps==n]
        for start in range(0,len(t),10000):
            points = np.einsum('ab,dbc->dac',bary,v[t[start:start+10000]])
            solid[tuple(points.reshape(-1,3).astype(int).T)] = True
    solid = ndimage.binary_closing(solid, iterations=2)
    solid = ndimage.binary_fill_holes(solid)
    volume = ndimage.gaussian_filter(solid.astype(np.float32), sigma=1.15)
    vertices, start_faces = mcubes.marching_cubes(volume, .685)
    vertices = (vertices+.5) / scale + origin
    start_faces = start_faces[:, ::-1].copy()
    del volume, solid
    pos, triangles = fast_simplification.simplify(vertices, start_faces.astype(np.int32),
                                                 target_count=count, agg=5)
    pos, triangles = pos.astype(np.float32), triangles.astype(np.uint32)
    a, b, c = pos[triangles].transpose(1, 0, 2)
    triangles = triangles[np.linalg.norm(np.cross(b-a, c-a), axis=1) > 1e-9]
    used, index = np.unique(triangles.ravel(), return_inverse=True)
    return pos[used], index.reshape(-1, 3).astype(np.uint32)


def bake(name, count, resolution):
    p, f, uv, normal, image = load_raw(SOURCES / (name + '.glb'))
    pos, triangles = remesh(p, f, count)
    atlas = xatlas.Atlas()
    atlas.add_mesh(pos, triangles)
    options = xatlas.PackOptions()
    options.resolution = resolution
    options.padding = 6
    atlas.generate(pack_options=options)
    if atlas.atlas_count != 1:
        raise ValueError('Expected one atlas')
    remap, faces, tex = atlas[0]
    if len(remap) >= 65536:
        raise ValueError('Mesh exceeds the 16-bit index budget')
    # Project the original albedo over the entire surface, including under sleeves,
    # between fingers and behind the ears. Use source normals for a smooth silhouette.
    samples, valid = raster_points(pos[remap], faces, tex, resolution)
    _, fi, bary = pcu.closest_points_on_mesh(np.concatenate([pos, samples]), p, f)
    interpolate = lambda a, sl: np.einsum('ij,ijk->ik', bary[sl], a[f[fi[sl]]])
    nrm = interpolate(normal, slice(len(pos)))
    approx = pcu.estimate_mesh_vertex_normals(pos, triangles.astype(np.int32))
    if np.nanmean((approx*nrm).sum(axis=1)) < 0:
        faces = faces[:,::-1].copy()
        triangles = triangles[:,::-1].copy()
        approx *= -1
    invalid = ~np.isfinite(approx).all(axis=1) | (np.linalg.norm(approx, axis=1) < .5)
    approx[invalid] = nrm[invalid]
    ok = np.sum(nrm * approx, axis=1) > .65
    nrm[~ok] = approx[~ok]
    nrm = .5 * nrm + .5 * approx
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    coords = interpolate(uv, slice(len(pos), None))[:, ::-1].T * np.array(image.shape[:2])[:, None] - .5
    rgb = np.zeros((resolution, resolution, 3), np.uint8)
    for c in range(3):
        rgb[:, :, c][valid] = ndimage.map_coordinates(image[:, :, c], coords, order=1, mode='nearest')
    # Extend edges for mipmaps so adjacent charts do not leave dark lines in motion.
    rgb[valid] = embroider(name, samples, rgb[valid])
    nearest = ndimage.distance_transform_edt(~valid, return_indices=True, return_distances=False)
    rgb = rgb[tuple(nearest)]

    im = Image.fromarray(rgb).filter(ImageFilter.UnsharpMask(1.05, 42, 3))
    return dict(pos=pos, tri=triangles, nrm=nrm, remap=remap, faces=faces, tex=tex, image=im)


def embroider(name, points, rgb):
    """Thread, hems and a lotus motif. Work in rest space across UV seams."""
    x, y, z = points.T
    if name in ('chu_bay', 'di_sau'):
        # A few small patches on the trousers were painted as bare skin in the
        # original texture. Retain the exposed ankle below each trouser hem.
        hem, cloth = (.060, (63, 45, 39)) if name == 'chu_bay' else (.063, (46, 39, 35))
        leg = (y > hem) & (y < .163) & (np.abs(x) < .144)
        blend = smooth(77, 107, rgb[:, 0].astype(float)) * leg
        # Retain shading across the folds of the cuff as the ankle turns.
        tone = .91 + .14*smooth(hem, hem+.024, y) + .036*np.cos(142*x)
        rgb[:] = rgb * (1 - blend[:, None]) + np.array(cloth) * (blend*tone)[:, None]
        stitch = leg & (np.abs(y-hem-.010) < .0011)
        rgb[stitch] = rgb[stitch] * .81 + np.array((104,82,71)) * .19
        return rgb
    if name not in ('ut_vy', 'ba_tu'):
        return rgb
    front = (z > .085) & (abs(x) < .127)
    apron = front & (y > .17) & (y < .38) & (rgb[:, 1] > rgb[:, 0])

    def paint(mask, color, opacity=.85):
        rgb[mask] = rgb[mask] * (1 - opacity) + np.array(color)*opacity

    def petal(cx, cy, w, h, angle, color):
        u = (x-cx)*np.cos(angle) + (y-cy)*np.sin(angle)
        v = (y-cy)*np.cos(angle) - (x-cx)*np.sin(angle)
        paint(apron & ((u/w)**2 + (v/h)**2 < 1), color)

    if name == 'ut_vy':
        gold, mint = (255, 206, 117), (146, 222, 188)
        paint(apron & (abs(y-.192-.23*x*x) < .004), mint, .69)
        paint(apron & (abs(y-.203-.23*x*x) < .0016), gold)
        paint(apron & (abs(y-.364) < .0022), gold)
        for sign in [-1,1]:
            petal(.026*sign, .244, .006, .017, -sign*1.40, mint)
            petal(.019*sign, .262, .008, .019, -sign*.925, gold)
        petal(0,.274,.009,.021,0,(255,242,178))
        petal(0,.242,.005,.005,0,gold)
        buttons = [.4,.457,.515]
    else:
        buttons = [.311,.38,.447,.514,.571]
    for cy in buttons:
        radius = np.hypot(x-.006, y-cy)
        paint(front & (radius < .009), (130,65,29), .66)
        paint(front & (radius < .007), (252,177,77))
        paint(front & (radius < .005) & (y > cy-.001), (255,231,161))
    return rgb


# Shoulder and elbow centers in the normalized rest pose, neck height, waist depth.
LANDMARKS = {
    'ut_vy':       ((.106, .501, .020), (.183, .414, .023), .565, .031),
    'ba_tu':       ((.116, .537, .019), (.198, .449, .024), .607, .022),
    'di_sau':      ((.101, .539,-.004), (.18, .449, -.006), .607, .006),
    'chu_bay':     ((.115, .544, .015), (.201, .449, .018), .613, .018),
    'guest_elder': ((.108, .517, .012), (.19, .429, .016), .583, .013),
    'guest_lan':   ((.102, .51,  .023), (.182, .419, .025), .571, .034),
    'guest_mai':   ((.104, .514,-.007), (.185, .419,-.008), .582, .003),
}


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


def rig(name, p, tri):
    shoulder, elbow, neck, depth = LANDMARKS[name]
    x, y, z = p.T
    side = np.abs(x)
    sx, sy, sz = shoulder
    ex, ey, ez = elbow
    head = smooth(neck-.018, neck+.015, y)
    # Keep hanging hair, braids and the woven hat with their respective parent.
    if name == 'guest_lan':
        head[(y > .48) & ((z < -.052) | (side > .156) & (y > .512))] = 1
    elif name == 'guest_mai':
        head[(y > .45) & (side > .119) & (z < -.055)] = 1
    elif name in ('ut_vy', 'guest_elder'):
        head[(y > .515) & (z < -.06)] = 1
    # The arm boundary follows the diagonal of the sleeve, away from the hem.
    border = sx - .007 + .19*(sy-y) + .49*np.maximum(0, sy-y-.103)
    sleeve = smooth(-.023, .023, side - border) * (1-smooth(sy+.027, sy+.06, y))
    sleeve *= 1-smooth(.052, .078, np.abs(z-sz))*(1-smooth(.135, .195, side))
    if name == 'chu_bay':
        hat = (y < .71) & (y > .31) & (z < -.09)
        sleeve[hat] = head[hat] = 0
    # Offset the palm centre for hands angled towards the camera. The grouped
    # fingers bend at the knuckles and middle joints, with the thumb left free.
    palm_z = {'ba_tu': .017, 'di_sau': .024, 'chu_bay': .029, 'guest_elder': -.009}.get(name, 0.)
    bend = smooth(-.047, .047, (side-ex)*.67 - (y-ey)*.74)
    wx, wy = ex + .059, ey - .064
    wrist = smooth(-.017, .017, (side-wx)*.67 - (y-wy)*.74)
    along = ((side-wx) - (y-wy)) * .7071
    across = ((side-wx) + (y-wy)) * .7071
    thumb = (1-smooth(-.029, -.011, across)) * smooth(.007, .032, z-ez-palm_z)
    fingers = smooth(.023, .049, along)*(1-thumb)
    tips = smooth(.051, .075, along)
    ankle = 1-smooth(.05,.083,y)
    arm = sleeve*(1-head)
    trunk = 1-head-arm
    legs = trunk * (1-smooth(.223, .343, y))
    if name == 'ut_vy':
        # Two independent cloth panels. Include the inward-facing hem but not
        # sandals or the beneath-apron trousers, even with similar Z values.
        fabric = trunk*smooth(.145,.178,y)*(1-smooth(.262,.352,y))*(1-smooth(.102,.136,side))
        front = fabric*smooth(.089,.119,z+.66*x*x)
        back = fabric*(1-smooth(-.055,-.035,z-.58*x*x))
        trunk -= front+back
        legs = trunk*(1-smooth(.223, .343, y))
    knee = 1-smooth(.118, .204, y)
    chest = (trunk-legs) * smooth(.30,.415,y)
    bones = [('Hips', -1, (0,.292,depth)), ('Body',0,(0,.417,depth)), ('Head',1,(0,neck,depth))]
    weights = [np.maximum(0,trunk-legs-chest), chest, head]
    if name == 'ut_vy':
        bones.extend([('ApronFront',0,(0,.3,depth)), ('ApronBack',0,(0,.3,depth))])
        weights.extend([front,back])
    for sign, suffix in ((-1,'L'), (1,'R')):
        parent = len(bones)
        bones.extend([('Arm'+suffix,1,(sx*sign,sy,sz)), ('Forearm'+suffix,parent,(ex*sign,ey,ez)),
                      ('Leg'+suffix,0,(.07*sign,.292,depth)), ('Shin'+suffix,parent+2,(.07*sign,.16,depth)),
                      ('Hand'+suffix,parent+1,(wx*sign,wy,ez+palm_z)), ('Foot'+suffix,parent+3,(.07*sign,.065,depth)),
                      ('Fingers'+suffix,parent+4,((wx+.022)*sign,wy-.031,ez+palm_z)),
                      ('Tips'+suffix,parent+6,((wx+.041)*sign,wy-.048,ez+palm_z))])
        a = arm*(x*sign>0)
        leg = legs*(x*sign>0)
        weights.extend([a*(1-bend), a*bend*(1-wrist), leg*(1-knee), leg*knee*(1-ankle),
                        a*bend*wrist*(1-fingers), leg*knee*ankle,
                        a*bend*wrist*fingers*(1-tips), a*bend*wrist*fingers*tips])
        if name in ('guest_lan', 'guest_mai'):
            # Independently weighted hair tips trail the head as it turns.
            locks = head * (x*sign > 0) * (1-smooth(.535, .672, y))
            if name == 'guest_mai':
                locks *= smooth(.096, .16, side) * (1-smooth(-.060,-.033,z))
            else:
                locks *= np.maximum(smooth(.149,.185,side), 1-smooth(-.098,-.069,z))
            bones.append(('Hair'+suffix,2,(sign*.152,.647,-.092)))
            weights[2] -= locks
            weights.append(locks)
    # Smooth over connected neighbours before UV splitting. Both sides of a seam
    # receive identical weights, even in a deep elbow bend or a swimming pose.
    i, j = tri.ravel(), tri[:, [1,2,0]].ravel()
    graph = sparse.csr_matrix((np.ones(len(i)), (i,j)), (len(p),len(p)))
    graph = graph + graph.T
    average = sparse.diags(1/np.maximum(1,graph.sum(axis=1).A1)) @ graph
    w = np.maximum(np.column_stack(weights), 0)
    for _ in range(3):
        w = .55*w + .45*(average @ w)
    # Decimation occasionally leaves coincident vertices on separate fans.
    # Give those copies exactly the same influences before quantizing.
    _, groups, counts = np.unique(p, axis=0, return_inverse=True, return_counts=True)
    for duplicate in np.flatnonzero(counts > 1):
        copies = groups.reshape(-1) == duplicate
        w[copies] = w[copies].mean(axis=0)
    joints = np.argsort(-w,axis=1)[:,:4]
    w = np.take_along_axis(w,joints,axis=1)
    if np.any(w.sum(axis=1) <= 0):
        raise ValueError('Unbound vertex in ' + name)
    w = np.rint(w*255 / w.sum(axis=1,keepdims=True)).astype(int)
    w[:,0] += 255-w.sum(axis=1)
    if set(joints[w > 0]) != set(range(len(bones))):
        raise ValueError('Unused joint in ' + name)
    joints[w == 0] = 0
    p[:,2] -= depth
    bones = [(key, parent, (bx,by,bz-depth)) for key,parent,(bx,by,bz) in bones]
    return bones, joints.astype('u1'), w.astype('u1')


def encode(name, pos, tri, nrm, remap, faces, tex, image):
    if not np.isfinite(nrm).all() or np.min(np.linalg.norm(nrm,axis=1)) < .99:
        raise ValueError('Invalid vertex normals')
    bones, joints, weights = rig(name, pos, tri)
    vertices = pos[remap]
    views, accessors = [], []
    binary = bytearray()
    def view(data, target=None):
        spec = {'buffer':0, 'byteOffset':len(binary), 'byteLength':len(data)}
        if target:
            spec['target'] = target
        views.append(spec)
        binary.extend(data)
        binary.extend(bytes(-len(binary) % 4))
        return len(views)-1

    def add(data, kind, target=34962, **spec):
        component = {'uint8':5121, 'uint16':5123, 'float32':5126}[str(data.dtype)]
        accessors.append(dict(bufferView=view(data.tobytes(),target), componentType=component,
                              count=len(data), type=kind, **spec))
        return len(accessors)-1

    attrs = {'POSITION':add(vertices, 'VEC3', min=vertices.min(0).tolist(), max=vertices.max(0).tolist()),
             'NORMAL':add(nrm[remap], 'VEC3'),
             'TEXCOORD_0':add(np.rint(tex*65535).astype('<u2'), 'VEC2', normalized=True),
             'JOINTS_0':add(joints[remap], 'VEC4'),
             'WEIGHTS_0':add(weights[remap], 'VEC4', normalized=True)}
    indices = add(faces.ravel().astype('<u2'), 'SCALAR', 34963)
    nodes = [{'name':'MarketCharacter', 'mesh':0, 'skin':0}]
    inverse = np.tile(np.eye(4, dtype='<f4'), (len(bones),1,1))
    for k,(bone, parent, pivot) in enumerate(bones):
        origin = bones[parent][2] if parent >= 0 else (0,0,0)
        if parent >= 0:
            nodes[parent+1].setdefault('children',[]).append(len(nodes))
        nodes.append({'name':bone, 'translation':(np.array(pivot)-origin).tolist()})
        inverse[k,3,:3] = -np.array(pivot)
    if name == 'ut_vy':
        nodes[2]['children'].append(len(nodes))
        nodes.append({'name':'HandAnchor', 'translation':[0,-.007,.26]})
    skin = dict(joints=list(range(1,len(bones)+1)), skeleton=1, inverseBindMatrices=add(inverse,'MAT4',None))
    jpeg = io.BytesIO()
    image.save(jpeg, 'JPEG', quality=93, optimize=True, subsampling=0)
    texture = view(jpeg.getvalue())
    doc = dict(asset={'version':'2.0','generator':'Cho Noi'}, scene=0, scenes=[{'nodes':[0,1]}],
               nodes=nodes, skins=[skin], meshes=[{'primitives':[dict(attributes=attrs,indices=indices,material=0)]}],
               materials=[dict(name='market_'+name,pbrMetallicRoughness=dict(baseColorTexture={'index':0},
                               metallicFactor=0,roughnessFactor=.87))],
               textures=[{'source':0}], images=[dict(bufferView=texture,mimeType='image/jpeg')],
               buffers=[{'byteLength':len(binary)}], bufferViews=views, accessors=accessors)
    meta = json.dumps(doc,separators=(',',':'),allow_nan=False).encode()
    meta += b' ' * (-len(meta)%4)
    return (struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(binary),len(meta),b'JSON') + meta
            + struct.pack('<I4s',len(binary),b'BIN\x00') + binary)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('names', nargs='*', help='Character names without .glb, default all')
    args = parser.parse_args()
    for name in args.names or LANDMARKS:
        if name not in LANDMARKS:
            parser.error(f'No joint landmarks for {name}')
        settings = {'ut_vy': (26000, 1536), 'ba_tu': (18500, 1536)}
        mesh = bake(name, *settings.get(name, (15500, 1280)))
        data = encode(name, **mesh)
        OUTPUT.mkdir(exist_ok=True, parents=True)
        (OUTPUT / (name + '.glb')).write_bytes(data)
        print(f'{name}  {len(mesh["tri"]):,} triangles  {len(data) / 1024:.0f} KiB', flush=True)


if __name__ == '__main__':
    main()
