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
const rectangles=[],texts=[],boxes=[],drawn=[],positions=[],downloads=[];
let offset=0;
const stack=[];
const giftNumbers=new Map([['sample','08']]);
const currentGiftNumber=()=>giftNumbers.get('sample');
const window={optionStudioSignAssets:async()=>new Map()};
const decodeOptionPhotos=async images=>images.map(()=>new Image());
elements.download={}; elements.downloadSelectedOptions={};
const ctx={fillRect(...a){a[1]+=offset;rectangles.push(a)},fillText(...a){texts.push(a[0]);positions.push([a[0],a[2]+offset])},measureText:t=>({width:t.length*10}),
  roundRect(...a){boxes.push(a)},drawImage(...a){drawn.push(a)},save(){stack.push(offset)},restore(){offset=stack.pop()},translate(x,y){offset+=y},beginPath:noop,closePath:noop,
  fill:noop,stroke:noop,moveTo:noop,lineTo:noop,arc:noop,clip:noop,rect:noop};
const canvas={getContext:()=>ctx,parentElement:elements.standardFields,toDataURL:()=> 'data:image/png;base64,test'};
const controls={};
const document={fonts:{load:async()=>{}},body:{appendChild:noop},createElement:tag=>tag==='canvas'?{...canvas}:({
  append:noop,setAttribute(key,name){if(tag==='input')controls[name]=this},remove:noop,click(){downloads.push(this.download)}
})};
const cfg={photoPos:{x:215,y:330}},photos=[],activeTemplate='카쇼라',workspaceOptionName='',draw=noop,persistWorkspace=noop;
class Image {naturalWidth=150;naturalHeight=200}
let photoOrigin;
const drawProductPhoto=(ctx,...args)=>ctx.drawImage(...args);
const paintPhotoLayers=(ctx,layers,x)=>{photoOrigin=x};
const k=eval(fs.readFileSync(__dirname+'/kashora.js','utf8')+'\nkashora');
const setPhotoAlign=noop;
k.restore(null);
assert.equal($('kTier').checked,false);
$('kTier').checked=true;
$('kAll').checked=false;
$('kItems').value='test';
$('kNormal').value='1234';
k.reset();
assert.equal($('kSet').value,'옵션명');
assert.equal($('kItems').value,'구성품');
assert.equal($('kAll').checked,true);
assert.equal($('kTier').checked,false);
assert.equal($('kTierBox').hidden,true);
k.restore(null);
for(const [id,value] of Object.entries({kNormal:'99600',kDeal:'34900',kCoupon:'32900',kUnit:'16450'})){
 assert.equal($(id).value,'0');
 $(id).value=value;
}
$('kTier').checked=true;
assert.equal($('kDiscount'),undefined);
assert.equal($('kNo'),undefined);
k.render();
cfg.photoAlign='left';
cfg.photoPos.x=110;
photos.push(new Image());
k.render();
assert.equal(photoOrigin,215-300/2);
photos.pop();
assert.deepEqual([canvas.width,canvas.height],[860,520]);
for(const spec of [[0,0,430,520],[430,467,430,53],[464,405,141,36]])assert(rectangles.some(a=>String(a)===String(spec)));
assert(texts.includes('option 08')&&texts.includes('34,900')&&texts.includes('32,900'));
assert(texts.includes('67'));
const customLabels={kNormalLabel:'소비자가',kDealLabel:'행사가',kCouponLabel:'최종혜택가',kUnitLabel:'개당 가격'};
for(const [id,label] of Object.entries(customLabels)) $(id).value=label;
const custom=k.pack(true);
k.restore(null);
assert.equal($('kCouponLabel').value,'쿠폰 적용가');
k.restore(custom);
texts.length=0;k.render();
for(const label of Object.values(customLabels)) assert(texts.includes(label));
$('kDeal').value='12345';
$('kExtra').checked=false;
texts.length=0;
k.render();
assert(!texts.includes('행사가'));
assert(texts.includes('67'));
$('kCoupon').value='49800';
$('kShowDetail').checked=false;
$('kShowNo').checked=false;
positions.length=0;texts.length=0;rectangles.length=0;
k.render();
assert(texts.includes('50')&&!texts.includes('option 08')&&!texts.includes('상품 자세히 보기'));
assert(positions.some(([t,y])=>t===$('kSet').value&&y===58));
assert(rectangles.some(([x,y,w,h])=>w===141&&h===36&&y+h===492));
assert(!rectangles.some(a=>a[2]===430&&a[3]===53));
$('kShowDetail').checked=true;
giftNumbers.set('sample','05');
texts.length=0;k.render();
assert(texts.includes('상품 자세히 보기')&&!texts.includes('option 05'));
$('kShowNo').checked=true;
$('kCoupon').value='32900';
boxes.length=0; k.render();
assert(texts.includes('option 05'));
assert.equal(boxes.filter(a=>a[2]===100&&a[3]===109).length,2);
assert.deepEqual(rectangles.filter(a=>a[3]===1 && a[1]<380).map(a=>a[0]),[613,613]);
assert(positions.some(([value,y])=>value==='16,450'&&y===438));
assert(positions.some(([value,y])=>value==='원'&&y===438));
const state=k.pack(false);
state.photos=[{src:'product'},...['kAll','kAll','kTier'].map((kGift,i)=>({src:'image'+i,kGift}))];
state.fields.kExtra=false;
const restored=k.restore(state);
assert.equal(restored.photos.length,1);
texts.length=0;boxes.length=0;
k.render();
assert(!texts.includes('34,900')&&texts.includes('32,900'));
assert(boxes.some(a=>a[2]===153));
assert.equal(drawn.length,3);
const left=boxes.find(a=>a[2]===153)[0];
assert.equal(drawn[1][1]-left,14);
assert.equal(left+153-drawn[2][1]-drawn[2][3],14);
assert.equal(drawn[2][1]-drawn[1][1]-drawn[1][3],5);
assert(!controls['전구매 사은품 2 간격']);
function setControl(n,label,value,group='전구매 사은품'){
  const input=controls[group+' '+n+' '+label];
  input.value=String(value);
  input.oninput();
}
setControl(1,'높이',60);
setControl(1,'하단 여백',6);
setControl(1,'간격',12);
setControl(2,'높이',72);
setControl(2,'하단 여백',-3);
setControl(1,'높이',70,'금액별 사은품');
setControl(1,'하단 여백',-4,'금액별 사은품');
drawn.length=0;
k.render();
assert.equal(drawn[1][4],60);
assert.equal(drawn[1][2],383+66-30-6);
assert.equal(drawn[2][4],72);
assert.equal(drawn[2][2],383+66-36+3);
assert.equal(drawn[2][1]-drawn[1][1]-drawn[1][3],12);
assert.equal(drawn[0][4],70);
assert.equal(drawn[0][2],383+66-35+4);
const option=k.pack(true);
k.restore({...state,fields:{...state.fields,kAllHeight:'55',kAllBottom:'-2',kTierHeight:'66',kTierBottom:'2'}});
assert.equal(controls['금액별 사은품 1 높이'].value,66);
assert.equal(controls['금액별 사은품 1 하단 여백'].value,2);
assert.equal(controls['전구매 사은품 2 높이'].value,55);
assert.equal(controls['전구매 사은품 1 하단 여백'].value,-2);
k.restore(option);
assert.equal(controls['전구매 사은품 1 하단 여백'].value,6);
assert.equal(controls['전구매 사은품 2 높이'].value,72);
assert.equal(controls['전구매 사은품 1 간격'].value,12);
assert.equal(controls['금액별 사은품 1 하단 여백'].value,-4);
assert.deepEqual(option.photos.map(p=>p.kGift),['kAll','kAll','kTier']);
assert.equal(option.fields.kExtra,false);
assert(option.preview.startsWith('data:image/png'));
$('kTier').checked=false;
texts.length=0;k.render();
assert(!texts.includes('금액별 사은품')&&texts.includes('전구매 사은품'));

