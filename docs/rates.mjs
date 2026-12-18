export const BITRATES = Object.freeze([32,40,48,56,64,80,96,112,128,160,192,224,256,320]);
const wide = rate => rate === 44100 || rate === 48000 ? rate : null;
export function sourceRate(bytes) {
  const v = new DataView(bytes);
  const a = new Uint8Array(bytes);
  const at = (i,s) => i + s.length <= a.length && [...s].every((c,j) => c.charCodeAt(0) === a[i+j]);
  if ((at(0,'RIFF') || at(0,'RF64')) && at(8,'WAVE')) {
    for (let i=12; i+8 <= v.byteLength;) {
      const size=v.getUint32(i+4,true);
      if (at(i,'fmt ') && size >= 16 && i+24 <= v.byteLength) return wide(v.getUint32(i+12,true));
      i += 8 + size + (size & 1);
    }
  }
  if (at(0,'fLaC') && a.length >= 22) return wide((a[18]<<12)|(a[19]<<4)|(a[20]>>4));
  if (at(0,'OggS') && at(28,'OpusHead')) return 48000;
  return null;
}
