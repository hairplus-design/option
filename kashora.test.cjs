'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const elements={},$=id=>elements[id];
const noop=()=>{};
for(const match of html.matchAll(/<(input|textarea|div) [^>]*id="(k\w+)"([^>]*)>([^<]*)/g)){
 const [,tag,id,attrs,content]=match;
 const value=tag==='textarea'?content:attrs.match(/value="([^"]*)"/)?.[1]||'';
 elements[id]={type:attrs.includes('checkbox')?'checkbox':'text',defaultChecked:attrs.includes('checked'),
   value,defaultValue:value,classList:{toggle:noop},replaceChildren:noop,append:noop,addEventListener(type,fn){this[type]=fn}};
}
elements.standardFields={classList:{toggle:noop}};
const rectangles=[],texts=[],boxes=[],drawn=[];
const ctx={fillRect(...a){rectangles.push(a)},fillText(...a){texts.push(a[0])},measureText:t=>({width:t.length*10}),
  roundRect(...a){boxes.push(a)},drawImage(...a){drawn.push(a)},save:noop,restore:noop,beginPath:noop,closePath:noop,
  fill:noop,stroke:noop,moveTo:noop,lineTo:noop,arc:noop,clip:noop,rect:noop};
const canvas={parentElement:elements.standardFields,toDataURL:()=> 'data:image/png;base64,test'};
const document={fonts:{load:async()=>{}},createElement:()=>({append:noop,setAttribute:noop})};
const cfg={photoPos:{x:215,y:330}},photos=[],activeTemplate='카쇼라',workspaceOptionName='',draw=noop,persistWorkspace=noop;
class Image {naturalWidth=150;naturalHeight=200}
const paintPhotoLayers=noop;
const k=eval(fs.readFileSync(__dirname+'/kashora.js','utf8')+'\nkashora');
k.restore(null);
$('kExtra').checked=false;
$('kExtra').input();
assert.equal($('kDiscount').value,'64');
$('kExtra').checked=true;
$('kExtra').input();
assert.equal($('kDiscount').value,'64');
k.render();
assert.deepEqual([canvas.width,canvas.height],[860,520]);
for(const spec of [[0,0,430,520],[430,467,430,53],[464,405,141,36]])assert(rectangles.some(a=>String(a)===String(spec)));
assert(texts.includes('option 08')&&texts.includes('34,900')&&texts.includes('32,900'));
assert.equal(boxes.filter(a=>a[2]===100&&a[3]===109).length,2);
const state=k.pack(false);
state.photos=[{src:'product'},...['kAll','kAll','kTier'].map((kGift,i)=>({src:'image'+i,kGift}))];
state.fields.kExtra=false;
const restored=k.restore(state);
assert.equal(restored.photos.length,1);
texts.length=0;boxes.length=0;
k.render();
assert(!texts.includes('34,900')&&texts.includes('32,900'));
assert(boxes.some(a=>a[2]===159));
assert.equal(drawn.length,3);
const option=k.pack(true);
assert.deepEqual(option.photos.map(p=>p.kGift),['kAll','kAll','kTier']);
assert.equal(option.fields.kExtra,false);
assert(option.preview.startsWith('data:image/png'));
$('kTier').checked=false;
texts.length=0;k.render();
assert(!texts.includes('금액별 사은품')&&texts.includes('전구매 사은품'));
console.log('PASS dimensions, prices, gift toggles, dynamic width and saved photo separation');
