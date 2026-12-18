import { BITRATES, sourceRate } from './rates.mjs';
const $ = id => document.getElementById(id);
const form=$('converter'), file=$('file'), bitrate=$('bitrate'), channels=$('channels'), rate=$('sample-rate');
const go=$('convert'), cancel=$('cancel'), progress=$('progress'), status=$('status'), result=$('result');
const player=$('player'), download=$('download'), drop=$('drop');
const INPUT_LIMIT=160*1024*1024, PCM_LIMIT=256*1024*1024;
let selected, worker, job=0, url, busy=false;
for(const v of BITRATES) bitrate.add(new Option(v+' kbps',v,false,v===96));
function show(message='',error=false){status.textContent=message;status.classList.toggle('error',error);}
function clear(){
  result.hidden=true; player.pause(); player.removeAttribute('src'); player.load();
  download.removeAttribute('href'); if(url) URL.revokeObjectURL(url); url=undefined;
}
function setBusy(value) {
  busy=value; go.disabled=value || !selected; cancel.hidden=!value;
  for(const el of [file,bitrate,channels,rate]) el.disabled=value;
  progress.hidden=!value; if(!value)progress.removeAttribute('value');
  form.setAttribute('aria-busy',String(value));
}
function choose(f) {
  if(busy || !f) return;
  clear(); show();
  selected=f.size>0 && f.size<=INPUT_LIMIT ? f : null;
  $('filename').textContent=f.name;
  $('file-info').textContent=f.size ? size(f.size) : 'Empty file';
  if(!selected) show(f.size ? 'Choose a file of 160 MiB or less.' : 'This file is empty.',true);
  setBusy(false);
}
function size(n){return n<1024*1024 ? (n/1024).toFixed(1)+' KiB' : (n/(1024*1024)).toFixed(2)+' MiB';}
function duration(n){const s=Math.round(n);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function stop(message,error=false) {
  job++; worker?.terminate(); worker=undefined; setBusy(false); show(message,error);
}
file.addEventListener('change',()=>choose(file.files[0]));
for(const type of ['dragenter','dragover','dragleave','drop']) drop.addEventListener(type,e=>{
  e.preventDefault(); drop.classList.toggle('drag',!busy&&['dragover','dragenter'].includes(type));
  if(type==='drop')choose(e.dataTransfer.files[0]);
});
cancel.addEventListener('click',()=>{stop('Conversion canceled.');go.focus();});
function hint(){
  const n=Number(bitrate.value);
  $('hint').textContent=channels.value==='mono'&&n>160
    ? 'Above 160 kbps mono, FLAME uses its standard CBR path.'
    : n<64 ? 'Very low bitrates are best suited to mono speech.'
    : n<=96 ? 'A compact starting point for spoken audio.'
    : 'Higher bitrates use more space and retain more detail.';
}
bitrate.addEventListener('change',hint);channels.addEventListener('change',hint);hint();
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy||!selected)return;
  const id=++job, input=selected, target=Number(bitrate.value);
  clear(); setBusy(true); progress.removeAttribute('value'); show('Decoding audio on this device…');
  try {
    const bytes=await input.arrayBuffer(); if (id!==job)return;
    const requested=Number(rate.value) || sourceRate(bytes) || 48000;
    const ctx=new OfflineAudioContext(1,1,requested);
    let audio;
    try{audio=await ctx.decodeAudioData(bytes);}catch{throw new Error('This browser could not decode the file. Try WAV, FLAC, or MP3.');}
    if(id!==job)return;
    if(audio.numberOfChannels>2)throw new Error('Choose mono or stereo audio. Surround inputs are not supported.');
    if(!audio.length || audio.length*audio.numberOfChannels*4 > PCM_LIMIT)
      throw new Error('The decoded audio is too long for this browser tool. Split it into shorter files.');
    const seconds=audio.duration, pcm=[];
    if (channels.value==='mono' && audio.numberOfChannels===2) {
      const l=audio.getChannelData(0),r=audio.getChannelData(1),mono=new Float32Array(audio.length);
      for(let i=0;i<mono.length;i++)mono[i]=(l[i]+r[i])*0.5;
      pcm.push(mono);
    } else for(let c=0;c<audio.numberOfChannels;c++) pcm.push(audio.getChannelData(c).slice());
    const count=pcm.length;
    audio=null;
    worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(id!==job)return;
      if(data.error){stop(data.error,true);return;}
      if(data.blob) {
        url=URL.createObjectURL(data.blob);player.src=url;download.href=url;
        download.download=(input.name.replace(/\.[^.]+$/,'')||'audio')+'.flame-'+target+'k.mp3';
        $('metrics').textContent=target+' kbps CBR  ·  '+requested/1000+' kHz  ·  '+(count===1?'Mono':'Stereo')+'  ·  '+duration(seconds)+'  ·  '+size(data.blob.size);
        result.hidden=false;stop('');download.focus();return;
      }
      if(typeof data.progress==='number'){
        progress.value=data.progress; show('Encoding '+Math.floor(data.progress*100)+'%');
      }
    };
    worker.onerror=()=>{if(id===job)stop('Could not start the WASM encoder. Reload and try again.',true);};
    show('Starting FLAME…');
    worker.postMessage({channels:pcm,sampleRate:requested,bitrate:target},pcm.map(p=>p.buffer));
  } catch(err){if(id===job)stop(err.message || String(err),true);}
});
