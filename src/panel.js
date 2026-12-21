import {mobile,documents} from './mobile.js';
import jsQR from 'jsqr';
import {channel,parse} from './link.js';
import {isPhone,localKey,ratings,verify,confirm,commit,permitted,eligible,order,savedState,restoreState} from './state.js';
import {makeSpeech} from './speech.js';

const layout='<main><header><b>Repaso oral</b><span id="count"></span></header>'+
'<div id="status" role="status">Abriendo tu práctica…</div>'+
'<section id="pair" hidden><h1>Estudia con Gonzalo</h1><p>Vincula tu servicio privado una sola vez. Usa solo un código de confianza. El micro se procesa en el teléfono.</p>'+
'<button id="scan" class="main">Escanear código</button><video muted playsinline id="preview" hidden></video>'+
'<details><summary>Introducir código</summary><input type="password" id="code" autocomplete="off" placeholder="Código privado"><button id="connect">Entrar</button></details></section>'+
'<section id="lists" hidden><h1>Elige la práctica de hoy</h1><p>Se usarán las tarjetas originales de la lista sincronizada que elijas.</p><small id="server"></small><div id="options"></div></section>'+
'<section id="room" hidden><small id="deck"></small><h1 id="front"></h1>'+
'<button class="main" id="resume">Escuchar la tarjeta</button>'+
'<article hidden id="reply"><b>Remy</b><strong id="grade"></strong><p id="comment"></p></article>'+
'<div id="actions" hidden><button class="main" id="next" hidden>Siguiente</button><div id="ratings"></div>'+
'<label>Tu intervención<textarea id="draft" rows="3" maxlength="6000" placeholder="Habla o escribe aquí"></textarea></label>'+
'<div class="row"><button id="ask">Preguntar</button><button id="send">Enviar respuesta</button></div>'+
'<div class="row"><button id="repeat">Repetir</button><button id="mic">Activar micro</button><button id="pause">Pausa</button></div></div>'+
'<details><summary>Órdenes de voz</summary><p>Haz una pausa y di «Terminé» para enviar tu explicación o «Preguntar» para consultar sin nota. «Repite la pregunta» lee el frente. Para cambiar la propuesta di «Olvidé», «Difícil», «Bien» o «Fácil». Solo «Siguiente» registra el repaso. «Pausa» apaga el micro. «Terminar» cierra la sesión.</p><p>80 es suficiente y 90 excelente. La transcripción puede equivocarse y usa créditos de RemNote al enviarse.</p></details></section>'+
'<button id="unlink" hidden>Desvincular servicio</button><button id="reopen" hidden>Recuperar sesión</button><button id="end" hidden>Finalizar sesión</button></main>';

