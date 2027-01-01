import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { cloneWithSkeleton } from './asset-registry.js';

// Both meshes have their soles at y=0 and their crown at y=1. Use the same
// scene multiplier as Mai, whose unscaled targetHeight is 1.10.
export const PUPILS = { hoc_sinh_nam: 1.02, hoc_sinh_nu: 1.01 };
const kinds = Object.keys(PUPILS);

function freeSkeletons(root) {
  root.traverse(node => node.skeleton?.dispose());
}

function freeSource(root, shared) {
  const resources = new Set();
  freeSkeletons(root);
  root.traverse(node => {
    if (!node.isMesh) return;
    resources.add(node.geometry);
    for (const material of [].concat(node.material)) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture && value !== shared) resources.add(value);
    }
  });
  for (const resource of resources) {
    resource.dispose();
    if (resource.isTexture) resource.image?.close?.();
  }
}

// One lazy cache per restaurant. A lease owns its transforms, bones and pose
// controller. Geometry, base materials and atlases belong to this cache only.
export class StudentCast {
  constructor({ loader = new GLTFLoader(), adapter = () => import('./pupil-rig-adapter.js') } = {}) {
    this.loader = loader;
    this.adapter = adapter;
    this.templates = new Map();
    this.pool = new Map(kinds.map(kind => [kind, []]));
    this.active = new Set();
  }

  load() {
    if (this.ready || this.closed) return this.ready;
    const requests = kinds.map(async kind => {
      try {
        const url = new URL('../assets3d/students/' + kind + '.glb', import.meta.url);
        const { scene } = await this.loader.loadAsync(url.href);
        if (this.closed) return freeSource(scene);
        scene.traverse(node => {
          if (!node.isMesh) return;
          // The landing lies outside the roof shadow. Keep the contact AO
          // on the steps and skip sampling the overhead shadow map here.
          node.receiveShadow = false;
          if (node.isSkinnedMesh) node.frustumCulled = false;
          // The steps are beyond the lanterns. A one-texel irradiance map
          // keeps the uniform, skin and rigged eyelids in the same light.
          if (node.material?.isMeshStandardMaterial) {
            this.fill ??= new THREE.DataTexture(new Uint8Array([255, 242, 230, 255]), 1, 1);
            this.fill.needsUpdate = true;
            node.material.lightMap = this.fill;
            node.material.lightMapIntensity = 1.75;
          }
        });
        this.templates.set(kind, scene);
      } catch (error) {
        console.warn('[students] ' + kind, error);
      }
    });
    // Finish *both* requests before choosing a fallback. A slow second asset
    // must never change the appearance of a pupil already on the steps.
    this.ready = Promise.all(requests).then(async () => {
      if ([...this.templates.values()].some(root => root.getObjectByProperty('isSkinnedMesh', true)) && !this.closed) {
        // Only the verified skinned package needs the optional adapter.
        try { this.bind = (await this.adapter()).bindPupil; }
        catch (error) { console.warn('[students] adapter', error); }
      }
      this.loaded = !this.closed && this.templates.size > 0;
    });
    return this.ready;
  }

  take(id, requested) {
    if (!this.loaded) return null;
    const kind = this.templates.has(requested) ? requested : this.templates.keys().next().value;
    let lease = this.pool.get(kind).pop();
    if (!lease) {
      const model = cloneWithSkeleton(this.templates.get(kind));
      const root = new THREE.Group();
      root.add(model);
      lease = { root, model, kind };
      if (this.bind && model.getObjectByProperty('isSkinnedMesh', true)) {
        try { lease.rig = this.bind(model, kind); }
        catch (error) { console.warn('[students] bind ' + kind, error); }
      }
    }
    lease.id = lease.root.name = id;
    this.active.add(lease);
    return lease;
  }

  release(lease) {
    if (!this.active.delete(lease)) return;
    lease.root.removeFromParent();
    lease.root.rotation.set(0, 0, 0);
    lease.root.position.set(0, 0, 0);
    lease.rig?.reset();
    const pool = this.pool.get(lease.kind);
    if (pool.length < 2 && !this.closed) pool.push(lease);
    else this.free(lease);
  }

  free(lease) {
    if (lease.rig) lease.rig.dispose(); // Includes the instance's skeleton.
    else freeSkeletons(lease.model);
  }

  dispose() {
    this.closed = true;
    this.loaded = false;
    for (const lease of this.active) this.release(lease);
    for (const pool of this.pool.values()) {
      for (const lease of pool) this.free(lease);
      pool.length = 0;
    }
    for (const source of this.templates.values()) freeSource(source, this.fill);
    this.fill?.dispose();
    this.fill = null;
    this.templates.clear();
  }
}
