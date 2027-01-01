"""The packaged game must load all painted actors without the large source files."""
import contextlib
import io
import hashlib
import json
import math
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'chonoi' / 'web' / 'assets3d'
MANIFEST = json.loads((ASSETS / 'manifest.json').read_text(encoding='utf-8'))
ROLES = {
    'ut_vy_river': 'ut_vy', 'ut_vy_quan': 'ut_vy', 'ba_tu': 'ba_tu',
    'guest_woman': 'di_sau', 'guest_man': 'chu_bay', 'guest_elder': 'guest_elder',
    'guest_young_woman': 'guest_lan', 'guest_girl_mai': 'guest_mai',
}


class TestCharacters(unittest.TestCase):
    def test_cast(self):
        models = MANIFEST['models']
        for key, name in ROLES.items():
            spec = models[key]
            if spec.get('rig'):
                self.assertEqual(name, 'ut_vy')
                self.assertEqual(spec['rig']['contract'], 'cho-noi-character-rig')
                self.assertEqual(spec['rig']['schema'], 2)
                self.assertEqual(spec['file'], 'characters/ut_vy_hands_v2.glb')
            else:
                self.assertEqual(spec['file'], 'characters/' + name + '.glb')
            self.assertTrue(spec['external'] and spec['preservePivot'])
        self.assertEqual(models['ut_vy_river']['targetHeight'], models['ut_vy_quan']['targetHeight'])
        self.assertEqual(models['guest_young_woman']['targetHeight'], models['ut_vy_quan']['targetHeight'])
        self.assertLess(models['guest_girl_mai']['targetHeight'], models['guest_young_woman']['targetHeight'])
        files = {ASSETS / models[role]['file'] for role in ROLES}
        self.assertEqual(len(files), 7)
        self.assertLess(sum(path.stat().st_size for path in files), 9 * 1024 * 1024)

    def test_baked_skins(self):
        for name in sorted(set(ROLES.values())):
            with self.subTest(name=name):
                self._check_model(name)

    def _check_model(self, name):
        role = next(role for role, source in ROLES.items() if source == name)
        entry = MANIFEST['models'][role]
        rig2 = bool(entry.get('rig'))
        raw = (ASSETS / entry['file']).read_bytes()
        metadata = None
        if rig2:
            metadata = json.loads((ASSETS / entry['rig']['metadata']).read_text(encoding='utf-8'))
            self.assertEqual((metadata['contract'], metadata['schema'], metadata['revision']),
                             ('cho-noi-character-rig', 2, '007-r2'))
            self.assertEqual(metadata['asset']['sha256'], hashlib.sha256(raw).hexdigest())
            self.assertEqual(metadata['bodyProfile'], 'vy-legacy-body-1')
            self.assertEqual(metadata['animation'], {'mode': 'procedural', 'clips': [], 'clipMap': {}})
            self.assertLessEqual(len(raw), 2 * 1024 * 1024)
        header = struct.unpack_from('<4sIII4s', raw)
        self.assertEqual(header[:3], (b'glTF', 2, len(raw)))
        self.assertEqual(header[4], b'JSON')
        start = 20 + header[3]
        doc = json.loads(raw[20:start])
        data = memoryview(raw)[start+8:]
        self.assertEqual(struct.unpack_from('<I4s', raw, start), (len(data), b'BIN\0'))
        self.assertEqual(doc['buffers'], [{'byteLength': len(data)}])

        def view(index):
            spec = doc['bufferViews'][index]
            offset, size = spec.get('byteOffset', 0), spec['byteLength']
            self.assertEqual(offset % 4, 0)
            self.assertLessEqual(offset+size, len(data))
            return data[offset:offset+size]

        def attribute(index, fmt):
            accessor = doc['accessors'][index]
            spec = doc['bufferViews'][accessor['bufferView']]
            data = view(accessor['bufferView'])
            stride = spec.get('byteStride', struct.calcsize('<'+fmt))
            values = [struct.unpack_from('<'+fmt, data, accessor.get('byteOffset', 0)+i*stride)
                      for i in range(accessor['count'])]
            self.assertEqual(len(values), accessor['count'])
            return values

        texture = doc['images'][0]
        self.assertEqual(texture['mimeType'], 'image/jpeg')
        self.assertEqual(view(texture['bufferView'])[:2], b'\xff\xd8')
        self.assertEqual(doc['materials'][0]['name'], 'market_' + name)
        skin = doc['skins'][0]
        bones = [doc['nodes'][j] for j in skin['joints']]
        expected = {'Hips', 'Body', 'Head'}
        for part in ['Arm', 'Forearm', 'Hand', 'Fingers', 'Tips', 'Leg', 'Shin', 'Foot']:
            expected.update([part+'L', part+'R'])
        if name == 'ut_vy':
            expected.update(['ApronFront', 'ApronBack'])
        if name in ('guest_lan', 'guest_mai'):
            expected.update(['HairL', 'HairR'])
        if rig2:
            expected.difference_update({'FingersL', 'FingersR', 'TipsL', 'TipsR'})
            expected.update(f'{finger}_{joint:02d}.{side}' for side in 'LR'
                            for finger in ('thumb', 'index', 'middle', 'ring', 'little')
                            for joint in range(1, 4))
            self.assertEqual(len(bones), 47)
        self.assertEqual({bone['name'] for bone in bones}, expected)
        # Inverse bind matrices cancel each bone's complete rest translation.
        bind = attribute(skin['inverseBindMatrices'], '16f')
        self.assertEqual(len(bind), len(bones))
        parents = {child: i for i, node in enumerate(doc['nodes']) for child in node.get('children', [])}
        rest = {}
        def multiply(a, b):
            return [sum(a[k*4+r]*b[c*4+k] for k in range(4)) for c in range(4) for r in range(4)]
        def matrix(index):
            if index in rest:
                return rest[index]
            node = doc['nodes'][index]
            x, y, z, w = node.get('rotation', [0, 0, 0, 1])
            sx, sy, sz = node.get('scale', [1, 1, 1])
            tx, ty, tz = node.get('translation', [0, 0, 0])
            local = node.get('matrix', [(1-2*y*y-2*z*z)*sx, (2*x*y+2*z*w)*sx, (2*x*z-2*y*w)*sx, 0,
                                      (2*x*y-2*z*w)*sy, (1-2*x*x-2*z*z)*sy, (2*y*z+2*x*w)*sy, 0,
                                      (2*x*z+2*y*w)*sz, (2*y*z-2*x*w)*sz, (1-2*x*x-2*y*y)*sz, 0, tx, ty, tz, 1])
            rest[index] = multiply(matrix(parents[index]), local) if index in parents else local
            return rest[index]
        for index, inverse in zip(skin['joints'], bind):
            product = multiply(matrix(index), inverse)
            for i, value in enumerate(product):
                self.assertAlmostEqual(value, 1 if i % 5 == 0 else 0, places=5)
        mesh = doc['meshes'][0]['primitives'][0]
        attr = mesh['attributes']
        positions = attribute(attr['POSITION'], '3f')
        normals = attribute(attr['NORMAL'], '3f')
        joint_format = {5121: '4B', 5123: '4H'}[doc['accessors'][attr['JOINTS_0']]['componentType']]
        weight_type = doc['accessors'][attr['WEIGHTS_0']]['componentType']
        joints = attribute(attr['JOINTS_0'], joint_format)
        weights = attribute(attr['WEIGHTS_0'], {5121: '4B', 5123: '4H', 5126: '4f'}[weight_type])
        denominator = {5121: 255, 5123: 65535, 5126: 1}[weight_type]
        if weight_type != 5126:
            self.assertTrue(doc['accessors'][attr['WEIGHTS_0']]['normalized'])
        if not rig2:
            self.assertEqual((joint_format, weight_type), ('4B', 5121))
        self.assertTrue(all(len(a) == len(positions) for a in (normals, joints, weights)))
        self.assertTrue(all(math.isfinite(n) for point in positions for n in point))
        self.assertTrue(all(abs(math.hypot(*v)-1) < 1e-4 for v in normals))
        self.assertTrue(all(abs(sum(w)/denominator-1) < 1e-4 for w in weights))
        self.assertTrue(all(math.isfinite(v) and 0 <= v <= denominator for w in weights for v in w))
        used = {j for ids, w in zip(joints, weights) for j, amount in zip(ids, w) if amount}
        self.assertEqual(used, set(range(len(bones))))
        # Skinning must not tear the edges of split UV charts.
        seams = {}
        for xyz, ids, w in zip(positions, joints, weights):
            self.assertEqual(seams.setdefault(xyz, (ids, w)), (ids, w))
        indices = attribute(mesh['indices'], {5123: 'H', 5125: 'I'}[doc['accessors'][mesh['indices']]['componentType']])
        self.assertLess(max(indices)[0], len(positions))
        self.assertEqual(len(indices) % 3, 0)
        self.assertLessEqual(len(indices)//3, 26000)
        if rig2:
            self.assertLessEqual(len(positions), 20000)
            self.assertEqual(len(doc['skins']), 1)
            self.assertEqual(len(doc['meshes']), 1)
            self.assertEqual(len(doc['meshes'][0]['primitives']), 1)
            self.assertEqual(len(doc['materials']), 1)
            self.assertEqual(len(doc['textures']), 1)
            self.assertFalse(doc.get('animations'))
            mask = attribute(attr['_CHONOI_SKIN'], 'f')
            self.assertEqual(len(mask), len(positions))
            self.assertTrue(all(math.isfinite(v[0]) and 0 <= v[0] <= 1 for v in mask))
            self.assertEqual(metadata['budgets']['bytes'], len(raw))
            self.assertEqual(metadata['budgets']['triangles'], len(indices)//3)
            self.assertEqual(metadata['budgets']['vertices'], len(positions))

    def test_scenery_generator_keeps_all_external_models(self):
        from tools import generate_3d_assets as generator
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            path = output / 'manifest.json'
            path.write_text(json.dumps(MANIFEST), encoding='utf-8')
            with mock.patch.object(generator, 'OUT_DIR', output), contextlib.redirect_stdout(io.StringIO()):
                generator.main()
            rebuilt = json.loads(path.read_text(encoding='utf-8'))
            self.assertEqual(rebuilt['models'], MANIFEST['models'])
            for key in ROLES:
                self.assertFalse((output / (key + '.glb')).exists())


if __name__ == '__main__':
    unittest.main()
