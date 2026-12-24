import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
let PCM;
vm.runInNewContext(fs.readFileSync("public/tv-pcm.js","utf8"),{
 AudioWorkletProcessor:class{port={};},
 registerProcessor:(_,processor)=>{PCM=processor;}
});
function push(node,frames,value=16384){
 const samples=new Int16Array(frames*2);
 for(let i=0;i<frames;i++){samples[i*2]=value;samples[i*2+1]=-value;}
 node.port.onmessage({data:samples});
}
function render(node,count){
 const left=new Float32Array(count),right=new Float32Array(count);
 for(let n=0;n<count;n+=128)node.process([],[[left.subarray(n,n+128),right.subarray(n,n+128)]]);
 for(let i=0;i<count;i++)assert.equal(left[i]+right[i],0);
 return left;
}
function continuous(samples){
 let step=0;
 for(let i=1;i<samples.length;i++)step=Math.max(step,Math.abs(samples[i]-samples[i-1]));
 assert(step<0.006,"peak discontinuity "+step);
}
test("steady audio survives 60ms delivery jitter and ring wrap",()=>{
 const node=new PCM();
 push(node,4800);
 render(node,480);
 for(let i=0;i<300;i++){
   if(i%3===2)push(node,2880);
   const block=render(node,960);
   assert(block.every(x=>x===0.5));
 }
});
test("underrun fades, waits for prefill and restarts smoothly",()=>{
 const node=new PCM();
 push(node,4800);
 const before=render(node,6000);
 assert.equal(before[300],0.5);
 assert.equal(before.at(-1),0);
 push(node,960);
 assert(render(node,128).every(x=>x===0));
 push(node,3840);
 const after=render(node,1024);
 assert.equal(after.at(-1),0.5);
 continuous([...before,...after]);
});
test("large backlog rejoins live audio with a crossfade",()=>{
 const node=new PCM();push(node,4800);
 const before=render(node,512);
 push(node,48000,-16384);
 const after=render(node,1024);
 continuous([...before,...after]);
 assert.equal(after.at(-1),-0.5);
 assert(node.write-node.read<4800);
});
test("repeated short stalls increase buffering, a pause resets it",()=>{
 const node=new PCM();
 const reports=[];
 node.port.postMessage=data=>reports.push(data);
 for(let i=0;i<2;i++){
   push(node,4800);
   render(node,6200);
 }
 assert.equal(node.underruns,2);
 assert(node.target>4800);
 push(node,4800);
 assert(render(node,128).every(x=>x===0));
 push(node,1920);
 assert(render(node,512).at(-1)>0);
 render(node,40000);
 assert.equal(node.target,4608);
 assert.deepEqual([...reports.at(-1)],[3,0]);
});
