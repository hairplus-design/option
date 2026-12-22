'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const cloud=fs.readFileSync(__dirname+'/supabase-app.js','utf8');
const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script[1]);
const savedOptionsKey='test',renderSavedOptions=()=>{},showNotice=()=>assert.fail();
let items,order;
const localStorage={getItem:()=>JSON.stringify(items),setItem:(_,value)=>items=JSON.parse(value)};
const window={optionStudioSaveOrder:(template,rows)=>order=rows.filter(r=>r.template===template).map(r=>r.id)};
const duplicate=eval(section(html,'function getSavedOptions','function reorderSavedOptions')+'duplicateSavedOption');
const {remoteOption,localOption,orderedOptions}=eval(
 section(cloud,'  async function previewFields','  window.optionStudioThumbnail')+
 section(cloud,'  async function uploadAsset','  setupUploadGuide(')+
 section(cloud,'  function orderedOptions','  async function ensureOrder')+
 '({remoteOption,localOption,orderedOptions})');
const orderRecords=new Map();
(async()=>{
 for(const template of ['스마트스토어','선물세트','카쇼라']){
  const source={id:crypto.randomUUID(),template,name:'세트',folder:'하위',fields:{giftIcon:'purpleBloom',kAll:true},cfg:{photoOffset:-10},
    photos:[{src:'p',storagePath:'p',targetHeight:310},{src:'g',storagePath:'g',kGift:'kAll',giftHeight:74}],
    smartGiftImagePath:'gift',previewPath:'preview',thumbnail:'data:image/webp;base64,AA=='};
  items=[source,{...source,id:crypto.randomUUID(),template:'other',name:'세트 (1)'},{...source,id:crypto.randomUUID(),name:'세트 (3)',folder:'다른 폴더'}];
  duplicate(source.id);
  assert.equal(items[1].name,'세트 (1)');
  duplicate(items[1].id);
  assert.equal(items[2].name,'세트 (2)');
  duplicate(source.id);
  assert.equal(items[1].name,'세트 (4)');
  assert.deepEqual(items[0],source);
  assert.equal(new Set(order).size,5);
  orderRecords.set(template,order);
  const rows=await Promise.all(items.filter(r=>r.template===template).map(remoteOption));
  const reloaded=orderedOptions(rows.reverse());
  assert.deepEqual(reloaded.map(r=>r.id),order);
  const copy=await localOption(reloaded[1]);
  for(const key of ['fields','cfg','photos','smartGiftImagePath','previewPath','thumbnail','folder'])assert.deepEqual(copy[key],source[key]);
  items[1].photos[0].targetHeight=100;
  assert.deepEqual(items[0],source);
 }
 console.log('PASS duplicate names, folders, order, settings, asset paths and thumbnails in all three tabs');
})();
