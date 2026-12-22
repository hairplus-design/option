'use strict';
// Run with node storage.test.cjs. No live credentials or network needed.
const assert = require('node:assert/strict');
const code = require('node:fs').readFileSync(__dirname + '/supabase-app.js','utf8');
const section = (a,b) => code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const path = i => 'shared/' + String(i).padStart(64,'0') + '.png';
const rows = [{id:'a',photos:[{src:path(1)}],preview_path:path(2)},
              {id:'b',gift_image_path:path(3),photos:[{src:'https://example.org/'+path(4)}]}];
const files = Array.from({length:105},(_,i)=>({name:path(i+1).slice(7),id:i+1,
  updated_at:i===4?new Date().toISOString():'2020-01-01',metadata:{size:2000}}));
const syncedOptions=new Map(), pending=new Map(), signedAssetCache=new Map(), photos=[],window={};
const OPTIONS='options',BUCKET='assets',ready=true,writing=false,applyingGift=false;
let prompt,notice,uploads=0,denied=false;
const $=()=>({}),cloudMessage=()=>{},showAppDialog=p=>prompt=p,showNotice=(...m)=>notice=m;
const removed=[];
const bucket={
  list:async(_,q)=>({data:q.search?files.filter(f=>f.name===q.search):files.slice(q.offset,q.offset+q.limit)}),
  remove:async paths=>{
    if(denied)return {data:[]};
    removed.push(...paths);
    return {data:paths.map(name=>({name}))};
  },
  upload:async (name,blob,opts)=>{
    assert.equal(opts.upsert,false);
    uploads++;
    files.push({name:name.slice(7)});
    return {};
  }
};
const sb={storage:{from:()=>bucket},from:()=>({
  select(){return this},order(){return this},
  range:i=>({data:rows.slice(i,i+1),count:rows.length})
})};
const {uploadAsset,unusedImages,storageReview,cleanupPaths,cleanDeletedAssets}=eval(
  section('  async function uploadAsset','  async function remoteOption')+
  section('  const assetColumns','  async function writeOptionsCache')+
  '({uploadAsset,unusedImages,storageReview,cleanupPaths,cleanDeletedAssets})');
(async()=>{
  const src='data:image/png;base64,YWJj';
  assert.equal(await uploadAsset(src),await uploadAsset(src));
  assert.equal(uploads,1);
  await storageReview();
  assert.equal(removed.length,0);
  assert.match(prompt.subject,/100개/);
  const approved=(await unusedImages()).candidates;
  rows[1].photos.push({storagePath:path(6)});
  files[6]={...files[6],id:700};
  await storageReview(approved);
  assert.equal(removed.length,98);
  assert(removed.every(p=>Number(p.slice(7,-4))>=8));
  cleanupPaths.add(path(1)); cleanupPaths.add(path(8));
  denied=true;
  await assert.rejects(cleanDeletedAssets());
  assert.deepEqual([...cleanupPaths],[path(8)]);
  denied=false;
  await cleanDeletedAssets();
  assert.equal(cleanupPaths.size,0);
  rows.length=0;
  await storageReview();
  assert.match(notice[0],/중단/);
  console.log('PASS duplicate, pagination, shared assets, age, recheck, permission retry and empty database');
})();
