import {test} from 'node:test';
import assert from 'node:assert/strict';
import {downloadName,makeZip} from '../../docs/zip.mjs';

test('output names cannot collide or escape the ZIP folder',()=>{
  const names=new Set();
  assert.equal(downloadName('track.wav',80,names),'track.flame-80k.mp3');
  assert.equal(downloadName('TRACK.flac',80,names),'TRACK.flame-80k (2).mp3');
  assert.equal(downloadName('track.aac',80,names),'track.flame-80k (3).mp3');
  assert.equal(downloadName('../a\\foo.wav',80,names),'_a_foo.flame-80k.mp3');
});
test('ZIP carries store mode, UTF-8 names, valid offsets, CRCs and unchanged MP3 bytes',async()=>{
  const blob=await makeZip([
    {name:'01 café.mp3',blob:new Blob(['123456789'])},
    {name:'02 雨.mp3',blob:new Blob([Uint8Array.of(255,251,144,0)])}
  ]);
  const buf=Buffer.from(await blob.arrayBuffer());
  const end=buf.length-22;
  assert.equal(buf.readUInt32LE(end),0x06054b50);
  assert.equal(buf.readUInt16LE(end+10),2);
  let directory=buf.readUInt32LE(end+16);
  for (const [name,bytes] of [['01 café.mp3',Buffer.from('123456789')],['02 雨.mp3',Buffer.from([255,251,144,0])]]) {
    const size=buf.readUInt16LE(directory+28);
    assert.equal(buf.readUInt32LE(directory),0x02014b50);
    assert.equal(buf.readUInt16LE(directory+8),0x800);
    assert.equal(buf.toString('utf8',directory+46,directory+46+size),name);
    const local=buf.readUInt32LE(directory+42);
    assert.equal(buf.readUInt32LE(local),0x04034b50);
    assert.equal(buf.readUInt16LE(local+8),0);
    assert.equal(buf.readUInt32LE(local+18),bytes.length);
    if (name.startsWith('01')) assert.equal(buf.readUInt32LE(local+14),0xcbf43926);
    assert.deepEqual(buf.subarray(local+30+size,local+30+size+bytes.length),bytes);
    directory+=46+size;
  }
  assert.equal(directory,end);
});
test('oversized ZIP is rejected before reading any data',async()=>{
  await assert.rejects(makeZip([{name:'a.mp3',blob:{size:0xffffffff}}]),/too large/);
});
