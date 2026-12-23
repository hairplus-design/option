'use strict';
// Resize from the source, never from an earlier edit. Keep one size per live image.
const drawProductPhoto = (() => {
  const cache = new WeakMap();
  function surface(w,h) {
    const canvas=document.createElement('canvas');
    canvas.width=w;
    canvas.height=h;
    return canvas;
  }

  // Normalized Lanczos-3 weights, clipped at the edges of the source.
  function weights(size,target) {
    const scale=size/target;
    return Array.from({length:target},(_,i)=>{
      const center=(i+.5)*scale-.5;
      const start=Math.max(0,Math.ceil(center-3*scale));
      const end=Math.min(size-1,Math.floor(center+3*scale));
      const taps=new Float32Array(end-start+1);
      let sum=0;
      for(let j=start;j<=end;j++){
        const x=Math.PI*(j-center)/scale;
        const k=Math.abs(x)<1e-7?1:3*Math.sin(x)*Math.sin(x/3)/(x*x);
        taps[j-start]=k;
        sum+=k;
      }
      for(let j=0;j<taps.length;j++)taps[j]/=sum;
      return {start,taps};
    });
  }

  // Transpose after each pass so both axes can use the same filter.
  // Premultiplied colors avoid dark edges around transparent product cutouts.
  function filter(src,width,height,target,first) {
    const dst=first?new Float32Array(target*height*4):new Uint8ClampedArray(target*height*4);
    const table=weights(width,target);
    for(let y=0;y<height;y++){
      for(let x=0;x<target;x++){
        const {start,taps}=table[x];
        let r=0,g=0,b=0,a=0,p=(y*width+start)*4;
        for(let j=0;j<taps.length;j++,p+=4){
          const alpha=src[p+3]*taps[j],k=first?alpha:taps[j];
          r+=src[p]*k;g+=src[p+1]*k;b+=src[p+2]*k;a+=alpha;
        }
        const q=(x*height+y)*4,divisor=first?1:Math.max(a,1);
        dst[q]=r/divisor;dst[q+1]=g/divisor;dst[q+2]=b/divisor;dst[q+3]=a;
      }
    }
    return dst;
  }

  function resize(image,w,h) {
    let source=image,sw=image.naturalWidth,sh=image.naturalHeight;
    // Limit the work and memory needed for very large originals.
    while(sw>4*w&&sh>4*h){
      sw=Math.ceil(sw/2);sh=Math.ceil(sh/2);
      const half=surface(sw,sh);
      half.getContext('2d').drawImage(source,0,0,sw,sh);
      source=half;
    }
    if(source===image){
      source=surface(sw,sh);
      source.getContext('2d').drawImage(image,0,0);
    }
    const pixels=source.getContext('2d').getImageData(0,0,sw,sh).data;
    const rows=filter(pixels,sw,sh,w,true);
    const output=surface(w,h);
    output.getContext('2d').putImageData(new ImageData(filter(rows,sh,w,h,false),w,h),0,0);
    return output;
  }

  return function drawProductPhoto(ctx,image,x,y,width,height){
    const w=Math.round(width),h=Math.round(height);
    const sw=image.naturalWidth,sh=image.naturalHeight;
    if(w<1||h<1||w>sw||h>sh||sw*sh>16000000||w*h>1000000){
      ctx.save();
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,x,y,width,height);
      ctx.restore();
      return;
    }
    let output=image;
    if(w!==sw||h!==sh){
      output=cache.get(image);
      if(!output||output.width!==w||output.height!==h){
        output=resize(image,w,h);
        cache.set(image,output);
      }
    }
    ctx.drawImage(output,Math.round(x),Math.round(y));
  };
})();
