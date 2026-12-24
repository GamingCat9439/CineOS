import {test} from 'node:test';
import {EventEmitter} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {guard} from '../desktop/tv-mixer.cjs';
import {discoverEndpoint} from '../desktop/tv-stream.cjs';
test("only the chosen device supplies the Windows audio PID",t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cine-mix-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,"avd","running");
 fs.mkdirSync(root,{recursive:true});
 for(const [id,name] of [[11,"Other"],[271,"CineOS_TV"]]){
   fs.writeFileSync(path.join(root,"pid_"+id+"_info.ini"),"port.serial=5554\navd.id="+name+"\ngrpc.port=12345\ngrpc.token=abc\n");
 }
 assert.equal(discoverEndpoint("CineOS_TV","5554",[dir]).pid,271);
 assert.throws(()=>discoverEndpoint("CineOS_TV","5556",[dir]));
});
test("mixer follows playback, ignores foreign IPC and restores on teardown or stall",t=>{
 t.mock.timers.enable({apis:["setTimeout"]});
 const ipc=new EventEmitter(),win={webContents:{}};
 let starts=0,stops=0;
 const stop=guard(win,271,()=>assert.fail(),ipc,(_,args)=>{
   assert.deepEqual(args,["271"]);starts++;
   const p=new EventEmitter();
   p.stdin=Object.assign(new EventEmitter(),{end:()=>stops++});
   p.stdout=new EventEmitter();
   return p;
 },"test");
 const emit=(active,sender=win.webContents)=>ipc.emit("tv-audio-playing",{sender},active);
 emit(true,{});assert.equal(starts,0);
 emit(true);emit(true);assert.equal(starts,1);
 emit(false);assert.equal(stops,1);
 emit(true);t.mock.timers.tick(3100);assert.equal(stops,2);
 emit(true);stop();emit(true);assert.equal(stops,3);assert.equal(starts,3);
});
