// Only an explicit confirmation may call the official, ID-bound Card method.
export const voice='es-CO-GonzaloNeural';
export const ratings=Object.freeze({'olvidé':0,'difícil':0.5,'bien':1,'fácil':1.5});
export const localKey='android.practice.v1';
export const requireOk=(ok,label)=>{if(!ok)throw new Error(label)};
export const isPhone=async plugin=>
  await plugin.app.getOperatingSystem()==='android' && await plugin.app.getPlatform()==='app';
const stale='La tarjeta, el mazo o el historial cambiaron. Espera la sincronización y vuelve a abrir la práctica.';
const unconfirmed='Repaso sin confirmar. No volveré a registrarlo. Vuelve a abrir la práctica para comprobarlo.';
export const text=rich=>(rich??[]).map(i=>typeof i==='string'?i:typeof i?.text==='string'?i.text:'').join('').trim();
export async function sha(value){
  const bytes=await crypto.subtle.digest('SHA-256',value);
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export function eligible(data){
  const n=data?.number;
  return Number.isInteger(n)&&n>=0&&n<=100&&Object.hasOwn(ratings,data.choice)
    &&!(n<80&&ratings[data.choice]>=1)&&!(n>=80&&data.choice==='olvidé');
}
export function order(value,paused){
  const t=value.normalize('NFD').replace(/[\u0300-\u036f¿?¡!.,]/g,'').toLowerCase().trim().replace(/\s+/g,' ').replace(/^rem[iy] /,'');
  if(paused)return null;
  return new Map([['siguiente','commit'],['siguiente tarjeta','commit'],['preguntar','question'],
    ['termine','answer'],['ya termine','answer'],['enviar','answer'],['pausa','pause'],
    ['repite','repeat'],['repite la pregunta','front'],['terminar','end'],['olvide','olvidé'],
    ['dificil','difícil'],['bien','bien'],['facil','fácil']]).get(t);
}
export function permitted(s){
  return !!s.decision && Object.hasOwn(ratings,s.decision)&&eligible(s.feedback)
    &&s.feedback.revision===s.card.revision&&s.heard&&!s.draft.trim()&&!s.partial&&!s.pending&&
    !s.paused&&!s.waiting&&!s.playing&&!s.closed;
}
export function due(c){
  const h=c.repetitionHistory||[];
  return !h.some(x=>new Date(x.date).toDateString()===new Date().toDateString())&&
    (!h.length||(c.nextRepetitionTime>0&&c.nextRepetitionTime<=Date.now()));
}
export async function verify(plugin,t,score=undefined){
  requireOk(await isPhone(plugin)&&t.key&&t.rem&&Array.isArray(t.prior),stale);
  const c=await plugin.card.findOne(t.key);
  requireOk(c&&c._id===t.key&&c.remId===t.rem&&await c.getType()==='forward',stale);
  const r=await c.getRem();
  requireOk(r&&r._id===t.rem&&await r.getEnablePractice()&&await r.getPracticeDirection()==='forward',stale);
  const ids=await r.getCards();
  requireOk(ids.length===1&&ids[0]._id===t.key,stale);
  const bytes=new TextEncoder().encode(text(r.text)+'\0'+text(r.backText));
  requireOk(await sha(bytes)===t.fingerprint,stale);
  const h=c.repetitionHistory||[],prev=t.prior;
  requireOk(prev.every(([d,v],i)=>h[i]?.date===d&&h[i].score===v),stale);
  if(score!==undefined){
    if(h.length===prev.length)return false;
    const last=h.at(-1);
    requireOk(h.length===prev.length+1&&last.score===score&&!last.isCram&&
      new Date(last.date).toDateString()===new Date().toDateString(),unconfirmed);
    return true;
  }
  requireOk(h.length===prev.length&&due(c)&&
    (!Object.hasOwn(t,'dueAt')||t.dueAt===(c.nextRepetitionTime??null)),stale);
  return c;
}

export async function confirm(plugin,t,choice,tries=16){
  requireOk(Object.hasOwn(ratings,choice),unconfirmed);
  for(let i=0;i<tries;i++){
    if(await verify(plugin,t,ratings[choice]))return true;
    if(i+1<tries)await new Promise(r=>setTimeout(r,300));
  }
  throw Error(unconfirmed);
}
export async function commit(plugin,s,rpc,persist,active){
  requireOk(permitted(s)&&active(),'Envía una respuesta y escucha la propuesta antes de confirmar.');
  const t=s.card, choice=s.decision;
  s.waiting=true;
  const apply=async()=>{
    await verify(plugin,t);
    requireOk(active()&&!s.paused,stale);
    const permit=await rpc({op:'prepare',revision:t.revision,key:t.key,choice,confirm:'siguiente'});
    requireOk(permit.ticket&&permit.key===t.key&&permit.choice===choice,stale);
    s.pending=permit;
    let c;
    try{
      await persist();
      if(rpc.check)await rpc.check(permit);
      c=await verify(plugin,t);
      requireOk(active()&&!s.paused&&s.decision===choice&&s.card===t,unconfirmed);
    }catch(err){
      // Here we know for certain the SDK has not been called.
      if(rpc.cancel){
        await rpc.cancel(permit);
        s.pending=null;
        await persist();
      }
      throw err;
    }
    // Retransmission and recovery paths cannot reach this one call.
    await c.updateCardRepetitionStatus(ratings[choice]);
    await confirm(plugin,t,choice);
    return rpc({op:'finish',ticket:permit.ticket});
  };
  const locks=globalThis.navigator?.locks;
  if(!rpc.check||!locks)return apply();
  return locks.request('remnote-oral-review',{ifAvailable:true},lock=>{
    requireOk(lock,'Hay otra confirmación en curso. Vuelve a abrir la práctica.');
    return apply();
  });
}
export function savedState(s){
  return {revision:s.card.revision,draft:s.draft,decision:s.decision,partial:s.partial,
    pending:s.pending,invalid:!s.decision,at:Date.now()};
}
export function restoreState(s,record){
  if(!record||record.revision!==s.card.revision)return;
  s.draft=[record.draft,record.partial].filter(Boolean).join(' ').slice(0,6000);
  if(s.draft||record.invalid)s.decision=null;
  else if(eligible(s.feedback)&&Object.hasOwn(ratings,record.decision))s.decision=record.decision;
  s.pending=record.pending||s.pending;
  s.heard=false;
}

