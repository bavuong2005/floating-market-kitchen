import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as T from '../../../chonoi/web/vendor/three.module.min.js';
import { AssetRegistry } from '../../../chonoi/web/render3d/asset-registry.js';
const web = new URL('../../../chonoi/web/', import.meta.url);
export async function legacyRegistry() {
  const manifest = JSON.parse(await readFile(new URL('assets3d/manifest.json', web)));
  for(const id of ['ut_vy_quan','ut_vy_river']){manifest.models[id].file='characters/ut_vy.glb';delete manifest.models[id].rig;}
  class LocalRegistry extends AssetRegistry {
    async _loadManifest() {
      this.manifest = manifest;
      const sources = new Map();
      for (const [id, spec] of Object.entries(manifest.models)) {
        if (!spec.file.startsWith('characters/')) continue;
        const path = 'assets3d/' + spec.file;
        if (!sources.has(path)) {
          const bytes = await readFile(new URL(path, web));
          const end = bytes.readUInt32LE(12) + 20;
          const doc = JSON.parse(bytes.toString('utf8', 20, end));
          delete doc.materials[0].pbrMetallicRoughness.baseColorTexture;
          delete doc.images; delete doc.textures;
          bytes.fill(32, 20, end); bytes.write(JSON.stringify(doc), 20, end-20);
          const gltf = await this.loader.parseAsync(Uint8Array.from(bytes).buffer, '');
          gltf.scene.getObjectByName('MarketCharacter').material.map = new T.Texture();
          sources.set(path, gltf);
        }
        await this._loadGlb(id, spec, sources);
      }
    }
  }
  const registry = new LocalRegistry();
  await registry.readyPromise;
  return registry;
}
export async function assetHash() {
  return createHash('sha256').update(await readFile(new URL('assets3d/characters/ut_vy.glb', web))).digest('hex');
}
