import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import net from 'node:net';
import {direct,blocks} from '../desktop/direct.cjs';

test("fragmentation preserves every stereo byte",()=>{
 const data=Buffer.alloc(1920*50);
 for(let i=0;i<data.length;i++)data[i]=i%251;
 const output=[],feed=blocks(b=>output.push(b));
 for(let pos=0;pos<data.length;pos+=389)feed(data.subarray(pos,pos+389));
 assert.deepEqual(Buffer.concat(output),data);
});
function fixture(){
 const win=new EventEmitter(),events=[],calls=[];
 win.isDestroyed=()=>false;
 win.webContents={send:(channel,data)=>{
   assert.equal(channel,"tv-audio");
   events.push(data);
   if(data?.pcm)win.emit("pcm");
 }};
 const options={win,serial:"emulator-5554",sdk:"sdk",name:"CineOS_TV",gain:6,
 jar:"vendor/scrcpy/server.jar",adb:async(_,args)=>{
   calls.push(args);
   if(args.includes("name"))return "CineOS_TV\r\nOK";
   if(args.includes("tcp:0"))return String(options.port);
   return "";
 },start:(_,args)=>{
   calls.push(args);
   const p=new EventEmitter();
   p.kill=()=>p.emit("exit");
   return p;
 },fallback:()=>{win.emit("fallback");return ()=>{};}};
 return {win,events,calls,options};
}
test("Android Direct opens one local PCM stream, forwards volume and releases only its own resources",{timeout:3000},async t=>{
 const {win,events,calls,options}=fixture();
 const server=net.createServer(s=>{
   s.write(Buffer.alloc(10,1));
   s.write(Buffer.alloc(1910,1));
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 options.port=server.address().port;
 const stop=direct(options);
 t.after(()=>{stop();server.close();});
 await once(win,"pcm");
 assert.equal(events[0].gain,6);
 assert.deepEqual(events.at(-1).pcm,Buffer.alloc(1920,1));
 stop.gain(9);
 assert.equal(events.at(-1).gain,9);
 assert.match(stop.diagnostics(),/playing/);
 stop();
 assert.equal(events.at(-1),null);
 assert(calls.every(args=>args[1]==="emulator-5554"));
 const start=calls.find(a=>a.includes("app_process"));
 for(const arg of ["video=false","control=false","audio_source=output","audio_codec=raw","raw_stream=true"])assert(start.includes(arg));
 const file=calls.find(a=>a.includes("push")).at(-1);
 assert.match(file,/^\/data\/local\/tmp\/cineos-[0-9a-f]{8}\.jar$/);
 assert(calls.some(a=>a.includes("rm")&&a.at(-1)===file));
 assert(calls.some(a=>a.includes("--remove")&&a.at(-1)==="tcp:"+options.port));
});
test("fails over when helper validation fails and does not push",async()=>{
 const {options,win,calls}=fixture();
 const fallback=once(win,"fallback");
 const stop=direct({...options,jar:"vendor/scrcpy/LICENSE"});
 await fallback;
 assert.equal(stop.route(),"Emulator fallback");
 assert.equal(calls.length,0);
 stop();
});
test("abort during push cleans up without launching",async()=>{
 const {options,win,calls}=fixture();
 const adb=options.adb;
 let finish;
 options.adb=async(root,args)=>{
   const result=await adb(root,args);
   if(args.includes("push"))return new Promise(resolve=>{finish=resolve;win.emit("copy");});
   return result;
 };
 const stop=direct(options);
 await once(win,"copy");
 stop();finish();
 await new Promise(resolve=>setImmediate(resolve));
 assert(calls.some(a=>a.includes("rm")));
 assert(!calls.some(a=>a.includes("app_process")));
});
