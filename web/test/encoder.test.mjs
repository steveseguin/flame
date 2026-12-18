import test from 'node:test';
import assert from 'node:assert/strict';
import init from '../../docs/flame.mjs';
import {encode} from '../../docs/encode.mjs';
import {sourceRate} from '../../docs/rates.mjs';
const M=await init();
const rates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
for(const rate of [44100,48000]) for(const kbps of rates.slice(1)) for(const ch of [1,2]){
  test(`${kbps} kbps / ${rate} Hz / ${ch} ch`,()=>{
    const pcm=Array.from({length:ch},(_,c)=>Float32Array.from({length:rate*0.25},(_,i)=>0.5*Math.sin(2*Math.PI*i*(450+c*320)/rate)));
    const mp3=Buffer.concat(encode(M,pcm,rate,kbps));
    let i=0, frames=0;
    while(i<mp3.length){
      const h=mp3.readUInt32BE(i);
      assert.equal(h>>>21,2047);
      assert.equal((h>>>19)&3,3); // MPEG-1
      assert.equal((h>>>17)&3,1); // Layer III
      const sample=[44100,48000,32000][(h>>>10)&3];
      assert.equal(sample,rate);
      const index=(h>>>12)&15;
      assert.equal((h>>>6)&3,ch===1?3:1);
      assert.equal(rates[index],kbps);
      const side=ch===1 ? 21 : 36;
      if(frames===0 && Math.floor(144000*kbps/rate)>=side+156)
        assert.equal(mp3.toString('ascii',i+side,i+side+4),'Info');
      i+=Math.floor(144000*rates[index]/sample)+((h>>>9)&1);
      frames++;
    }
    assert.equal(i,mp3.length);
    assert.ok(frames>=10);
  });
}
test('source WAV sample rate',()=>{
  const bytes=new ArrayBuffer(44), v=new DataView(bytes);
  for(const [i,s] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt ']]) for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j));
  v.setUint32(16,16,true);v.setUint32(24,44100,true);
  assert.equal(sourceRate(bytes),44100);
});
test('bad settings rejected',()=>assert.throws(()=>encode(M,[new Float32Array(1)],44100,105),/Invalid/));
