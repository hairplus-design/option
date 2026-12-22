// 카쇼라 uses the common product layers and stores gift photos as tagged assets.
const kashora = (() => {
  const groups = { kAll: '전구매 사은품', kTier: '금액별 사은품' };
  const priceLabels = ['kNormalLabel','kDealLabel','kCouponLabel','kUnitLabel'];
  const giftControls = keys => keys.includes('kTier') ? ['kTierHeight','kTierBottom'] : [];
  const giftSettings = giftControls(Object.keys(groups));
  const fields = ['kShowNo','kShowDetail','kSet','kItems','kNormal','kExtra','kDeal','kCoupon','kUnit','kAll','kTier',...priceLabels,...giftSettings];
  const gifts = { kAll: [], kTier: [] };
  const defaultColor = '#507fdb', defaultBackground = '#edf1fc';
  let fontLoad, generation = 0;

  function syncColors() {
    $('kashoraThemeColor').value = cfg.kashoraTheme || defaultColor;
    $('kashoraBackground').value = cfg.kashoraBackground || defaultBackground;
  }
  $('kashoraBackground').oninput = e => {
    cfg.kashoraBackground = e.target.value;
    draw(); persistWorkspace();
  };

  function toggleFields() {
    $('kDealRow').hidden = !$('kExtra').checked;
    for (const key of Object.keys(groups)) $(key+'Box').hidden = !$(key).checked;
  }

  function giftPhoto(data,values={}) {
    if (data.kGift!=='kAll') return data;
    return {...data,
      giftHeight:Math.max(1,Number(data.giftHeight ?? values.kAllHeight)||80),
      giftBottom:Number(data.giftBottom ?? values.kAllBottom)||0,
      giftGap:Math.max(0,Number(data.giftGap ?? 5))
    };
  }

  function photoControl(photo,index,key,title,fallback,min) {
    const label=document.createElement('label'), input=document.createElement('input');
    label.textContent=title+'(px)';
    input.type='number';
    if(min!==undefined)input.min=min;
    input.value=photo[key];
    input.setAttribute('aria-label','전구매 사은품 '+(index+1)+' '+title+'(px)');
    input.oninput=()=>{
      const value=input.value===''?fallback:Number(input.value);
      photo[key]=min===undefined?value:Math.max(min,value);
      draw();persistWorkspace();
    };
    input.onblur=()=>{input.value=photo[key]};
    label.append(input);
    return label;
  }

  function refreshGifts(key) {
    const list = $(key+'List');
    list.replaceChildren();
    for (const [index,photo] of gifts[key].entries()) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.title = photo.name + ' 삭제';
      remove.setAttribute('aria-label',remove.title);
      const img = new Image();
      img.src = photo.src;
      img.alt = photo.name;
      remove.append(img);
      remove.onclick = () => {
        gifts[key] = gifts[key].filter(p => p !== photo);
        refreshGifts(key); draw(); persistWorkspace();
      };
      if(key==='kAll'){
        const row=document.createElement('div');
        row.className='k-gift-row';
        row.append(remove,photoControl(photo,index,'giftHeight','높이',80,1),
          photoControl(photo,index,'giftBottom','하단 위치',0));
        if(index<gifts[key].length-1)row.append(photoControl(photo,index,'giftGap','간격',5,0));
        list.append(row);
      }else list.append(remove);
    }
  }

  function loadGift(data,values) {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.src = data.src;
    return { ...giftPhoto(data,values), im };
  }

  for (const key of Object.keys(groups)) {
    $(key+'File').onchange = async e => {
      const files = Array.from(e.target.files), version = generation;
      e.target.value = '';
      for (const file of files) {
        const photo = loadGift({ name:file.name, src:URL.createObjectURL(file), kGift:key });
        try {
          await photo.im.decode();
          if (generation !== version || activeTemplate !== '카쇼라') return;
          gifts[key].push(photo);
        } catch (_) {
          URL.revokeObjectURL(photo.src);
          showNotice('사은품 이미지','이미지를 열 수 없습니다.',file.name);
        }
      }
      refreshGifts(key); draw(); persistWorkspace();
    };
  }

  for (const id of fields) $(id).addEventListener('input', () => {
    toggleFields();
    draw(); persistWorkspace();
  });

  function readFields() {
    const values = {};
    for (const id of fields) values[id] = $(id).type === 'checkbox' ? $(id).checked : $(id).value;
    return values;
  }

  function pack(forSave, number=currentGiftNumber()) {
    const values = readFields();
    const all = photos.map(im => ({
      name:im._name || im.name || '', src:im.src, storagePath:im._storagePath || '',
      targetHeight:im.targetHeight, gapAfter:im.gapAfter, bottomMargin:im.bottomMargin
    }));
    for (const group of Object.values(gifts)) {
      for (const {im, ...photo} of group) all.push(photo);
    }
    const item = { fields:values, cfg:structuredClone(cfg), photos:all, workspaceOptionName };
    if (forSave) {
      if (![...photos,...Object.values(gifts).flat().map(p=>p.im)].every(im=>im.naturalWidth)) {
        throw new Error('이미지 로딩 중');
      }
      const output=document.createElement('canvas');
      renderTo(output,{cfg,photos,gifts,values},number);
      item.template = activeTemplate;
      item.preview = output.toDataURL('image/png');
      delete item.workspaceOptionName;
    }
    return item;
  }

  function restore(state) {
    generation++;
    const enabled = activeTemplate === '카쇼라';
    $('kashoraFields').classList.toggle('hide', !enabled);
    $('standardFields').classList.toggle('hide', enabled);
    canvas.parentElement.classList.toggle('kashora-preview', enabled);
    if (!enabled) return state;
    fontLoad ??= Promise.allSettled(['italic 700 22px KSerif','500 25px KNumber','700 30px KNumber',
      'italic 900 48px KNumber','300 20px KBarun','400 25px KBarun','700 20px KBarun']
      .map(font => document.fonts.load(font))).then(() => { if (activeTemplate === '카쇼라') draw(); });
    const old = state?.fields || {};
    const values = state && !('kSet' in old) ? {
      kSet:old.name, kItems:'', kNormal:old.normal, kDeal:old.event, kCoupon:old.finalPrice,
      kUnit:'', kAll:false, kTier:false
    } : old;
    for (const id of fields) {
      const el = $(id);
      if (el.type === 'checkbox') el.checked = values[id] ?? el.defaultChecked;
      else el.value = values[id] ?? el.defaultValue;
    }
    const images = state?.photos || [];
    const version = generation;
    for (const key of Object.keys(groups)) {
      gifts[key] = images.filter(p => p.kGift === key).map(p=>loadGift(p,values));
      for (const photo of gifts[key]) {
        photo.im.onload = () => { if (version === generation) draw(); };
      }
      refreshGifts(key);
    }
    toggleFields();
    if (!state) return state;
    return {...state, photos:images.filter(p=>!p.kGift)};
  }

  function reset() {
    restore(null);
    for (const id of fields) {
      if ($(id).type === 'checkbox') $(id).checked = id==='kShowNo' || id==='kShowDetail';
      else $(id).value = priceLabels.includes(id) || giftSettings.includes(id) ? $(id).defaultValue : '';
    }
    cfg.photoPos = {x:215,y:330};
    cfg.photoAlign = 'center';
    toggleFields();
    setPhotoAlign('center',true);
  }

  function drawNumber(context,number,color=defaultColor) {
    context.save();
    context.globalAlpha=0.6;
    context.fillStyle=color;
    context.textAlign='left';
    context.font='italic 700 22px KSerif, serif';
    context.fillText('option '+number,462,58,365);
    context.restore();
  }

  function render() {
    renderTo(canvas,{cfg,photos,gifts,values:readFields()},currentGiftNumber());
  }

  function batchGift() {
    const keys=Object.keys(groups).filter(key=>$(key).checked && gifts[key].length);
    if (!keys.length) return null;
    const images=keys.flatMap(key=>gifts[key].map(({im,...photo})=>photo));
    const settings=Object.fromEntries(giftControls(keys).map(id=>[id,$(id).value]));
    return { template:'카쇼라', keys, images, settings, src:images[0].src,
      name:keys.map(key=>groups[key]+' '+gifts[key].length+'개').join(' · '),
      numbers:new Map(giftNumbers) };
  }

  function mergeGifts(row,gift,uploads) {
    const fields={...row.fields,...gift.settings};
    for (const key of gift.keys) fields[key]=true;
    const photos=(row.photos||[]).filter(photo=>!gift.keys.includes(photo.kGift));
    return {fields,photos:[...photos,...uploads]};
  }

  async function savedSource(item) {
    const images=(item.photos||[]).map(photo=>/^(blob:|data:)/i.test(photo.src)
      ? {...photo,storagePath:''} : photo);
    const signed=await window.optionStudioSignAssets(images.map(p=>p.storagePath||p.src));
    const decoded=await decodeOptionPhotos(images,signed);
    const source={cfg:item.cfg||item.config,photos:[],gifts:{kAll:[],kTier:[]},values:item.fields};
    decoded.forEach((im,i)=>{
      const key=images[i].kGift;
      if (Object.hasOwn(groups,key)) source.gifts[key].push({...giftPhoto(images[i],item.fields),im});
      else source.photos.push(im);
    });
    return source;
  }

  async function preview(row,number) {
    const output=document.createElement('canvas');
    const source=await savedSource(row);
    await fontLoad;
    renderTo(output,source,number);
    return output.toDataURL('image/png');
  }

  async function download(entries) {
    const button=$(entries?'downloadSelectedOptions':'download');
    if (button.disabled) return;
    const jobs=entries||[{number:currentGiftNumber(),item:{...pack(false),name:workspaceOptionName||$('kSet').value}}];
    const failed=[];
    button.disabled=true;
    try {
      await fontLoad;
      for (const {item,number} of jobs) {
        try {
          const source=await savedSource(item);
          const title=(item.name||'kashora').trim().replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,70)||'kashora';
          const output=document.createElement('canvas');
          for (const show of [true,false]) {
            renderTo(output,source,number,show,show);
            const a=document.createElement('a');
            a.download=number+'_'+title+(show?'_01.png':'_02.png');
            a.href=output.toDataURL('image/png');
            document.body.appendChild(a);
            a.click();a.remove();
            await new Promise(resolve=>setTimeout(resolve,250));
          }
        } catch (error) {
          console.error(error);
          failed.push(item.name||number);
        }
      }
    } finally { button.disabled=false; }
    if (failed.length) showNotice('PNG 다운로드 실패','이미지를 확인해 주세요.',failed.join(', '));
  }

  function renderTo(canvas,{cfg,photos,gifts,values},number,showNo=values.kShowNo!==false,showDetail=values.kShowDetail!==false) {
    const ctx=canvas.getContext('2d');
    canvas.width = 860; canvas.height = 520;
    const color = cfg.kashoraTheme || defaultColor;
    const rect = (x,y,w,h,c) => {ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
    function text(value,x,y,font,fill,max,align='left') {
      ctx.font=font;ctx.fillStyle=fill;ctx.textAlign=align;
      ctx.fillText(value,x,y,max);
    }
    const kr = (weight,size) => weight+' '+size+'px KBarun, NanumBarunGothic, sans-serif';
    const num = (weight,size) => weight+' '+size+'px KNumber, Arial, sans-serif';
    rect(0,0,860,520,'#fff');
    rect(0,0,430,520,cfg.kashoraBackground || defaultBackground);
    ctx.save();
    ctx.beginPath(); ctx.rect(0,0,430,520); ctx.clip();
    let cursor=0,left=0,right=0;
    const layers = photos.filter(im=>im.naturalWidth).map(im=>{
      const h=Math.max(20,+im.targetHeight||400), w=h*im.naturalWidth/im.naturalHeight;
      const x=cursor;
      left=Math.min(left,x); right=Math.max(right,x+w);
      cursor+=w+(Number(im.gapAfter)||0);
      return {im,x,w,h};
    });
    const origin=cfg.photoAlign==='left' ? 16-left : cfg.photoPos.x-(left+right)/2;
    paintPhotoLayers(ctx,layers,origin+(Number(cfg.photoOffset)||0),cfg.photoPos.y+140);
    ctx.restore();

    const circle=(x,y,r,c)=>{ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=c;ctx.fill();};
    circle(363,76,54,'white'); circle(363,76,51,color);
    const normal=Number(values.kNormal), coupon=Number(values.kCoupon);
    const rate=normal>0 && values.kCoupon!=='' && Number.isFinite(coupon) ? Math.round((normal-coupon)*100/normal) : 0;
    const discount=String(Math.max(0,Math.min(100,rate)));
    ctx.font=num('italic 900',48);
    const dw=Math.min(ctx.measureText(discount).width,62);
    text(discount,363-(dw+27)/2,93,ctx.font,'white',62);
    text('%',363+(dw-27)/2,93,num('italic 900',28),'white',27);

    const visible=Object.keys(groups).filter(key=>values[key]);
    const extra=visible.reduce((n,key)=>n+Math.max(0,gifts[key].length-1),0);
    const step=extra ? Math.min(59,(390-100*visible.length-16*(visible.length-1))/extra) : 0;
    const allPhotos=gifts.kAll.filter(({im})=>im.naturalWidth && im.naturalHeight);
    const widths=allPhotos.map(p=>p.giftHeight*p.im.naturalWidth/p.im.naturalHeight);
    const totalWidth=widths.reduce((sum,w)=>sum+w,0);
    const gaps=allPhotos.slice(0,-1).reduce((sum,p)=>sum+p.giftGap,0);
    let edge=415;
    for (const key of visible.reverse()) {
      const list=gifts[key];
      const width=key==='kAll'
        ? Math.min(edge-25,Math.max(100,28+totalWidth+gaps))
        : 100+Math.max(0,list.length-1)*step;
      const x=edge-width, y=383, brown='#4b372b';
      ctx.save();ctx.beginPath();ctx.roundRect(x,y,width,109,10);ctx.clip();
      rect(x,y,width,109,'white');rect(x,y,width,23,brown);
      text(groups[key],x+width/2,y+17,kr(700,14),'white',width-8,'center');
      const padding=key==='kAll'?14:6;
      const available=width-2*padding;
      ctx.beginPath();ctx.rect(x+padding,y+23,available,86);ctx.clip();
      if(key==='kAll'){
        // Only scale the row if the requested layout exceeds the image panel.
        const scale=Math.min(1,available/(totalWidth+gaps||1));
        let start=x+(width-(totalWidth+gaps)*scale)/2;
        allPhotos.forEach((photo,i)=>{
          const w=widths[i]*scale,h=photo.giftHeight*scale;
          ctx.drawImage(photo.im,start,y+66-h/2-photo.giftBottom,w,h);
          start+=w+photo.giftGap*scale;
        });
      }else{
        const height=Math.max(1,Number(values.kTierHeight)||80);
        const bottom=Number(values.kTierBottom)||0;
        const ready=list.filter(({im})=>im.naturalWidth && im.naturalHeight);
        const cell=available/Math.max(1,ready.length);
        ready.forEach(({im},i)=>{
          const scale=Math.min(cell/im.naturalWidth,height/im.naturalHeight);
          const w=im.naturalWidth*scale,h=im.naturalHeight*scale;
          ctx.drawImage(im,x+padding+i*cell+(cell-w)/2,y+66-h/2-bottom,w,h);
        });
      }
      ctx.restore();
      ctx.strokeStyle=brown;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(x+.5,y+.5,width-1,108,10);ctx.stroke();
      circle(x,443,10,brown);rect(x-5,442.5,10,1,'#fff');rect(x-.5,438,1,10,'#fff');
      edge=x-16;
    }

    if(showNo)drawNumber(ctx,number,color);
    const titleY=showNo?114:58;
    const lines=(values.kSet||'').split('\n').slice(0,2);
    lines.forEach((line,i)=>text(line,462,titleY+i*32,kr(400,25),'#111',378));
    (values.kItems||'').split('\n').slice(0,lines.length===1?5:4).forEach((line,i)=>
      text(line,462,titleY+46+(lines.length-1)*32+i*25,kr(300,20),'#444',378));

    const labelFor = id => values[id+'Label'] ?? $(id+'Label').defaultValue;
    function price(id,y,fill,bold) {
      const value=(+values[id]||0).toLocaleString('ko-KR');
      text(labelFor(id),462,y,kr(bold?700:300,20),fill,144);
      const font=num(bold?700:500,bold?30:25);
      text(value,613,y,font,fill,198);
      const w=Math.min(198,ctx.measureText(value).width);
      text('원',614+w,y,kr(bold?700:300,20),fill,25);
      if(!bold)rect(613,y-8,w+1+Math.min(25,ctx.measureText('원').width),1,fill);
    }
    // Align the bottom of the 36px unit price box with the gift boxes at y=492.
    ctx.save();
    if(!showDetail)ctx.translate(0,492-(405+36));
    price('kNormal',values.kExtra?308:344,'#d4d4d4',false);
    if(values.kExtra)price('kDeal',344,'#a6a6a6',false);
    price('kCoupon',382,'#222',true);
    rect(464,405,141,36,color);
    text(labelFor('kUnit'),534.5,431,kr(700,21),'#fff',130,'center');
    const unit=(+values.kUnit||0).toLocaleString('ko-KR');
    text(unit,638,438,num(700,40),color,174);
    text('원',639+Math.min(ctx.measureText(unit).width,174),438,kr(700,28),color,30);
    ctx.restore();
    if(!showDetail)return;
    rect(430,467,430,53,color);
    text('상품 자세히 보기',631,501,kr(400,21),'white',198,'center');
    ctx.fillStyle='white';ctx.beginPath();ctx.moveTo(711,484);ctx.lineTo(727,493);ctx.lineTo(711,502);ctx.fill();
  }
  return {render,restore,pack,reset,syncColors,defaultColor,defaultBackground,drawNumber,batchGift,mergeGifts,preview,download};
})();
