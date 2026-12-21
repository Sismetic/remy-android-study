import {voice,requireOk,sha} from './state.js';
const utf=t=>new TextEncoder().encode(t);
export const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
export function parse(raw){
  const hosted=/^remy2:([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})\/([A-Za-z0-9_-]{32})#([A-Za-z0-9_-]{43}=?)$/.exec(raw.trim());
  if(hosted){
    const host=hosted[1];
    requireOk(host.length<254&&host.split('.').every(label=>/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
      &&!/(?:^|\.)(?:local|internal|localhost|trycloudflare\.com)$/.test(host),'Servidor privado inválido.');
    return {base:'https://'+host+'/'+hosted[2]+'/',secret:hosted[3],device:random(),portable:true};
  }
  const m=/^remy1:([a-z0-9-]{5,100}\.trycloudflare\.com)\/([A-Za-z0-9_-]{32})#([A-Za-z0-9_-]{43}=?)$/.exec(raw.trim());
  requireOk(m,'Código de sesión inválido. Usa el código privado de la práctica.');
  return {base:'https://'+m[1]+'/'+m[2]+'/',secret:m[3],device:random()};
}
export async function channel(pair){
  const {base,secret,device}=pair;
  const parsed=parse((pair.portable?'remy2:':'remy1:')+base.slice(8,-1)+'#'+secret);
  requireOk(parsed.base===base&&parsed.secret===secret&&from64(secret).length===32&&/^[a-f0-9]{32}$/.test(device),'Enlace inválido.');
  const key=await crypto.subtle.importKey('raw',from64(secret),'AES-GCM',false,['encrypt','decrypt']);
  return async message=>{
    const request=random(),iv=crypto.getRandomValues(new Uint8Array(12));
    const data=utf(JSON.stringify({...message,request,device,...(pair.portable?{at:Date.now()}:{})}));
    const body=new Blob([iv,await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf('paseo-request-1')},key,data)],{type:'application/octet-stream'});
    const timeout=new AbortController(),id=setTimeout(()=>timeout.abort(),97000);
    let reply;
    try{
      const response=await fetch(base+'turn',{method:'POST',body,redirect:'error',cache:'no-store',
        credentials:'omit',referrerPolicy:'no-referrer',signal:timeout.signal});
      if(!response.ok)throw Error();
      const buf=await response.arrayBuffer();
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12),
        additionalData:utf('paseo-response-1/'+request)},key,buf.slice(12));
      reply=JSON.parse(new TextDecoder().decode(clear));
    }catch{throw Error('Se interrumpió la sesión. Vuelve a entrar para comprobar el estado. No repitas el repaso.')}
    finally{clearTimeout(id)}
    if(reply.error)throw Error(reply.error);
    if(reply.audio||reply.labels||reply.feedback) requireOk(reply.voice===voice,'Voz sin verificar. Se detuvo la lectura.');
    return reply;
  };
}

export async function modelFile(pair,modelInfo,status,signal){
  const {hash,size}=modelInfo;
  requireOk(size>1e6&&size<=52e6&&/^[a-f0-9]{64}$/.test(hash),'Modelo de español inválido.');
  const cache=await globalThis.caches?.open('remy-es-1').catch(()=>null);
  const url='https://model.invalid/'+hash;
  const old=await cache?.match(url).catch(()=>null);
  if(old){
    const bytes=await old.arrayBuffer();
    if(await sha(bytes)===hash)return new Blob([bytes]);
  }
  const res=await fetch(pair.base+'spanish',{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  requireOk(res.ok&&res.body,'No se pudo cargar el reconocimiento.');
  const stream=res.body.getReader(),buf=new Uint8Array(size);
  let at=0;
  for(;;){
    const {done,value}=await stream.read();
    if(done)break;
    buf.set(value,at);at+=value.length;
    status('Reconocimiento en español · '+Math.floor(100*at/size)+' %');
  }
  requireOk(at===size&&await sha(buf)===hash,'Descarga incompleta. Vuelve a intentarlo.');
  const file=new Blob([buf]);
  if(cache)void cache.put(url,new Response(file)).catch(()=>{});
  return file;
}

