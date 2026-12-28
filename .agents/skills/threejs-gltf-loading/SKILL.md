---
name: threejs-gltf-loading
description: >
  Loads glTF/GLB models into Quán Ăn Chợ Nổi's offline three.js r160.1 (WebGL2) renderer and
  plays their skeletal animations: vendored GLTFLoader, asset-registry manifest normalization,
  AnimationMixer cross-fades and SkinnedMesh cloning. Use when a model is invisible, mis-scaled
  or floating, animations never play, or clones share one skeleton. Adapted from
  awesome-gamedev-agent-skills for offline r160.1 (no CDN/WebGPU/Draco decoders).
---

> **Modified Notice (Apache 2.0 §4b):** Adapted from `gamedev-skills/awesome-gamedev-agent-skills`
> (`skills/web-engines/threejs-gltf-loading`) to match *Quán Ăn Chợ Nổi*'s pinned offline
> **three.js r160.1 (WebGL2)** stack (`chonoi/web/vendor/`, no bundler/CDN/WebGPU).

# three.js glTF loading (Offline r160.1)

Loads `.glb` models into `chonoi/web/render3d/` via the vendored `GLTFLoader` and
`chonoi/web/render3d/asset-registry.js`, and drives skeletal animations.

## Project constraints (`Quán Ăn Chợ Nổi`)

- **Pinned release:** offline **three.js r160.1** in `chonoi/web/vendor/three.module.min.js`
  and `chonoi/web/vendor/GLTFLoader.js`. Do **not** import from CDN, `three/addons/...`,
  `WebGPURenderer`, or `THREE.Timer` (added in r183; pass frame `dt` in seconds instead).
- **Offline format:** no DRACO, KTX2, or Meshopt decoders are vendored. Export standard
  uncompressed `.glb` with embedded JPEG/PNG textures (e.g. via `tools/process_hunyuan_glb.mjs`
  or `tools/import_glb.py`) and register entries in `chonoi/web/assets3d/manifest.json`.
- **SkinnedMesh rules in r160.1 (`asset-registry.js`):**
  1. Always call `model.updateMatrixWorld(true)` **before** `new THREE.Box3().setFromObject(model)`,
     otherwise uninitialized bone matrices produce wrong height and `min.y`.
  2. Clone skinned models with `cloneWithSkeleton` passing `srcMesh.bindMatrix.clone()` (never
     `node.matrixWorld`).
  3. Set `frustumCulled = false` on every `SkinnedMesh` so bone animation never pops out of view.

## When to use

- Importing a model or character, inspecting its node hierarchy, playing or blending clips,
  spawning many copies of an animated enemy, or fixing a model that does not appear.
- Files are `.gltf` / `.glb`, or code imports `GLTFLoader`, `DRACOLoader` or `KTX2Loader`
  from `three/addons/loaders/...`.
- Not for the renderer, camera and loop (`threejs-scene-setup`), the model's lighting and
  materials (`threejs-materials-lighting`), or modelling and export settings in a DCC tool.

## Workflow

1. **Inspect the file before writing loader code** when `gltf-transform` is available:
   `npx @gltf-transform/cli inspect model.glb` lists meshes, extensions (for example
   `KHR_draco_mesh_compression`, `EXT_meshopt_compression`, `KHR_texture_basisu`), clips and
   texture sizes. Each listed compression extension needs its decoder attached.
2. **Load with `GLTFLoader`** (`loadAsync` in async code). The result has `gltf.scene`, the
   root `Object3D`, and `gltf.animations`, an `AnimationClip[]`.
3. **Add `gltf.scene` and frame it.** glTF units are metres; log names and bounds to find
   the parts code will control.
4. **One `AnimationMixer` per animated root**, actions from `mixer.clipAction(clip)`, and
   `mixer.update(seconds)` every frame.
5. **Attach decoders** for the extensions found in step 1. Since r185 `DRACOLoader` and
   `KTX2Loader` find their bundled decoder files without a path.
