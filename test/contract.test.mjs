import test from 'node:test';
import assert from 'node:assert/strict';
import {commit,confirm,eligible,order,permitted,restoreState,savedState,sha,isPhone,verify} from '../src/state.js';
import {parse} from '../src/link.js';
const fingerprint=await sha(new TextEncoder().encode('[VITAL] ¿Una hora?\0Sesenta minutos.'));
function rig(){
  const item={_id:'a',remId:'b',getType:async()=>'forward',repetitionHistory:[],
    async getRem(){return {_id:'b',text:['[VITAL] ',{text:'¿Una hora?'}],backText:['Sesenta minutos.'],
      getCards:async()=>[item],getEnablePractice:async()=>true,getPracticeDirection:async()=>'forward'}},
    async updateCardRepetitionStatus(score){item.repetitionHistory.push({date:Date.now(),score})}};
  const plugin={card:{findOne:async()=>item},app:{getOperatingSystem:async()=>'android',getPlatform:async()=>'app'}};
  const s={card:{key:'a',rem:'b',prior:[],revision:'one',fingerprint},feedback:{number:90,choice:'bien',revision:'one'},
    decision:'bien',draft:'',heard:true,partial:''};
  const rpc=async data=>data.op==='prepare'?{key:data.key,ticket:'one',choice:data.choice}:{finished:true};
  return {plugin,item,s,rpc,go:(persist=async()=>{},active=()=>true)=>commit(plugin,s,rpc,persist,active)};
}
test('exact spoken orders and pause',()=>{
  assert.equal(order('¡Siguiente!'),'commit');assert.equal(order('siguiente tarjeta'),'commit');
  assert.equal(order('Terminé'),'answer');assert.equal(order('Preguntar'),'question');
  for(const words of ['lo siguiente','la siguiente','siguiente siguiente','el siguiente paso'])assert.notEqual(order(words),'commit');
  assert.equal(order('siguiente',true),null);
});
test('only Android in-app',async()=>{
  const {plugin}=rig();
  assert.equal(await isPhone(plugin),true);
  for(const [os,platform] of [['mac','app'],['android','web'],['ios','app'],['windows','app']]){
    plugin.app={getOperatingSystem:async()=>os,getPlatform:async()=>platform};
    assert.equal(await isPhone(plugin),false);
  }
});
test('no approval by number alone',()=>{
  for(const x of [{number:100},{number:70,choice:'bien'},{number:98,choice:'olvidé'},{number:-2,choice:'difícil'},{number:101,choice:'fácil'}])
    assert.equal(eligible(x),false);
});
test('stale, unheard or unfinished answers cannot write',async()=>{
  for(const v of [{decision:null},{partial:'sí'},{draft:'algo'},{waiting:true},{playing:true},{heard:false},{paused:true},
    {closed:true},{pending:{ticket:'old'}},{feedback:{revision:'other',number:90,choice:'bien'}}]){
    const {item,s,go}=rig();Object.assign(s,v);
    assert.equal(permitted(s),false);await assert.rejects(go());assert.equal(item.repetitionHistory.length,0);
  }
});
test('exactly one rating, including manual override',async()=>{
  for(const [choice,score] of [['bien',1],['difícil',.5],['fácil',1.5],['olvidé',0]]){
    const {item,s,go}=rig();s.decision=choice;
    const a=go();await assert.rejects(go());assert.deepEqual(await a,{finished:true});
    assert.equal(item.repetitionHistory.length,1);assert.equal(item.repetitionHistory[0].score,score);
  }
});
test('unexpected original or changed history stops the write',async()=>{
  for(const v of [{remId:'other'},{_id:'other'},{repetitionHistory:[{date:Date.now(),score:1}]},{getType:async()=>'backward'}]){
    const {item,go}=rig();Object.assign(item,v);
    const n=item.repetitionHistory.length;
    await assert.rejects(go());assert.equal(item.repetitionHistory.length,n);
  }
  const {plugin,s}=rig();await assert.rejects(verify(plugin,{...s.card,fingerprint:'stale'}));
});
test('leaving before write or storage failure does not rate',async()=>{
  const {item,go}=rig();let active=true;
  await assert.rejects(go(async()=>{active=false},()=>active));
  assert.equal(item.repetitionHistory.length,0);
  const b=rig();await assert.rejects(b.go(async()=>{throw Error('full')}));assert.equal(b.item.repetitionHistory.length,0);
});
test('recover crash after write with readback only',async()=>{
  const {plugin,s,item,go}=rig();let persisted;
  const write=item.updateCardRepetitionStatus;
  item.updateCardRepetitionStatus=async n=>{await write(n);throw Error('lost receipt')};
  await assert.rejects(go(async()=>{persisted=savedState(s)}));
  const next=rig().s;restoreState(next,persisted);
  assert.equal(permitted(next),false);assert.ok(await confirm(plugin,next.card,next.pending.choice,1));
  assert.equal(item.repetitionHistory.length,1);
  item.repetitionHistory[0].isCram=true;await assert.rejects(confirm(plugin,next.card,'bien',1));
});
test('draft survives process eviction only on matching turn',()=>{
  const {s}=rig();s.draft='Mi respuesta';s.partial='continúa';
  const recovered=rig().s;restoreState(recovered,savedState(s));
  assert.equal(recovered.draft,'Mi respuesta continúa');assert.equal(recovered.heard,false);assert.equal(recovered.decision,null);
  const other=rig().s;restoreState(other,{...savedState(s),revision:'other'});assert.equal(other.draft,'');
});
test('only protocol codes, no arbitrary URLs',()=>{
  for(const v of ['https://example.com','javascript:alert(1)','remy1:localhost/',''])assert.throws(()=>parse(v));
  const sample='remy1:dummy.example.trycloudflare.com/'+'a'.repeat(32)+'#'+'b'.repeat(43);
  assert.throws(()=>parse(sample));assert.ok(parse(sample.replace('dummy.','')).base.endsWith('/'));
});
