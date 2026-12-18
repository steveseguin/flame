import { BITRATES, sourceRate } from './rates.mjs';
import { downloadName, makeZip } from './zip.mjs';
const $ = id => document.getElementById(id);
const form=$('converter'), file=$('file'), bitrate=$('bitrate'), channels=$('channels'), rate=$('sample-rate');
const go=$('convert'), cancel=$('cancel'), progress=$('progress'), status=$('status'), result=$('result');
const player=$('player'), download=$('download'), zip=$('zip'), drop=$('drop'), tracks=$('tracks');
const INPUT_LIMIT=160*1024*1024, PCM_LIMIT=256*1024*1024, FILE_LIMIT=500;
let selected=[], active=null, busy=false, output=[], urls=[], zipUrl, generation=0;
for(const v of BITRATES) bitrate.add(new Option(v+' kbps',v,false,v===96));
function show(message='',error=false){status.textContent=message;status.classList.toggle('error',error);}
function clear(){
  generation++;
  result.hidden=true; player.pause(); player.removeAttribute('src'); player.load();
  for(const el of [download,zip]) el.removeAttribute('href');
  urls.forEach(u=>URL.revokeObjectURL(u)); urls=[];
  if(zipUrl)URL.revokeObjectURL(zipUrl);zipUrl=undefined;
  zip.hidden=true;zip.disabled=false;zip.textContent='Download ZIP';
  output=[];tracks.replaceChildren();
}
function setBusy(value) {
  busy=value; go.disabled=value || !selected.length; cancel.hidden=!value;
  for(const el of [file,bitrate,channels,rate]) el.disabled=value;
  progress.hidden=!value;
  go.textContent=selected.length>1 ? 'Convert '+selected.length+' files' : 'Convert to MP3';
}
function choose(list) {
  if(busy||!list?.length)return;
  clear();show();
  const incoming=Array.from(list);
  selected=incoming.length<=FILE_LIMIT ? incoming : [];
  $('filename').textContent=incoming.length===1 ? incoming[0].name : incoming.length+' files selected';
  $('file-info').textContent=incoming.length===1 ? size(incoming[0].size) : 'Same settings for every track · '+size(incoming.reduce((n,f)=>n+f.size,0));
  if(!selected.length)show('Select up to 500 files per batch.',true);
  setBusy(false);
}
function size(n){return n<1024*1024 ? (n/1024).toFixed(1)+' KiB' : (n/(1024*1024)).toFixed(2)+' MiB';}
function duration(n){const s=Math.round(n);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function summary(entry){
  return entry.target+' kbps CBR · '+entry.rate/1000+' kHz · '+(entry.count===1?'Mono':'Stereo')+' · '+duration(entry.seconds)+' · '+size(entry.blob.size);
}
file.addEventListener('change',()=>{choose(file.files);file.value='';});
for(const type of ['dragenter','dragover','dragleave','drop']) drop.addEventListener(type,e=>{
  e.preventDefault(); drop.classList.toggle('drag',!busy&&['dragover','dragenter'].includes(type));
  if(type==='drop')choose(e.dataTransfer.files);
});
cancel.addEventListener('click',()=>{
  if(!active)return;
  const batch=active; batch.canceled=true;
  batch.worker?.terminate(); batch.abort?.(new Error('Canceled'));
  finish(batch);go.focus();
});
function hint(){
  const n=Number(bitrate.value);
  $('hint').textContent=channels.value==='mono'&&n>160
    ? 'Above 160 kbps mono, FLAME uses its standard CBR path.'
    : n<64 ? 'Very low bitrates are best suited to mono speech.'
    : n<=96 ? 'A compact starting point for spoken audio.'
    : 'Higher bitrates use more space and retain more detail.';
}
bitrate.addEventListener('change',hint);channels.addEventListener('change',hint);hint();
async function decode(input, settings, batch) {
  if(!input.size)throw new Error('Empty file.');
  if(input.size>INPUT_LIMIT)throw new Error('File exceeds 160 MiB.');
  const bytes=await input.arrayBuffer();
  if(batch.canceled)throw new Error('Canceled');
  const rate=settings.rate || sourceRate(bytes) || 48000;
  let audio;
  try{audio=await new OfflineAudioContext(1,1,rate).decodeAudioData(bytes);}
  catch{throw new Error('Unsupported or unreadable audio.');}
  if(batch.canceled)throw new Error('Canceled');
  if(audio.numberOfChannels>2)throw new Error('Surround audio is not supported.');
  if(!audio.length||audio.length*audio.numberOfChannels*4>PCM_LIMIT)
    throw new Error('Decoded audio is too long. Split it into shorter files.');
  const pcm=[];
  if(settings.mono&&audio.numberOfChannels===2) {
    const l=audio.getChannelData(0),r=audio.getChannelData(1),mono=new Float32Array(audio.length);
    for(let i=0;i<mono.length;i++)mono[i]=(l[i]+r[i])*0.5;
    pcm.push(mono);
  } else for(let c=0;c<audio.numberOfChannels;c++)pcm.push(audio.getChannelData(c).slice());
  return {pcm,rate,seconds:audio.duration};
}
function runWorker(batch, pcm, rate, target, report) {
  return new Promise((resolve,reject)=>{
    const worker=batch.worker ??= new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
    batch.abort=reject;
    worker.onmessage=({data})=>{
      if(data.error)reject(new Error(data.error));
      else if(data.blob instanceof Blob)resolve(data.blob);
      else if(typeof data.progress==='number')report(data.progress);
    };
    worker.onerror=()=>{worker.terminate();batch.worker=null;reject(new Error('WASM encoder could not start.'));};
    worker.postMessage({channels:pcm,sampleRate:rate,bitrate:target},pcm.map(p=>p.buffer));
  }).finally(()=>{batch.abort=null;});
}
function preview(entry){
  player.src=entry.url;
  $('preview-name').textContent=entry.name;
}
function addRow(name){
  const row=document.createElement('li'), label=document.createElement('strong'), details=document.createElement('span');
  label.textContent=name;details.textContent='Waiting';details.className='track-detail';
  row.append(label,details);tracks.append(row);return {row,details};
}
function addTrackActions(row,entry) {
  const box=document.createElement('span'), play=document.createElement('button'), link=document.createElement('a');
  box.className='track-actions';play.type='button';play.textContent='Preview';
  play.setAttribute('aria-label','Preview '+entry.name);
  play.className='secondary';play.onclick=()=>{preview(entry);player.play().catch(()=>{});};
  link.href=entry.url;link.download=entry.name;link.textContent='MP3';
  link.setAttribute('aria-label','Download '+entry.name);
  box.append(play,link);row.append(box);
}
function finish(batch) {
  if(active!==batch)return;
  active=null;batch.worker?.terminate();setBusy(false);
  if(batch.canceled)batch.rows.slice(batch.index).forEach(({details})=>{details.textContent='Not converted';});
  if(output.length){
    result.hidden=false;preview(output[0]);zip.hidden=batch.total<2;
    $('result-title').textContent=output.length===1?'Your MP3 is ready':output.length+' MP3s are ready';
    $('metrics').textContent=batch.total===1?summary(output[0]):'Download together or save tracks individually.';
    download.hidden=batch.total!==1;
    download.href=output[0].url;download.download=output[0].name;
  }
  const skipped=batch.failed?' '+batch.failed+' could not be converted.':'';
  show(batch.canceled?'Batch canceled. '+output.length+' completed.'+skipped:
    batch.total>1?output.length+' of '+batch.total+' converted.'+skipped:batch.error||'',!!batch.failed);
  if(!batch.canceled && output.length)(batch.total>1?zip:download).focus();
}
zip.addEventListener('click',async()=>{
  if(!output.length||zip.disabled)return;
  const id=generation;
  zip.disabled=true;zip.textContent='Preparing ZIP…';
  try{
    if(!zipUrl) {
      const blob=await makeZip(output.map(({name,blob})=>({name,blob})));
      if(id!==generation)return;
      zipUrl=URL.createObjectURL(blob);
    }
    const a=document.createElement('a');a.href=zipUrl;a.download='flame-mp3-collection.zip';
    document.body.append(a);a.click();a.remove();
  }catch(err){if(id===generation)show(err.message||String(err),true);}
  finally{if(id===generation){zip.disabled=false;zip.textContent='Download ZIP';}}
});
form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!selected.length)return;
  clear();setBusy(true);progress.value=0;
  const input=[...selected],names=new Set();
  const settings={target:Number(bitrate.value),rate:Number(rate.value),mono:channels.value==='mono'};
  const batch={total:input.length,index:0,failed:0,canceled:false,rows:input.map(f=>addRow(f.name))};
  active=batch;
  for(let i=0;i<input.length;i++) {
    batch.index=i;
    const {row,details}=batch.rows[i];
    try {
      details.textContent='Decoding…';show('File '+(i+1)+' of '+input.length+': '+input[i].name);
      const {pcm,rate,seconds}=await decode(input[i],settings,batch);
      if(batch.canceled)return;
      details.textContent='Encoding…';
      const count=pcm.length;
      const blob=await runWorker(batch,pcm,rate,settings.target,p=>{
        if(batch.canceled)return;
        details.textContent='Encoding '+Math.floor(p*100)+'%';
        progress.value=(i+p)/input.length;
      });
      if(batch.canceled)return;
      const url=URL.createObjectURL(blob);urls.push(url);
      const entry={name:downloadName(input[i].name,settings.target,names),blob,url,rate,count,seconds,target:settings.target};
      output.push(entry);details.textContent=summary(entry);
      if(input.length>1)addTrackActions(row,entry);
    }catch(err){
      if(batch.canceled)return;
      batch.failed++;batch.error=err.message||String(err);details.textContent=batch.error;
    }
    progress.value=(i+1)/input.length;
  }
  finish(batch);
});
