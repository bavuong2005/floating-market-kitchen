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
