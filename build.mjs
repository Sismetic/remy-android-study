import {memoryWorker} from './worker.mjs';
import {build} from 'esbuild';
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const out='dist',widgets=['index','launcher','practice'];
const manifest=JSON.parse(readFileSync('manifest.json'));
if(manifest.requestNative||!manifest.unlisted||!manifest.enableOnMobile||manifest.id!=='sismetic-oral-android')throw Error('Manifest');
mkdirSync(out,{recursive:true});
const files=['index.html','manifest.json','README.md','App.css','snippet.css'];
for(const widget of widgets){
  for(const sandbox of [true,false]){
    const file=widget+(sandbox?'-sandbox':'')+'.js';
    await build({entryPoints:['src/'+widget+(widget==='index'?'.js':'.jsx')],outfile:out+'/'+file,
      target:'es2020',platform:'browser',format:sandbox?'iife':'esm',bundle:true,minify:true,plugins:[memoryWorker],
      loader:{'.css':'text'},legalComments:'inline',define:{'process.env.NODE_ENV':'"production"'},
      banner:sandbox?{}:{js:'const IMPORT_META = import.meta;'}});
    files.push(file);
  }
}
writeFileSync(out+'/index.html','<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script>const k=new URLSearchParams(location.search).get("widgetName");if('+JSON.stringify(widgets)+'.includes(k)){const s=document.createElement("script");s.type="module";s.src=k+"-sandbox.js";document.body.appendChild(s)}</script></body></html>');
for(const k of ['manifest.json','README.md'])copyFileSync(k,out+'/'+k);
const notices=['jsqr/LICENSE','react/LICENSE','react-dom/LICENSE','uuid/LICENSE.md'].map(f=>f+'\n'+readFileSync('node_modules/'+f,'utf8')).join('\n');
writeFileSync(out+'/NOTICES.txt','The bundled vosk-browser 0.0.8 worker uses in-memory files with no secondary persistent model cache. Vosk-browser is licensed under Apache-2.0 (same terms as jsQR).\n'+notices);
files.push('NOTICES.txt');
for(const k of ['App.css','snippet.css'])writeFileSync(out+'/'+k,'/* Styles limited to the Android widget. */');
const zip='RepasoOral-'+Object.values(manifest.version).join('.')+'.zip';
rmSync(zip,{force:true});
execFileSync('zip',['-Xq','../'+zip,...files],{cwd:out});
console.log(zip);

