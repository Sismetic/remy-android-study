import React from 'react';
import {renderWidget,usePlugin} from '@remnote/plugin-sdk';
import {isPhone} from './state.js';

function Launcher(){
  const p=usePlugin(),[ok,show]=React.useState(false);
  React.useEffect(()=>{let live=true;isPhone(p).then(enabled=>{if(live)show(enabled)});return()=>{live=false}},[p]);
  if(!ok)return null;
  return <button style={{width:'100%',padding:14,fontSize:17,color:'#fcf9f1',background:'#164d3b',border:0,borderRadius:10}}
    onClick={async()=>{if(await isPhone(p))await p.widget.openPopup('practice',{},false)}}>Repaso oral · Gonzalo</button>;
}
renderWidget(Launcher);
