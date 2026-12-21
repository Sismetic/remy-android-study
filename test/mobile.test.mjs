import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from '../src/link.js';
import {documents,mobile} from '../src/mobile.js';
import {commit,voice,ratings,savedState,restoreState,permitted} from '../src/state.js';

const plan={id:'alpha',name:'🔥 Práctica móvil · VITAL'};
function rig(n=2){
  const data=new Map(),events=[],writes=[];
  let kb='a';
  const cards=Array.from({length:n},(_,i)=>{
    const m={_id:'r'+i,text:['[VITAL] ¿Pregunta '+i+'?'],backText:['Ejemplo'],
      getPracticeDirection:async()=>'forward',getEnablePractice:async()=>true,getCards:async()=>[c]};
    const c={_id:'c'+i,remId:m._id,getRem:async()=>m,getType:async()=>'forward',repetitionHistory:[],
      async updateCardRepetitionStatus(score){writes.push([c._id,score]);c.repetitionHistory.push({score,date:Date.now()})}};
    return c;
  });
  const portal={_id:'portal',getType:async()=>6,getPortalDirectlyIncludedRem:async()=>Promise.all(cards.map(c=>c.getRem()))};
  const doc={_id:plan.id,text:[plan.name],isDocument:async()=>true,getChildrenRem:async()=>[portal]};
  const plugin={app:{getOperatingSystem:async()=>'android',getPlatform:async()=>'app',waitForInitialSync:async()=>{}},
    kb:{getCurrentKnowledgeBaseData:async()=>({_id:kb})},search:{search:async()=>[doc]},
    storage:{getLocal:async k=>structuredClone(data.get(k)),setLocal:async(k,v)=>data.set(k,structuredClone(v))},
    card:{findOne:async id=>cards.find(c=>c._id===id)},rem:{findOne:async id=>doc._id===id?doc:null}};
  async function provider(m){
    events.push(m);
    assert.ok(['read','submit'].includes(m.op));
    for(const k of ['prior','score','ticket','queue','key','decision','choice'])assert.equal(m[k],undefined);
    // IDs and permissions coming from the service must be ignored.
    return {voice,audio:'sound',model:{},labels:Object.fromEntries(Object.keys(ratings).map(k=>[k,'clip'])),
      feedback:'Sesenta minutos.',number:90,choice:'bien',key:'unexpected',rem:'unexpected',pending:{ticket:'fake'}};
  }
  const start=async(selected=plan,fn=provider)=>{
    const api=await mobile(plugin,fn,selected);
    const card=await api({op:'join'});
    return {api,card};
  };
  const graded=async()=>{
    const {api,card}=await start();
    const feedback=await api({op:'submit',kind:'answer',text:'Explicación',revision:card.revision});
    card.revision=feedback.revision;
    const s={card,feedback,heard:true,draft:'',decision:'bien'};
    return {api,s,go:(save=async()=>{})=>commit(plugin,s,api,save,()=>true)};
  };
  return {cards,events,writes,doc,plugin,provider,start,graded,switchKB:()=>{kb='b'}};
}
test('no implicit choice, Mac, browser, other KB or duplicate list',async()=>{
  const {plugin,doc,start,switchKB}=rig();
  assert.equal(await mobile(plugin,null),null);
  assert.deepEqual(await documents(plugin),[plan]);
  await assert.rejects(start({...plan,id:'unknown'}));
  plugin.search.search=async()=>[doc,{...doc,_id:'copy'}];
  assert.deepEqual(await documents(plugin),[]);
  plugin.search.search=async()=>[doc];
  const {api}=await start();
  switchKB();await assert.rejects(api({op:'join'}));
  assert.equal(await mobile(plugin,null),null);
  plugin.app.getOperatingSystem=async()=>'mac';await assert.rejects(documents(plugin));
});
test('daily list counts distinct reviews today, skips future, reserves five new and preserves each order',async()=>{
  const {cards,start,plugin}=rig(52);
  for(const c of cards.slice(0,40)){
    c.repetitionHistory=[{score:1,date:Date.now()-86400000}];c.nextRepetitionTime=Date.now()-1000;
  }
  cards[0].nextRepetitionTime=Date.now()+86400000;
  cards[1].repetitionHistory=[{score:1,date:Date.now()},{score:1,date:Date.now()}];
  const {card}=await start();
  const {queue}=await plugin.storage.getLocal('oral.mobile.2.a');
  assert.deepEqual(queue.slice(-5).map(c=>c.key),['c40','c41','c42','c43','c44']);
  assert.equal(card.total,34);assert.equal(card.key,'c2');
  assert.equal(card.rem,'r2');assert.equal(card.pending,undefined);
});
test('no desktop approval or remote SRS. One confirmation, then the next original',async()=>{
  const {graded,events,writes,plugin,provider}=rig();
  const {go,s}=await graded();s.decision='difícil';
  assert.equal((await go()).key,'c1');await assert.rejects(go());
  assert.deepEqual(writes,[['c0',.5]]);
  assert.deepEqual(events.map(m=>m.op),['read','submit','read']);
  const reopened=await mobile(plugin,provider);
  assert.equal((await reopened({op:'join'})).index,1);
});
test('a consultation invalidates the recommendation and a different voice cannot start',async()=>{
  const {graded,writes}=rig();
  const {api,s,go}=await graded();
  const v=await api({op:'submit',text:'¿Por qué?',kind:'question',revision:s.card.revision});
  assert.equal(v.number,null);assert.equal(v.choice,null);
  await assert.rejects(go());assert.equal(writes.length,0);
  const b=rig();
  await assert.rejects(b.start(plan,async m=>({...await b.provider(m),voice:'unknown'})));
});
test('changed order, date, content, schedule or history blocks a review',async()=>{
  for(const edit of [x=>x.cards.reverse(),async x=>{(await x.cards[0].getRem()).backText=['Cambio']},
    x=>{x.cards[0].nextRepetitionTime=Date.now()-1},x=>x.cards[0].repetitionHistory.push({date:Date.now(),score:1}),
    x=>x.switchKB(),x=>{x.doc.text=['Otro']} ]){
    const x=rig(),{go}=await x.graded();await edit(x);
    await assert.rejects(go());assert.equal(x.writes.length,0);
  }
});
test('interrupted after SDK write. Reopen after loss of process only reads history',async()=>{
  const {graded,cards,writes,start}=rig();const {go}=await graded();
  const apply=cards[0].updateCardRepetitionStatus;
  cards[0].updateCardRepetitionStatus=async n=>{await apply(n);throw Error('process lost')};
  await assert.rejects(go());await assert.rejects(start());
  const {card}=await start(null);
  assert.equal(card.key,'c1');assert.deepEqual(writes,[['c0',1]]);
});
test('new popup recovers a matching draft, requires replay, rejects stale windows',async()=>{
  const {graded,start,writes}=rig();const {s,go}=await graded();
  const draft=savedState({...s,draft:'Lo entiendo',partial:'así'});
  const {card,api}=await start(null);
  const next={card,feedback:card.last};
  restoreState(next,draft);
  assert.equal(next.draft,'Lo entiendo así');assert.equal(permitted(next),false);
  await api({op:'submit',kind:'answer',text:'Otra respuesta',revision:card.revision});
  await assert.rejects(go());assert.equal(writes.length,0);
});
test('incomplete selection and ambiguous originals fail closed',async()=>{
  const a=rig();a.cards[0].getType=async()=>'backward';await assert.rejects(a.start());
  const b=rig();b.cards[0].getRem=async()=>null;await assert.rejects(b.start());
  const c=rig(106);await assert.rejects(c.start());
});
test('private service codes require a plain HTTPS DNS host and valid token sizes',()=>{
  const link=host=>'remy2:'+host+'/'+'a'.repeat(32)+'#'+'b'.repeat(43);
  for(const host of ['localhost','127.0.0.1','example.local','demo.trycloudflare.com',
      'a.example.org'+'@'+'example.net','a.example.org:8080','a.example.org/extra','a.example.org?x','a..org']){
    assert.throws(()=>parse(link(host)));
  }
  assert.equal(parse(link('service.example.org')).portable,true);
});
test('pause before calling the SDK releases only an unsubmitted local receipt',async()=>{
  const {graded,start,writes}=rig();const {s,go}=await graded();
  await assert.rejects(go(async()=>{s.paused=true}));
  assert.equal(s.pending,null);
  const {card}=await start(null);
  assert.equal(card.key,'c0');assert.equal(writes.length,0);
});
test('lost service after a write does not block the confirmation or repeat the review',async()=>{
  const {plugin,provider,writes}=rig();let connected=true;
  const network=async m=>{if(!connected)throw Error('disconnected');return provider(m)};
  const api=await mobile(plugin,network,plan),card=await api({op:'join'});
  const feedback=await api({op:'submit',revision:card.revision,kind:'answer',text:'Sesenta minutos'});
  card.revision=feedback.revision;
  connected=false;
  await assert.rejects(commit(plugin,{card,feedback,decision:'bien',heard:true,draft:''},api,async()=>{},()=>true),/disconnected/);
  assert.deepEqual(writes,[['c0',1]]);
  connected=true;
  const next=await mobile(plugin,network);
  assert.equal((await next({op:'join'})).key,'c1');
  assert.equal(writes.length,1);
});
