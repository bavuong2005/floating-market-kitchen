import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {AssetRegistry} from '../../../chonoi/web/render3d/asset-registry.js';

// Node has no canvas. Read the actual embedded JPEG SOF, leave pixels to the
// browser suite. Never replace the GLB or inject a parsed object in the cache.
export function installNodeImageHeader() {
  globalThis.self ??= globalThis;
  globalThis.createImageBitmap ??= async blob => {
    const bytes = new DataView(await blob.arrayBuffer());
    if (bytes.getUint16(0) !== 0xffd8) throw Error('Expected JPEG');
    for (let i=2; i<bytes.byteLength-9;) {
      if (bytes.getUint8(i++)!==0xff) throw Error('Invalid JPEG marker');
      const m=bytes.getUint8(i++), n=bytes.getUint16(i);
      if ([0xc0,0xc1,0xc2].includes(m)) return {height:bytes.getUint16(i+3),width:bytes.getUint16(i+5),close(){}};
      if (n<2) break;
      i+=n;
    }
    throw Error('No JPEG frame');
  };
}
export const roles=['ut_vy_quan','ut_vy_river'];
export async function candidateRegistry(folder,edit,requested=roles) {
  installNodeImageHeader();
  const manifest=JSON.parse(await readFile(new URL('../../../chonoi/web/assets3d/manifest.json',import.meta.url)));
  class LocalRegistry extends AssetRegistry {async _loadManifest(){}}
  const registry=new LocalRegistry(null,{readBytes:async url=>{
    const name=url.split('/').at(-1);
    const bytes=await readFile(folder ? join(folder,'candidate',name) : new URL('../../../chonoi/web/assets3d/characters/'+name,import.meta.url));
    if(edit&&name.endsWith('.json')){
      const data=JSON.parse(bytes);edit(data);return new TextEncoder().encode(JSON.stringify(data)).buffer;
    }
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  }});
  registry.manifest=manifest;
  const sources=new Map();
  for (const id of requested) {
    const spec=manifest.models[id];
    Object.assign(spec,{file:'characters/ut_vy_hands_v2.glb',rig:{contract:'cho-noi-character-rig',schema:2,metadata:'characters/ut_vy_hands_v2.rig.json'}});
    await registry._loadGlb(id,spec,sources);
  }
  return registry;
}
