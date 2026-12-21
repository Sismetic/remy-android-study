// The selected RemNote document owns the order. A speech or chat provider
// never supplies a queue, card ID, repetition history or write permission.
import {confirm,due,eligible,isPhone,ratings,requireOk,sha,text,verify,voice} from './state.js';
import {random} from './link.js';

const changed='Cambió la selección o la tarjeta. No se registrará otro repaso.';
const pending='Hay una confirmación pendiente. Recupera la sesión sin repetir «Siguiente».';
const encode=s=>new TextEncoder().encode(s);
const hash=x=>sha(encode(JSON.stringify(x)));

async function identity(plugin){
  requireOk(await isPhone(plugin),changed);
  const id=(await plugin.kb.getCurrentKnowledgeBaseData())?._id;
  requireOk(id,changed);
  return id;
}

export async function documents(plugin){
  await identity(plugin);
  let timer;
  try{
    await Promise.race([plugin.app.waitForInitialSync(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('RemNote sigue sincronizando. Vuelve a intentarlo.')),18000);
    })]);
  }finally{clearTimeout(timer)}
  const matches=await plugin.search.search(['Práctica móvil'],undefined,{numResults:50});
  const result=[];
  for(const m of matches){
    const name=text(m.text);
    if(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)?Práctica móvil · (?:VITAL|IMPORTANTE)$/iu.test(name)
      &&await m.isDocument())result.push({id:m._id,name});
  }
  return result.filter(d=>result.filter(other=>other.name===d.name).length===1);
}
async function source(plugin,id){
  const doc=await plugin.rem.findOne(id);
  requireOk(doc?._id===id&&await doc.isDocument(),changed);
  const portals=[];
  for(const child of await doc.getChildrenRem()){
    if(await child.getType()===6)portals.push(child);
  }
  requireOk(portals.length===1,'La práctica necesita un solo portal sincronizado.');
  const members=await portals[0].getPortalDirectlyIncludedRem();
  const ids=members.map(m=>m._id);
  requireOk(ids.length>0&&ids.length<=105&&ids.every(Boolean)&&new Set(ids).size===ids.length,
    'La lista de originales está vacía, incompleta o contiene duplicados.');
  const name=text(doc.text);
  return {name,members,signature:await hash([id,name,portals[0]._id,ids])};
}
async function original(m,studied){
  const cards=await m.getCards();
  for(const c of cards)if(c.repetitionHistory?.some(e=>
      new Date(e.date).toDateString()===new Date().toDateString()))studied.add(c._id);
  const eligible=cards.filter(due);
  if(!eligible.length)return;
  const c=eligible[0];
  requireOk(cards.length===1&&c.remId===m._id&&await c.getType()==='forward'&&
    await m.getEnablePractice()&&await m.getPracticeDirection()==='forward',
    'Hay una tarjeta pendiente que no puedo validar. No cambié el orden.');
  const front=text(m.text),back=text(m.backText);
  requireOk(front&&back,changed);
  return {key:c._id,rem:m._id,fingerprint:await sha(encode(front+'\0'+back)),
    dueAt:c.nextRepetitionTime??null,prior:(c.repetitionHistory||[]).map(h=>[h.date,h.score])};
}
async function selection(plugin,selected,kb){
  const {id,name}=selected;
  requireOk((await documents(plugin)).some(d=>d.id===id&&d.name===name),changed);
  const {signature,members,name:title}=await source(plugin,id);
  requireOk(title===name,changed);
  const studied=new Set(),reviews=[],fresh=[];
  for(let i=0;i<members.length;i+=6){
    const batch=await Promise.all(members.slice(i,i+6).map(m=>original(m,studied)));
    for(const item of batch)if(item)(item.prior.length?reviews:fresh).push(item);
  }
  const places=Math.max(0,35-studied.size);
  const reserve=Math.min(places,5,fresh.length);
  const queue=[...reviews.slice(0,places-reserve),...fresh].slice(0,places);
  requireOk(queue.length,'Ya no hay preguntas pendientes en esta lista.');
  requireOk(new Set(queue.map(t=>t.key)).size===queue.length,changed);
  return {id,kb,name,signature,queue,index:0,revision:random(),serial:random(),day:new Date().toDateString()};
}

