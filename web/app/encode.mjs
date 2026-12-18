import {BITRATES} from './rates.mjs';
const BLOCK = 8192, CAP = Math.ceil(BLOCK * 1.25) + 7200;
export function encode(M, channels, sampleRate, bitrate, onProgress = () => {}) {
  const frames = channels[0]?.length;
  if (![1,2].includes(channels.length) || !frames ||
      !channels.every(x => x instanceof Float32Array && x.length === frames) ||
      ![44100,48000].includes(sampleRate) || !BITRATES.includes(bitrate))
    throw new Error('Invalid bitrate, sample rate, or audio channels.');
  const g = M._flame_open(sampleRate, channels.length, bitrate);
  if (!g) throw new Error('FLAME could not initialize this format.');
  let l=0, r=0, buf=0, header;
  const parts = [];
  const checked = (n, op) => {
    if (n < 0 || n > CAP) throw new Error(op + ' failed (' + n + ').');
    return n;
  };
  const append = n => { if (n) parts.push(M.HEAPU8.slice(buf, buf+n)); };
  try {
    l=M._malloc(BLOCK*4);
    if (channels.length === 2) r=M._malloc(BLOCK*4);
    buf=M._malloc(CAP);
    if (!l || !buf || (channels.length === 2 && !r)) throw new Error('Not enough memory to encode.');
    for (let off=0; off<frames; off+=BLOCK) {
      const end=Math.min(off+BLOCK,frames);
      M.HEAPF32.set(channels[0].subarray(off,end),l>>>2);
      if (r) M.HEAPF32.set(channels[1].subarray(off,end),r>>>2);
      append(checked(M._lame_encode_buffer_ieee_float(g,l,r||l,end-off,buf,CAP),'Encoding'));
      onProgress((end/frames)*0.99);
    }
    append(checked(M._lame_encode_flush(g,buf,CAP),'Finalizing'));
    const n=checked(M._lame_get_lametag_frame(g,buf,CAP),'Writing MP3 seek header');
    if (!n) return parts; // Some low-rate CBR frames cannot hold an Info tag.
    if (n > (parts[0]?.length ?? 0)) throw new Error("Incomplete MP3 seek header.");
    header=M.HEAPU8.slice(buf,buf+n);
    parts[0].set(header);
    return parts;
  } finally {
    M._free(l); M._free(r); M._free(buf); M._lame_close(g);
  }
}
