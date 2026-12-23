'use strict';
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(__dirname+'/index.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
let items,activeTemplate,workspaceOptionName,giftNumbers;
const getSavedOptions=()=>items,selectedOptionIds=new Set(['3','4']);
const api=eval(section('function optionId(','function duplicateSavedOption(')+
 section('function savedOptionEntries()','const thumbnailObserver=')+
 section('function currentGiftNumber()', 'function drawGiftNumber(')+
 '({savedOptionEntries,selectedOptionEntries,currentPngFilename,currentGiftNumber})');
for(activeTemplate of ['스마트스토어','선물세트','카쇼라']){
 items=['parent',null,'child','parent','child','',undefined].map((folder,i)=>({
  id:String(i),template:activeTemplate,name:'item'+i,folder
 }));
 items.unshift({template:'other',folder:'parent',id:'extra'});
 const entries=api.savedOptionEntries();
 assert.deepEqual(entries.map(e=>e.number),['01','01','01','02','02','02','03']);
 assert.deepEqual(api.selectedOptionEntries().map(e=>e.filename),['02_item3.png','02_item4.png']);
 workspaceOptionName='item3';
 giftNumbers=new Map(entries.map(({item,number})=>[item.name,number]));
 assert.equal(api.currentGiftNumber(),'02');
 if(activeTemplate==='스마트스토어')assert.equal(api.currentPngFilename(),'02_item3.png');
 items[1].folder='child';
 assert.deepEqual(api.selectedOptionEntries().map(e=>e.number),['01','03']);
 items.reverse();
 assert.deepEqual(api.selectedOptionEntries().map(e=>e.filename),['01_item4.png','01_item3.png']);
}
console.log('PASS per-folder numbering, moves, ordering and partial downloads across all tabs');
