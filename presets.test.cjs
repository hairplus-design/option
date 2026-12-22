'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const cloud=fs.readFileSync(__dirname+'/supabase-app.js','utf8');
const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
const nodes={},$=id=>nodes[id]??={classList:{toggle(){}},replaceChildren(...options){this.options=options;this.value=''}};
const pending=new Map(),writes=[];
let raw=JSON.stringify({plain:{theme:'#111111'},frame:{theme:'#222222',themeBackground:true}});
const ctx=vm.createContext({
 $,activeTemplate:'스마트스토어',cfg:{theme:'#000000',highlight:'#ffffff',photoOffset:10},
 Option:function(text,value){this.text=text;this.value=value},
 draw(){},persistWorkspace(){},showNotice(title){assert.equal(title,'템플릿 저장 완료')},
 localStorage:{getItem:()=>raw,setItem(key,next){ctx.queuePresetChanges(raw,next);raw=next}},
 ready:true,syncing:false,json:JSON.parse,orderPrefix:'order:',folderPrefix:'folder:',keys:{templates:'templates'},
 pending,flushPending(){},TEMPLATES:'templates',
 sb:{auth:{getUser:async()=>({data:{user:{id:'test'}}})},from:()=>({upsert:async row=>{writes.push(row);return {}}})}
});
vm.runInContext([
 slice(html,'function restoreThemeColor()', 'let activeTemplate='),
 slice(html,'const presetPrefix=', 'function setupUploadGuide('),
 slice(html,"$('saveTemplate').onclick=", 'const savedOptionsKey='),
 slice(cloud,'function queuePresetChanges(', 'async function writeFoldersCache(')
].join('\n'),ctx);
const toggle=checked=>$('themeBackground').onchange({target:{checked}});
const list=()=>$('savedTemplates').options.slice(1).map(o=>o.text);
function save(name,color){
 $('templateName').value=name;
 ctx.cfg.theme=color;
 $('saveTemplate').onclick();
}
function load(name,color){
 const el=$('savedTemplates');
 el.value=el.options.find(o=>o.text===name).value;
 $('loadTemplate').onclick();
 assert.equal(ctx.cfg.theme,color);
 assert.equal(ctx.cfg.photoOffset,10);
}
ctx.restoreThemeColor();
assert.deepEqual(list(),['plain']);
save('frame','#333333');
toggle(true);
assert.deepEqual(list(),['frame']);
save('plain','#444444');
save('plain','#555555');
assert.equal(pending.size,2);
load('frame','#222222');
load('plain','#555555');
toggle(false);
load('plain','#111111');
load('frame','#333333');
toggle(true);
for(const tab of ['선물세트','카쇼라']){
 ctx.activeTemplate=tab;
 ctx.restoreThemeColor();
 assert.deepEqual(list(),['plain','frame']);
}
Promise.all([...pending.values()].map(write=>write())).then(()=>{
 assert.deepEqual(writes.map(w=>w.config.theme),['#333333','#555555']);
 assert(writes.every(w=>!['plain','frame'].includes(w.name)));
 console.log('PASS separate lists, legacy presets, same names, toggles and isolated writes');
});
