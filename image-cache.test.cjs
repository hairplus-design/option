'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const code = fs.readFileSync(__dirname + '/supabase-app.js', 'utf8');
const section = (a,b) => code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const stores = new Map();
const caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name,new Map());
    const files = stores.get(name);
    return {
      put: (k,r) => files.set(k,r), match: k => files.get(k)?.clone(),
      keys: () => [...files.keys()], delete: async k => files.delete(k)
    };
  },
  delete: name => stores.delete(name)
};
const location = { href:'https://example.com/option/?v=test' };
let downloads = 0, fail = false;
const BUCKET = 'test', sb = {storage:{from:()=>({download:async path=>{
  downloads++;
  return fail ? {error:Error('offline')} : {data:new Blob([path])};
}})}};
class Image {
  naturalWidth=860; naturalHeight=600;
  async decode() {}
}
const document = {createElement:()=>({
  getContext:()=>({drawImage(){}}),
  toDataURL(type){
    assert.equal(this.width,108);
    assert.equal(this.height,75);
    return 'data:'+type+';base64,AA==';
  }
})};
async function session(passwordUserId) {
  const window={},assetUrls=new Map();
  const api=eval(section('  const assetLoads','  async function uploadAsset')+
    section('  async function localOption','  setupUploadGuide(')+
    '({openAssetStore,clearAssetStore,signAssets,assetBlob,localOption,previewFields,forgetAsset,thumbnail:window.optionStudioThumbnail})');
  await api.openAssetStore(passwordUserId);
  return api;
}
(async()=>{
  const path='shared/'+'a'.repeat(64)+'.png';
  const a=await session('user1');
  const item=await a.localOption({preview_path:path});
  assert.equal(downloads,0);
  const [thumb,blob]=await Promise.all([a.thumbnail(item),a.assetBlob(path)]);
  assert.match(thumb,/^data:image\/webp/);
  assert.equal(await blob.text(),path);
  const urls=await a.signAssets([path,path]);
  assert.equal(urls.get(path),(await a.signAssets([path])).get(path));
  const reload=await session('user1');
  assert.equal(await reload.thumbnail(item),thumb);
  assert.equal(downloads,1);
  const b=await session('user2');
  const fields=await b.previewFields({},'data:image/png;base64,AA==',path);
  const fresh=await b.localOption({fields,preview_path:path});
  assert.equal(await b.thumbnail(fresh),thumb);
  assert.equal(downloads,1);
  assert.equal((await b.localOption({fields,preview_path:'changed'})).thumbnail,'');
  await b.assetBlob(path);
  assert.equal(downloads,2);
  await b.clearAssetStore();
  const again=await session('user2');
  fail=true;
  await assert.rejects(again.assetBlob(path));
  fail=false;
  await again.assetBlob(path);
  assert.equal(downloads,4);
  again.forgetAsset(path);
  await again.assetBlob(path);
  assert.equal(downloads,5);
  console.log('PASS lazy preview, shared fetch, full PNG, reload, account isolation, logout, invalidation, retry');
})();
