import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--no-zygote","--single-process","--disable-gpu"]});
try {
  const page=await browser.newPage();
  await page.evaluate(()=>{
    window.handlers={};
    window.require=()=>({contextBridge:{exposeInMainWorld(){}},ipcRenderer:{send(){},on:(channel,fn)=>window.handlers[channel]=fn}});
    window.AudioContext=class extends OfflineAudioContext {
      constructor(){super(2,24000,48000);window.ctx=this;}
      resume(){return Promise.resolve();}
      close(){return Promise.resolve();}
    };
  });
  await page.addScriptTag({content:fs.readFileSync("desktop/preload.cjs","utf8")});
  for(const [gain,amplitude] of [[0,500],[6,500],[18,500],[18,32000],[30,500],[30,32000],[-33,500]]) {
    const peak=await page.evaluate(async ([gain,amplitude])=>{
      const feed=data=>window.handlers["tv-audio"](null,data);
      feed({gain});
      const pcm=new Int16Array(960*2);
      for(let i=0;i<960;i++) pcm[2*i]=pcm[2*i+1]=amplitude*Math.sin(2*Math.PI*i/48);
      for(let i=0;i<8;i++) feed({pcm});
      const output=await window.ctx.startRendering();
      feed(null);
      return Math.max(...output.getChannelData(0).slice(5000,9700));
    },[gain,amplitude]);
    console.log({gain,amplitude,peak});
    if(gain===-33) assert.equal(peak,0);
    else if(amplitude===500) assert(Math.abs(peak/(500/32768*10**(gain/20))-1)<0.06);
    else assert(peak<1 && peak>0.1);
  }
} finally { await browser.close(); }
