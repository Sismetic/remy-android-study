// vosk-browser 0.0.8 embeds its worker. The model is already cached as
// a digest-checked archive. Do not persist a second unpacked copy under
// a new blob URL every time the Android activity is recreated.
import {readFileSync} from 'node:fs';
export const memoryWorker={
  name:'vosk-memory-cache',
  setup(build){
    build.onLoad({filter:/vosk-browser\/dist\/vosk\.js$/},args=>{
      const source=readFileSync(args.path,'utf8');
      const worker=/createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'/.exec(source)?.[1];
      if(!worker)throw Error('Unsupported Vosk version');
      const body=Buffer.from(worker,'base64').toString();
      const mount='this.Vosk.FS.mount(this.Vosk.IDBFS, {}, storagePath);';
      if(body.split(mount).length!==2)throw Error('Model cache changed');
      const modified=body.replace(mount,'').replaceAll('this.Vosk.syncFilesystem(true)','Promise.resolve()')
        .replaceAll('this.Vosk.syncFilesystem(false)','Promise.resolve()');
      return {contents:source.replace(worker,Buffer.from(modified).toString('base64')),loader:'js'};
    });
  }
};