const gift=k.batchGift();
assert.deepEqual(gift.keys,['kAll']);
const row={photos:[{src:'product'},{src:'old',kGift:'kAll'},{src:'other',kGift:'kTier'}],fields:{kCoupon:'1200',kTier:true,kAll:false}};
const changes=k.mergeGifts(row,gift,gift.images);
assert.deepEqual(changes.photos.map(p=>p.src),['product','other','image0','image1']);
assert.deepEqual(changes.fields,{kCoupon:'1200',kTier:true,kAll:true});
assert.deepEqual(gift.images.map(p=>[p.giftHeight,p.giftBottom,p.giftGap]),[[60,6,12],[72,-3,5]]);
(async()=>{
  drawn.length=0;
  await k.download();
  assert.deepEqual(drawn.map(a=>a[4]),[60,72,60,72]);
  assert.equal(drawn[1][1]-drawn[0][1]-drawn[0][3],12);
  assert.equal(downloads.length,2);
  assert(downloads[0].startsWith('05_')&&downloads[0].endsWith('_01.png'));
  assert(downloads[1].endsWith('_02.png'));
  const item={...option,name:'Sample',fields:{...option.fields,kShowNo:false,kShowDetail:false}};
  texts.length=0;
  await k.download([{item,number:'07'},{item:{...item,name:'Other'},number:'14'}]);
  assert.deepEqual(downloads.slice(2),['07_Sample_01.png','07_Sample_02.png','14_Other_01.png','14_Other_02.png']);
  assert.equal(texts.filter(t=>t==='상품 자세히 보기').length,2);
  assert.equal(texts.filter(t=>t==='option 07').length,1);
  assert.equal(texts.filter(t=>t==='option 14').length,1);
  assert.equal(texts.filter(t=>t==='최종혜택가').length,4);
  assert.equal(texts.filter(t=>t==='개당 가격').length,4);
  assert.equal(item.fields.kShowDetail,false);
  // Exercise the Supabase batch patch with a different product and price per option.
  const bridge=fs.readFileSync(__dirname+'/supabase-app.js','utf8');
  const kashora=k, ready=true, pending=new Map(),writing=false, OPTIONS='options';
  const syncedOptions=new Map(), cleanupPaths=new Set();
  let applyingGift=false;
  const targets=['A','B'].map(id=>({id,name:id}));
  let memoryOptionsValue=JSON.stringify(targets);
  const rows=targets.map((t,i)=>({...t,config:cfg,updated_at:'v1',fields:{...state.fields,kCoupon:String(100+i)},
    photos:[{src:t.id},{src:'old',kGift:'kAll'},{src:'keep',kGift:'kTier'}]}));
  const sb={from:()=>({
    select(){return this},eq(key,v){this[key]=v;return this},
    in(){assert.equal(this.template_key,'카쇼라');return {data:rows}},
    update(patch){this.patch=patch;return this},
    single(){assert.equal(this.updated_at,'v1');return {data:{...rows.find(r=>r.id===this.id),...this.patch}}}
  })};
  const uploadAsset=async src=>src,ensureOrder=noop,previewFields=async fields=>fields;
  const localOption=async data=>data,optionPaths=data=>data.photos.map(p=>p.src),flushPending=noop;
  eval(bridge.slice(bridge.indexOf('  window.optionStudioApplyGift ='),bridge.indexOf("  $('retryCloudSave').onclick")));
  const failures=await window.optionStudioApplyGift(targets,gift,noop);
  assert.deepEqual(failures,[]);
  JSON.parse(memoryOptionsValue).forEach((saved,i)=>{
    assert.equal(saved.fields.kCoupon,String(100+i));
    assert.deepEqual(saved.photos.map(p=>p.src),[targets[i].id,'keep','image0','image1']);
    assert.deepEqual(saved.photos.slice(2).map(p=>p.giftHeight),[60,72]);
    assert.equal(saved.photos[2].giftGap,12);
  });
  assert.deepEqual([...cleanupPaths],['old']);
  console.log('PASS Kashora layout, automatic price/number, batch gift patch, paired single and selection downloads');
})();
