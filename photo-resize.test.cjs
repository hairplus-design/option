'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const code = fs.readFileSync(__dirname+'/photo-resize.js','utf8');
const {weights,filter} = eval(code.slice(code.indexOf('  function weights'),code.indexOf('  function resize'))+'({weights,filter})');
function resize(src,w,h){
 const rows=filter(src,w,h,w/3,true);
 return filter(rows,h,w/3,h/3,false);
}
const width=90,height=60,src=new Uint8ClampedArray(width*height*4);
for(let i=0;i<width*height;i++){
 const value=i%3 ? 255 : 0;
 src.set([value,value,value,255],4*i);
}
const stripes=resize(src,width,height);
for(let y=0;y<20;y++)for(let x=3;x<27;x++){
 const p=4*(30*y+x);
 assert(Math.abs(stripes[p]-170)<=1);
 assert.equal(stripes[p+3],255);
}
for(let i=0;i<width*height;i++)src.set(i%3?[0,0,0,0]:[240,120,30,255],4*i);
const transparent=resize(src,width,height);
assert.deepEqual([...transparent.slice(40,44)],[240,120,30,85]);
console.log('PASS reduced fine lines, transparency and edge color');