// Persist only the IDs, checks, current turn and receipt on this device.
// The same receipt guards both an interrupted process and a second popup.
export async function mobile(plugin,provider,selected){
  const kb=await identity(plugin),key='oral.mobile.2.'+kb;
  const read=()=>plugin.storage.getLocal(key);
  let q=await read();
  if(selected){
    requireOk(!q,q?.pending?pending:'Continúa la sesión abierta o ciérrala antes de elegir otra.');
    q=await selection(plugin,selected,kb);
    requireOk(!await read()&&await identity(plugin)===kb,changed);
    await plugin.storage.setLocal(key,q);
  }
  if(!q)return null;
  const current=()=>q.queue[q.index];
  async function check(ticket){
    requireOk(q.kb===kb&&await identity(plugin)===kb,changed);
    const fresh=await read();
    requireOk(fresh?.serial===q.serial&&fresh?.revision===q.revision,changed);
    if(ticket)requireOk(q.pending?.ticket===ticket.ticket&&fresh.pending?.ticket===ticket.ticket,pending);
  }
  async function scope(){
    await check();
    requireOk(q.day===new Date().toDateString()&&(await source(plugin,q.id)).signature===q.signature,changed);
  }
  async function save(delta){
    await check();
    const next={...q,...delta,serial:random()};
    await plugin.storage.setLocal(key,next);
    q=next;await check();
  }
  async function finish(ticket){
    requireOk(ticket&&q.pending?.ticket===ticket,pending);
    await check(q.pending);
    await confirm(plugin,current(),q.pending.choice);
    await save({index:q.index+1,pending:null,last:null,revision:random()});
  }
  async function show(){
    await check();
    if(q.pending)await finish(q.pending.ticket);
    if(!current()){
      await plugin.storage.setLocal(key,null);
      return {finished:true};
    }
    await scope();
    const t=current(),c=await verify(plugin,t),rem=await c.getRem();
    const front=text(rem.text),back=text(rem.backText);
    requireOk(await sha(encode(front+'\0'+back))===t.fingerprint,changed);
    const info=await provider({op:'read',rem:t.rem,front,back});
    requireOk(info.voice===voice&&info.audio&&info.model&&Object.keys(ratings).every(k=>info.labels?.[k]),
      'No se pudo verificar la voz de Gonzalo.');
    await scope();await verify(plugin,t);
    return {...t,index:q.index,total:q.queue.length,deck:q.name,revision:q.revision,last:q.last,
      question:front.replace(/^\[(VITAL|IMPORTANT|DETAIL)\]\s*/i,''),audio:info.audio,
      labels:info.labels,model:info.model};
  }
  async function handle(m){
    if(m.op==='join')return show();
    if(m.op==='close'){
      await check();requireOk(!q.pending,pending);await plugin.storage.setLocal(key,null);
      return {closed:true};
    }
    if(m.op==='finish'){
      await finish(m.ticket);
      return show();
    }
    requireOk(!q.pending&&m.revision===q.revision&&current(),changed);
    await scope();
    const t=current(),card=await verify(plugin,t);
    if(m.op==='submit'){
      requireOk(['answer','question'].includes(m.kind)&&m.text?.trim()&&m.text.length<=6000,changed);
      await save({last:null});
      const reply=await provider({op:'submit',kind:m.kind,text:m.text,rem:t.rem,fingerprint:t.fingerprint,
        turn:q.revision});
      await scope();await verify(plugin,t);
      requireOk(reply.voice===voice&&reply.audio&&typeof reply.feedback==='string'&&reply.feedback.trim(),
        'No hubo una respuesta de Remy con Gonzalo.');
      const graded=m.kind==='answer'&&eligible(reply);
      const last={revision:random(),audio:reply.audio,feedback:reply.feedback,
        number:graded?reply.number:null,choice:graded?reply.choice:null};
      await save({revision:last.revision,last});
      return last;
    }
    requireOk(m.op==='prepare'&&m.confirm==='siguiente'&&m.key===card._id&&
      eligible(q.last)&&q.last.revision===q.revision&&Object.hasOwn(ratings,m.choice),changed);
    const permit={ticket:random(),key:t.key,choice:m.choice};
    await save({pending:permit});
    return permit;
  }
  handle.check=async permit=>{await scope();await check(permit)};
  handle.cancel=async permit=>{
    await check(permit);
    await save({pending:null});
  };
  return handle;
}