export function mount(plugin,root){
  root.innerHTML=layout;
  const $=id=>root.querySelector('#'+id),show=(id,b)=>{$(id).hidden=!b};
  const text=(id,msg)=>{$(id).textContent=msg};
  let alive=true,api,pair,info,storageKey=localKey,scanStream,scanId,epoch=0,saves=Promise.resolve(),listening=false;
  const s={card:null,decision:null,feedback:null,heard:false,pending:null,draft:'',partial:'',
    waiting:false,playing:false,paused:true,closed:false};
  const active=()=>alive&&!document.hidden&&!s.closed;
  const status=msg=>{if(alive)text('status',msg)};
  const buttons=Object.keys(ratings).map(choice=>{
    const b=document.createElement('button');b.textContent=choice;b.onclick=()=>change(choice);
    $('ratings').append(b);return b;
  });
  const speech=makeSpeech(msg=>{if(active()&&!s.paused){status(msg);draw()}},utterance,partial=>{
    if(s.partial===(partial||''))return;
    s.partial=partial||'';draw();void save();
  });
  function save(){
    if(!s.card||s.closed)return Promise.resolve();
    const snap=savedState(s);
    saves=saves.catch(()=>{}).then(()=>plugin.storage.setLocal(storageKey+'.turn',snap));
    saves.catch(()=>{if(alive)fail(Error('No pude guardar el borrador en este dispositivo.'))});
    return saves;
  }
  function draw(){
    if(!alive||!s.card||s.closed)return;
    show('room',true);show('pair',false);show('lists',false);show('unlink',false);show('end',true);
    text('count',(s.card.index+1)+' de '+s.card.total);
    text('deck',info.deck);text('front',s.card.question);
    const disabled=s.waiting||s.playing||s.paused||!!s.pending;
    show('resume',s.paused&&!s.pending);$('resume').disabled=s.waiting;
    text('resume',s.feedback?'Continuar con la respuesta de Remy':s.draft?'Continuar mi respuesta':'Escuchar la tarjeta');
    show('actions',!s.paused&&!s.pending);
    show('reply',!!s.feedback);
    if(s.feedback){
      text('comment',s.feedback.feedback);
      text('grade',eligible(s.feedback)?s.feedback.number+' / 100':'Consulta');
    }
    show('next',!!s.decision);show('ratings',!!s.decision);
    $('next').disabled=!permitted(s);
    text('next',s.decision?'Siguiente · guardar «'+s.decision+'»':'Siguiente');
    buttons.forEach(b=>{b.disabled=disabled;b.setAttribute('aria-pressed',String(b.textContent===s.decision))});
    $('draft').disabled=disabled;
    if($('draft').value!==s.draft)$('draft').value=s.draft;
    $('draft').placeholder=s.partial||'Habla o escribe aquí';
    $('ask').disabled=$('send').disabled=disabled||!s.draft.trim()||!!s.partial;
    $('pause').disabled=s.waiting;$('mic').disabled=disabled;$('repeat').disabled=disabled;
    $('end').disabled=s.waiting||!!s.pending;
    text('mic',speech.live()?'Apagar micro':'Activar micro');
  }
  function stopScan(){
    cancelAnimationFrame(scanId);scanStream?.getTracks().forEach(t=>t.stop());scanStream=null;
    $('preview').srcObject=null;show('preview',false);$('scan').disabled=false;
  }
  async function scan(){
    stopScan();$('scan').disabled=true;
    try{
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(!active()){media.getTracks().forEach(t=>t.stop());return}
      scanStream=media;
      const v=$('preview'),canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true});
      v.srcObject=media;show('preview',true);await v.play();
      const read=()=>{
        if(!active()||!scanStream)return;
        if(v.videoWidth){
          canvas.width=Math.min(720,v.videoWidth);canvas.height=Math.round(canvas.width*v.videoHeight/v.videoWidth);
          c.drawImage(v,0,0,canvas.width,canvas.height);
          const qr=jsQR(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
          if(qr){stopScan();return connect(qr.data)}
        }
        scanId=requestAnimationFrame(read);
      };read();
    }catch{stopScan();status('Sin acceso a la cámara. Puedes pegar el código privado.')}
  }
  function fail(e){
    if(!alive||s.closed)return;
    epoch++;s.waiting=false;s.playing=false;s.paused=true;s.heard=false;s.decision=null;speech.stop();
    draw();show('resume',false);show('reopen',!!pair);show('end',!!pair);
    status(s.pending?'No repitas «Siguiente». Recupera la sesión para comprobar si quedó registrado.':
      (e.message||'Sesión interrumpida.'));
  }
  async function end(notify=true){
    if((s.waiting||s.pending)&&notify)return;
    if(notify&&pair?.portable&&api){
      s.waiting=true;
      try{await api({op:'close'})}catch(e){return fail(e)}
    }
    s.closed=true;++epoch;speech.close();stopScan();
    await saves.catch(()=>{});
    await plugin.storage.setLocal(storageKey+'.turn',null);
    if(!pair?.portable)await plugin.storage.setLocal(storageKey+'.pair',null);
    if(notify&&api&&!pair?.portable)void api({op:'close'}).catch(()=>{});
    if(alive){
      show('room',false);show('pair',false);show('lists',false);show('unlink',false);show('end',false);show('reopen',false);text('count','');
      status(notify?'Sesión cerrada. Vuelve a abrir Repaso oral para entrar.':'RemNote confirmó el último repaso. Terminaste.');
    }
  }
  function setCard(data){
    Object.assign(s,{card:data,feedback:data.last||null,pending:data.pending||null,
      heard:false,draft:'',partial:'',decision:eligible(data.last)?data.last.choice:null});
  }
  async function connect(raw,selected){
    if(s.waiting||s.closed)return;
    s.waiting=true;stopScan();show('reopen',false);show('end',false);
    try{
      if(!await isPhone(plugin))throw Error('Solo disponible en la app para Android.');
      if(raw){
        const candidate=parse(raw);$('code').value='';
        if(candidate.portable){
          status('Verificando la conexión privada…');
          const access=await channel(candidate);
          if(!(await access({op:'hello'})).linked)throw Error('No pude verificar el servicio privado.');
        }
        pair=candidate;
        await plugin.storage.setLocal(storageKey+'.pair',pair);
      }
      if(!pair)throw Error('Falta el código de sesión.');
      status('Buscando la tarjeta de tu sesión…');
      const provider=await channel(pair);
      api=pair.portable?await mobile(plugin,provider,selected):provider;
      if(!api){
        show('pair',false);show('lists',true);show('unlink',true);show('end',false);
        text('server','Tu servicio privado en '+new URL(pair.base).hostname+' recibirá ambas caras de la tarjeta y el texto que envíes a Remy.');
        const box=$('options');box.replaceChildren();
        const choices=await documents(plugin);
        for(const choice of choices){
          const b=document.createElement('button');b.className='main';b.textContent=choice.name;
          b.onclick=()=>connect(null,choice);box.append(b);
        }
        status(choices.length?'Tus listas de RemNote':'No encontré listas móviles sincronizadas. Puedes volver a buscar.');
        show('reopen',!choices.length);s.waiting=false;
        return;
      }
      show('lists',false);show('unlink',false);
      info=await api({op:'join'});
      if(info.finished)return end(false);
      setCard(info);
      const local=await plugin.storage.getLocal(storageKey+'.turn');
      restoreState(s,pair.portable&&local?{...local,pending:null}:local);
      if(s.pending){
        status('Comprobando el repaso sin repetirlo…');
        await confirm(plugin,s.card,s.pending.choice);
        const result=await api({op:'finish',ticket:s.pending.ticket});
        if(result.finished)return end(false);
        setCard(result);
      }
      await verify(plugin,s.card);
      if(!alive)return;
      s.waiting=false;s.paused=true;draw();
      status(s.draft?'Se guardó tu respuesta. Toca para continuar.':'Toca para escuchar con Gonzalo. El micrófono se apaga al salir.');
    }catch(e){s.waiting=false;fail(e)}
  }
  function pause(){
    if(s.closed)return;
    ++epoch;stopScan();speech.stop();s.paused=true;s.playing=false;s.heard=false;
    if(s.partial){s.draft=(s.draft+' '+s.partial).trim();s.partial='';s.decision=null}
    void save();draw();status('En pausa. Tu intervención se conserva.');
  }
  const ready=()=>active()&&!s.paused&&!s.waiting&&!s.playing;
  async function startMic(){
    if(!ready())return;
    try{
      if(!speech.loaded()){
        status('Preparando español. También puedes escribir.');
        await speech.load(pair,info.model);
      }
      if(!ready()||!listening)return;
      status('Activando micrófono…');
      if(await speech.listen())status(s.decision?'Di «Siguiente» para guardar o cambia la propuesta.':'Te escucho. Haz una pausa y di «Terminé».');
    }catch(e){speech.stop();listening=false;if(ready())status('Micro no disponible. Toca Activar micro para reintentar o escribe.')}
    draw();
  }
  async function play(audio,isGrade=false){
    if(!ready())return;
    const ticket=++epoch;s.playing=true;draw();status('Habla Gonzalo.');
    try{
      const ended=await speech.play(audio);
      if(!ended||!active()||ticket!==epoch)return;
      s.playing=false;
      if(isGrade&&s.feedback?.audio===audio&&s.decision&&s.decision!==s.feedback.choice)
        return play(info.labels[s.decision],true);
      if(isGrade)s.heard=true;draw();
      if(listening)await startMic();else status('Puedes escribir o activar el micro.');
    }catch{if(ticket===epoch){pause();status('No pude reproducir a Gonzalo. Toca para reintentar.')}} 
  }
  async function resume(){
    if(!active()||s.pending||s.waiting)return;
    s.paused=false;listening=true;draw();
    try{await speech.unlock();await play(s.feedback?.audio||s.card.audio,!!s.feedback)}
    catch{pause();status('No se pudo iniciar el audio. Toca para reintentar.')}
  }
  async function change(choice){
    if(!ready()||!permitted(s))return;
    s.decision=choice;s.heard=false;void save();
    await play(info.labels[choice],true);
  }
  function edit(value){
    s.draft=value.slice(0,6000);s.decision=null;s.heard=false;draw();void save();
  }
  function utterance(raw){
    if(!ready())return;
    const words=raw.trim();s.partial='';
    const op=order(words,s.paused);
    if(op==='commit'){if(permitted(s))void send('commit');else status('Primero envía tu explicación y escucha la nota.')}
    else if(op==='answer'||op==='question')void send(op);
    else if(op==='pause')pause();
    else if(op==='end')void end();
    else if(op==='front')void play(s.card.audio);
    else if(op==='repeat')void play(s.feedback?.audio||s.card.audio,!!s.feedback);
    else if(s.decision&&Object.hasOwn(ratings,op))void change(op);
    else if(words)edit((s.draft+' '+words).trim());
    draw();
  }
  async function send(kind){
    if(!ready()||s.partial)return;
    try{
      if(kind==='commit'){
        if(!permitted(s))return;
        speech.stop();status('Confirmando el repaso en RemNote…');
        const turn=commit(plugin,s,api,save,active);draw();
        const next=await turn;
        if(next.finished)return end(false);
        if(pair.portable)info=next;
        setCard(next);await verify(plugin,next);
      }else{
        if(!s.draft.trim())return;
        speech.stop();s.waiting=true;s.decision=null;draw();status('Remy está leyendo tu intervención…');
        await verify(plugin,s.card);
        const verdict=await api({op:'submit',kind,text:s.draft,revision:s.card.revision});
        s.card.revision=verdict.revision;s.feedback=verdict;s.heard=false;
        s.decision=kind==='answer'&&eligible(verdict)?verdict.choice:null;
        s.draft='';
      }
      if(!alive)return;
      s.waiting=false;await save();draw();
      if(!active()||s.paused){pause();return}
      await play(s.feedback?.audio||s.card.audio,!!s.feedback);
    }catch(e){fail(e)}
  }
  $('unlink').onclick=async()=>{
    if(s.waiting||api||s.pending)return;
    await plugin.storage.setLocal(storageKey+'.pair',null);pair=null;
    show('lists',false);show('unlink',false);show('pair',true);show('reopen',false);
    status('Servicio desvinculado en este dispositivo.');
  };
  $('resume').onclick=resume;$('connect').onclick=()=>connect($('code').value);
  $('scan').onclick=scan;$('reopen').onclick=()=>connect();$('end').onclick=()=>end();
  $('draft').oninput=()=>edit($('draft').value);
  $('ask').onclick=()=>send('question');$('send').onclick=()=>send('answer');$('next').onclick=()=>send('commit');
  $('repeat').onclick=()=>play(s.feedback?.audio||s.card.audio,!!s.feedback);
  $('mic').onclick=async()=>{if(speech.live()){listening=false;speech.stop();draw();status('Micrófono apagado.')}else{listening=true;await speech.unlock();await startMic()}};
  $('pause').onclick=pause;
  const hide=()=>{if(document.hidden)pause()};
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pause);
  (async()=>{
    if(!await isPhone(plugin))return;
    const kb=await plugin.kb.getCurrentKnowledgeBaseData();
    if(!kb?._id)throw Error('No pude identificar esta cuenta.');
    storageKey=localKey+'.'+kb._id;
    pair=await plugin.storage.getLocal(storageKey+'.pair');
    if(!alive)return;
    if(pair)await connect();else{show('pair',true);status('Conecta Remy y Gonzalo.')}
  })().catch(fail);
  return ()=>{if(!s.closed)pause();alive=false;speech.close();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pause)};
}
