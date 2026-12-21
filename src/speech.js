import {Model} from 'vosk-browser';
import {modelFile,from64} from './link.js';
import {requireOk} from './state.js';

export function makeSpeech(status,onResult,onPartial){
  let model,loading,ctx,mic,processor,stream,rec,source,stopPlaying,epoch=0,closed=false;
  function stopMic(){
    ++epoch;
    if(processor){processor.onaudioprocess=null;processor.disconnect();processor=null}
    mic?.disconnect();mic=null;
    if(stream)for(const track of stream.getTracks()){track.onended=null;track.stop()}
    stream=null;
    const old=rec;rec=null;old?.remove();
  }
  function stop(){
    stopMic();
    if(source){source.onended=null;source.stop();source.disconnect();source=null}
    stopPlaying?.(false);stopPlaying=null;
  }
  async function unlock(){
    if(!ctx||ctx.state==='closed')ctx=new AudioContext();
    if(ctx.state!=='running')await ctx.resume();
  }
  async function load(pair,info){
    if(model)return;
    if(loading)return loading;
    const controller=new AbortController();
    let next,url,timer;
    const run=async()=>{
      const file=await modelFile(pair,info,t=>{if(!closed)status(t)},controller.signal);
      if(closed||controller.signal.aborted)throw Error();
      status('Iniciando el reconocimiento local…');
      url=URL.createObjectURL(file);
      next=new Model(url,-1);
      await new Promise((resolve,reject)=>{
        next.on('load',msg=>msg.result?resolve():reject(Error()));
        next.on('error',()=>reject(Error()));
        next.worker?.addEventListener('error',()=>reject(Error()));
      });
      if(!closed&&!controller.signal.aborted){model=next;next=null}
    };
    loading=Promise.race([run(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),85000)})]);
    try{await loading}
    catch{throw Error('No pude preparar el reconocimiento. Puedes reintentar el micro o escribir.')}
    finally{
      clearTimeout(timer);controller.abort();next?.worker?.terminate();
      if(url)URL.revokeObjectURL(url);
      loading=null;
    }
  }
  async function listen(){
    stop();
    const turn=epoch;
    requireOk(model&&navigator.mediaDevices?.getUserMedia,'El micrófono no está disponible aquí.');
    const input=await navigator.mediaDevices.getUserMedia({
      audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
    });
    if(closed||document.hidden||turn!==epoch){input.getTracks().forEach(t=>t.stop());return false}
    stream=input;
    const current=rec=new model.KaldiRecognizer(ctx.sampleRate);
    current.on('result',event=>{if(rec===current&&turn===epoch&&!document.hidden)onResult(event.result.text)});
    current.on('partialresult',event=>{if(rec===current&&turn===epoch&&!document.hidden)onPartial(event.result.partial)});
    const lost=()=>{if(rec===current){stopMic();status('Se interrumpió el micrófono. Toca Activar micro.')}};
    current.on('error',lost);
    input.getAudioTracks()[0].onended=lost;
    mic=ctx.createMediaStreamSource(input);
    // ScriptProcessor still works in Android WebView and needs no external
    // worklet URL. Only the recognizer receives the mono samples.
    processor=ctx.createScriptProcessor(2048,1,1);
    processor.onaudioprocess=e=>{
      if(turn===epoch&&current===rec&&!document.hidden)
        current.acceptWaveformFloat(e.inputBuffer.getChannelData(0).slice(),ctx.sampleRate);
    };
    mic.connect(processor);processor.connect(ctx.destination);
    // Let the Android input stream stabilize before inviting an answer.
    await new Promise(done=>setTimeout(done,650));
    return current===rec&&turn===epoch;
  }
  async function play(clip){
    stop();
    const turn=epoch;
    requireOk(clip&&ctx,'No se recibió audio de Gonzalo.');
    const buf=await ctx.decodeAudioData(from64(clip).buffer);
    if(turn!==epoch||closed||document.hidden)return false;
    source=ctx.createBufferSource();source.buffer=buf;source.connect(ctx.destination);
    return new Promise(resolve=>{
      stopPlaying=resolve;
      source.onended=()=>{
        if(turn!==epoch)return;
        source.disconnect();source=null;
        setTimeout(()=>{if(turn===epoch){stopPlaying=null;resolve(true)}},360);
      };
      source.start();
    });
  }
  function close(){
    closed=true;stop();model?.worker?.terminate();model=null;
    ctx?.close().catch(()=>{});
  }
  return {unlock,listen,play,stop,load,close,live:()=>!!stream,loaded:()=>!!model};
}

