"""The packaged game must load all painted actors without the large source files."""
import contextlib
import io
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
        raw = (ASSETS / 'characters' / (name + '.glb')).read_bytes()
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
            values = list(struct.iter_unpack('<'+fmt, view(accessor['bufferView'])))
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
        self.assertEqual({bone['name'] for bone in bones}, expected)
        # Inverse bind matrices cancel each bone's complete rest translation.
        bind = attribute(skin['inverseBindMatrices'], '16f')
        self.assertEqual(len(bind), len(bones))
        parents = {child: i for i, node in enumerate(doc['nodes']) for child in node.get('children', [])}
        rest = {}
        for index, inverse in zip(skin['joints'], bind):
            parent = rest[parents[index]] if index != skin['skeleton'] else (0, 0, 0)
            rest[index] = tuple(a+b for a, b in zip(parent, doc['nodes'][index]['translation']))
            for origin, offset in zip(rest[index], inverse[12:15]):
                self.assertAlmostEqual(origin+offset, 0, places=6)
        mesh = doc['meshes'][0]['primitives'][0]
        attr = mesh['attributes']
        positions = attribute(attr['POSITION'], '3f')
        normals = attribute(attr['NORMAL'], '3f')
        joints = attribute(attr['JOINTS_0'], '4B')
        weights = attribute(attr['WEIGHTS_0'], '4B')
        self.assertTrue(doc['accessors'][attr['WEIGHTS_0']]['normalized'])
        self.assertTrue(all(len(a) == len(positions) for a in (normals, joints, weights)))
        self.assertTrue(all(math.isfinite(n) for point in positions for n in point))
        self.assertTrue(all(abs(math.hypot(*v)-1) < 1e-4 for v in normals))
        self.assertTrue(all(sum(w) == 255 for w in weights))
        used = {j for ids, w in zip(joints, weights) for j, amount in zip(ids, w) if amount}
        self.assertEqual(used, set(range(len(bones))))
        # Skinning must not tear the edges of split UV charts.
        seams = {}
        for xyz, ids, w in zip(positions, joints, weights):
            self.assertEqual(seams.setdefault(xyz, (ids, w)), (ids, w))
        indices = attribute(mesh['indices'], 'H')
        self.assertLess(max(indices)[0], len(positions))
        self.assertEqual(len(indices) % 3, 0)
        self.assertLessEqual(len(indices)//3, 26000)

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
