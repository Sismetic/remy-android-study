import React from 'react';
import {renderWidget,usePlugin} from '@remnote/plugin-sdk';
import {mount} from './panel.js';
import {isPhone} from './state.js';
import style from './style.css';
function Practice(){
  const p=usePlugin(),element=React.useRef(null);
  React.useEffect(()=>{
    let live=true,dispose;
    isPhone(p).then(enabled=>{
      if(live&&enabled)dispose=mount(p,element.current);
    });
    return ()=>{live=false;dispose?.()};
  },[p]);
  return <div className="oral"><style>{style}</style><div ref={element}/></div>;
}
renderWidget(Practice);