6. **Verify** with [Verify](#verify).

## Patterns

### 1. Load and frame a model (offline r160.1)

```js
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

const gltf = await new GLTFLoader().loadAsync('./assets3d/ut_vy_hunyuan.glb');
const root = gltf.scene;
root.updateMatrixWorld(true);               // required before Box3 on SkinnedMesh in r160.1
scene.add(root);

const box = new THREE.Box3().setFromObject(root);
console.log('size (m):', box.getSize(new THREE.Vector3()).toArray());
console.log('clips:', gltf.animations.map((c) => c.name));
```

### 2. Play a clip (frame `dt` in seconds)

```js
const mixer = new THREE.AnimationMixer(gltf.scene);
const run = THREE.AnimationClip.findByName(gltf.animations, 'Run') ?? gltf.animations[0];
mixer.clipAction(run).play();

// Inside render loop (dt in seconds, clamped e.g. Math.min(dt, 0.05)):
mixer.update(dt);
```

### 3. Cross-fade between clips

```js
const actions = Object.fromEntries(gltf.animations.map((c) => [c.name, mixer.clipAction(c)]));
let current = actions.Idle;
current.play();

function transitionTo(name, duration = 0.3) {
  const next = actions[name];
  if (!next || next === current) return;
  next.reset().play();                      // rewind and clear an old fade
  current.crossFadeTo(next, duration, false);
  current = next;
}
```

### 4. Compressed geometry and textures (not vendored in this repo)

This repo ships **uncompressed `.glb`** offline (no DRACO/KTX2/Meshopt WASM decoders under
`chonoi/web/vendor/`). If an external model uses `KHR_draco_mesh_compression`,
`EXT_meshopt_compression`, or `KHR_texture_basisu`, decompress it offline before putting it
in `chonoi/web/assets3d/` (or vendor the matching `r160.1` decoders locally and point
`setDecoderPath` / `setTranscoderPath` at local relative folders).

### 5. Find a named part

```js
const wheels = [];
gltf.scene.traverse((node) => {
  if (node.name.startsWith('Wheel')) wheels.push(node);
});
// In the loop: for (const w of wheels) w.rotation.x += dt * 4;
```

### 6. Shrink a model without losing the parts code needs

```bash
# Meshopt, WebP textures at most 1024 px; no flattening, named joins or instancing.
npx @gltf-transform/cli optimize in.glb out.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 \
  --flatten false --join-named false --instance false
npx @gltf-transform/cli validate out.glb
```

`optimize` flattens the hierarchy and joins meshes, named ones included, by default. In a
model without animations it also replaces five or more nodes that use the same mesh
(identical copies count, because it deduplicates first) with one unnamed GPU-instanced node
(`EXT_mesh_gpu_instancing`). That cuts draw calls, but code that looks up `Wheel_FL` or
animates a door node then finds nothing. Keep the three flags above for any model that
code reaches into. Empty marker nodes (sockets, spawn points) are still pruned unless you
also pass `--join false --prune false`, and meshopt quantization moves the mesh of a named
node that has children onto a new unnamed child, so look that mesh up among the children.
The output needs `setMeshoptDecoder` (Pattern 4).

## Verify

1. **Syntax & manifest check**: `node tools/check_web.cjs` passes with 0 errors.
2. **File check** (optional when `gltf-transform` is installed): `npx @gltf-transform/cli validate model.glb`.
3. **Runtime visual & bone check**: launch `python -m chonoi.live --mode day`, inspect
   `window.__chonoiDebug` / browser console (`0` errors, `glbLoaded > 0`), and verify a
   real screenshot for height, ground contact, texture orientation, and animation motion.

## Gotchas

- **Model loads but nothing shows** → PBR materials with no light or environment (see
  `threejs-materials-lighting`), or the scale is off by 100 (a centimetre export). Log the
  bounding box from Pattern 1.
- **`gltf` is undefined outside the callback** → `load` is asynchronous. Use `loadAsync`,
  or assign shared references inside the callback.
- **Animation never moves** → `mixer.update` is not called each frame, it is given
  milliseconds, or `play()` was never called.
- **404 for `draco_*` or `basis_*` files, or a decode error** → the decoder files are not
  served, or come from another three.js release. Serve the copies from the installed
  `three` and point the loader at them.
- **`No DRACOLoader instance provided`**, **`setKTX2Loader must be called before loading
  KTX2 textures`** or **`setMeshoptDecoder must be called before loading compressed files`**
  → the file uses `KHR_draco_mesh_compression`, `KHR_texture_basisu` or meshopt
  compression; attach the decoder (Pattern 4).
- **`.hasFeature() called before the backend is initialized`** → `KTX2Loader.detectSupport`
  ran on a `WebGPURenderer` before `await renderer.init()` finished.
- **Adding the same model twice moves it** → an `Object3D` has one parent. Clone it, and use
  `SkeletonUtils.clone` for skinned meshes (see the reference).
- **Clones animate together, or only one moves** → a plain `.clone()` shares the skeleton;
  use `SkeletonUtils.clone` and a separate mixer per clone.
- **Named parts vanish after `gltf-transform optimize`** → the default flatten, join and
  instance steps merged them. Re-run with `--flatten false --join-named false --instance false`.
- **Baked offsets fight runtime control** → exporters can bake scale or rotation into child
  nodes. Dump names and local transforms first; re-parent a part under a fresh `Object3D`
  for a clean pivot, or ask for a re-export with applied transforms.

## References

- Read [`references/loaders-and-animation.md`](references/loaders-and-animation.md) for a
  `LoadingManager` progress bar across many loaders, spawning many animated enemies with
  `SkeletonUtils.clone`, `AnimationAction` looping and blending detail, decoder hosting
  notes, and exporter checklists to hand to an artist.

## Related skills

- `game-visuals`: lighting, materials, roughness, and visual look checks.
- `shader-programming`: custom GLSL shaders (`petit-shaders.js`).
- `performance-optimization`: triangle counts, draw calls, and GPU budgets.

## Version notes

Adapted for *Quán Ăn Chợ Nổi*'s vendored offline **three.js r160.1** (`chonoi/web/vendor/`)
from upstream `awesome-gamedev-agent-skills` (originally verified against three r187).
Avoid r181+ / r185+ APIs (`THREE.Timer`, `WebGPURenderer`, `DRACO_GLTF_CONFIG`) unless the
vendored library in `chonoi/web/vendor/` is explicitly upgraded.
