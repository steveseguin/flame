import init from './flame.mjs';
import {encode} from './encode.mjs';
let module;
self.onmessage = async ({data: {channels, sampleRate, bitrate}}) => {
  try {
    const M = await (module ??= init());
    let last=0;
    const parts=encode(M,channels,sampleRate,bitrate,p=>{
      const now=performance.now();
      if (now-last >= 100) { self.postMessage({progress:p}); last=now; }
    });
    self.postMessage({blob:new Blob(parts,{type:'audio/mpeg'})});
  } catch (err) { module=undefined; self.postMessage({error:err.message || String(err)}); }
};
