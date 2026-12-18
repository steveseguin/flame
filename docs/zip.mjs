// Store MP3 bytes unchanged. ZIP CRCs are computed in bounded chunks.
const LIMIT=0xffffffff, CHUNK=1024*1024, utf8=new TextEncoder();
const table=Uint32Array.from({length:256},(_,n)=>{
  for(let j=0;j<8;j++) n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
const put16=(v,o,n)=>v.setUint16(o,n,true), put32=(v,o,n)=>v.setUint32(o,n,true);
async function crc32(blob) {
  let n=0xffffffff;
  for(let offset=0;offset<blob.size;offset+=CHUNK) {
    const bytes=new Uint8Array(await blob.slice(offset,offset+CHUNK).arrayBuffer());
    for(const b of bytes)n=table[(n^b)&255]^(n>>>8);
  }
  return (n^0xffffffff)>>>0;
}
export function downloadName(name, target, names) {
  const stem=Array.from(name.replace(/\.[^.]*$/,'').normalize('NFC')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'_')
    .replace(/^[. ]+|[. ]+$/g,'')).slice(0,150).join('')||'audio';
  const base=stem+'.flame-'+target+'k';
  let next=base+'.mp3';
  for(let i=2;names.has(next.toLowerCase());i++)next=base+' ('+i+').mp3';
  names.add(next.toLowerCase());
  return next;
}
export async function makeZip(files) {
  if(!files.length||files.length>=65535)throw new Error('Too many or no files for a single ZIP.');
  const entries=files.map(({name,blob})=>({name:utf8.encode(name),blob}));
  const size=22+entries.reduce((n,{name,blob})=>n+76+2*name.length+blob.size,0);
  if(size>=LIMIT || entries.some(({name})=>!name.length||name.length>=65535))
    throw new Error('This collection is too large for a ZIP. Download tracks individually.');
  const parts=[], center=[];
  let offset=0, centerLen=0;
  for(const {name,blob} of entries) {
    const crc=await crc32(blob);
    const local=new Uint8Array(30+name.length), lv=new DataView(local.buffer);
    put32(lv,0,0x04034b50); put16(lv,4,20); put16(lv,6,0x0800);
    put16(lv,12,33); put32(lv,14,crc); put32(lv,18,blob.size);
    put32(lv,22,blob.size); put16(lv,26,name.length);local.set(name,30);
    const central=new Uint8Array(46+name.length),cv=new DataView(central.buffer);
    put32(cv,0,0x02014b50); put16(cv,4,20); put16(cv,6,20); put16(cv,8,0x0800);
    put16(cv,14,33); put32(cv,16,crc); put32(cv,20,blob.size);put32(cv,24,blob.size);
    put16(cv,28,name.length);put32(cv,42,offset); central.set(name,46);
    parts.push(local,blob);center.push(central);
    offset+=local.length+blob.size;centerLen+=central.length;
  }
  const end=new Uint8Array(22),ev=new DataView(end.buffer);
  put32(ev,0,0x06054b50);put16(ev,8,files.length);put16(ev,10,files.length);
  put32(ev,12,centerLen);put32(ev,16,offset);
  return new Blob([...parts,...center,end],{type:'application/zip'});
}
