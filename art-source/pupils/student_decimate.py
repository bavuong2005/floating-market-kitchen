"""Run inside Blender in background with factory settings. Geometry only, no rig."""
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from student_glb import KINDS, SOURCES, normalize, read_glb


def collapse(kind, output, target):
    p, faces, uv, source_normals, _, _ = read_glb(SOURCES / (kind+'.glb'))
    normalize(p)
    # Weld exact duplicates for collapse. Keep per-corner UVs and split again
    # only at actual seams when writing the GLB. No voxel dilation across limbs.
    pos, source, remap = np.unique(p, axis=0, return_index=True, return_inverse=True)
    welded = remap.reshape(-1)[faces].astype(np.int32)
    # Each source has four zero-area triangles with repeated positions at a seam.
    valid = np.all(welded != welded[:, [1,2,0]], axis=1)
    faces = faces[valid]
    vertices = welded[valid].ravel()
    mesh = bpy.data.meshes.new(kind)
    mesh.vertices.add(len(pos))
    mesh.vertices.foreach_set('co', pos.ravel())
    mesh.loops.add(len(vertices))
    mesh.loops.foreach_set('vertex_index', vertices)
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set('loop_start', np.arange(0, len(vertices), 3, dtype=np.int32))
    mesh.update(calc_edges=True)
    layer = mesh.uv_layers.new(name='UVMap')
    layer.uv.foreach_set('vector', uv[faces].ravel())
    mesh.update()
    obj = bpy.data.objects.new(kind, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    # Protect the shoulder, elbow, wrist and lower limb bands on the A-pose.
    x, y, z = pos.T
    arm = (abs(x) > .125) & (y > .25) & (y < .505) & (z > -.1)
    legs = (abs(x) < .136) & (y < .236) & (z > -.09)
    group = obj.vertex_groups.new(name='collapse')
    group.add(list(range(len(pos))), 1., 'REPLACE')
    face = (abs(x) < .17) & (y > .50) & (y < .71) & (z > .12)
    group.add(np.flatnonzero(arm | legs).tolist(), .84, 'REPLACE')
    group.add(np.flatnonzero(face).tolist(), .88, 'REPLACE')
    del p, uv, vertices, remap, welded
    print('Prepared source', kind, flush=True)
    smooth = obj.modifiers.new('Reduce scanner noise', 'SMOOTH')
    smooth.factor = .68
    smooth.iterations = 4
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    print('Smoothed high resolution mesh', flush=True)
    mod = obj.modifiers.new('Preserve silhouettes', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = target / len(faces)
    mod.use_collapse_triangulate = True
    mod.vertex_group = group.name
    mod.vertex_group_factor = .25
    bpy.ops.object.modifier_apply(modifier=mod.name)
    print('Applied collapse', flush=True)
    mesh = obj.data
    mesh.calc_loop_triangles()
    assert len(mesh.loops) == 3 * len(mesh.polygons)
    points = np.empty((len(mesh.vertices), 3), np.float32)
    normals = np.empty_like(points)
    loops = np.empty(len(mesh.loops), np.int32)
    coords = np.empty((len(mesh.loops), 2), np.float32)
    mesh.vertices.foreach_get('co', points.ravel())
    mesh.vertices.foreach_get('normal', normals.ravel())
    mesh.loops.foreach_get('vertex_index', loops)
    mesh.uv_layers.active.uv.foreach_get('vector', coords.ravel())
    # Use the nearest compatible source normal to keep the cheeks, collar and
    # long locks smooth. At thin folds prefer the collapsed surface over the
    # opposite side. All split UV copies receive the same normal.
    tree = KDTree(len(pos))
    # Do not feed a kd-tree the lexicographically sorted result of unique().
    for i in np.argsort(source):
        tree.insert(pos[i], int(i))
    print('Inserted source samples', flush=True)
    tree.balance()
    closest = np.array([tree.find(v)[1] for v in points])
    original = source_normals[source[closest]]
    same_side = (normals * original).sum(axis=1) > .64
    normals[same_side] = .82 * original[same_side] + .18 * normals[same_side]
    normals /= np.maximum(1e-8, np.linalg.norm(normals, axis=1, keepdims=True))
    normalize(points)
    np.savez(output / (kind+'.npz'), p=points, n=normals, f=loops.reshape(-1,3), uv=coords)
    print(kind, 'welded:', len(pos), '->', len(points), 'triangles:', len(mesh.polygons), flush=True)


if __name__ == '__main__':
    name, folder, *budget = sys.argv[sys.argv.index('--')+1:]
    assert name in KINDS
    collapse(name, Path(folder), int(budget[0]) if budget else 15600)
