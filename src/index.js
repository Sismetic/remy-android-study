import {declareIndexPlugin,WidgetLocation} from '@remnote/plugin-sdk';
import {isPhone} from './state.js';

declareIndexPlugin(async plugin=>{
  if(!await isPhone(plugin))return;
  const open=async()=>{if(await isPhone(plugin))await plugin.widget.openPopup('practice',{},false)};
  await plugin.app.registerWidget('practice',WidgetLocation.Popup,{dimensions:{width:'100%',height:Math.max(280,Math.min(750,screen.height-85))}});
  await plugin.app.registerSidebarButton({id:'oral.android',name:'Repaso oral',description:'Continuar la práctica en español',icon:'🎧',action:open});
  await plugin.app.registerCommand({id:'oral.android.open',name:'Repaso oral',action:open});
  await plugin.app.registerWidget('launcher',WidgetLocation.DeckPage,{dimensions:{height:'auto',width:'100%'}});
},async()=>{});
