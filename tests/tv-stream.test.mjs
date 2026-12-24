import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http2';
import {EventEmitter} from 'node:events';
import stream from '../desktop/tv-stream.cjs';
const png=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(png);png.writeUInt32BE(1920,16);png.writeUInt32BE(1080,20);
const raw=Buffer.from([1,2,3,255]);const rawMsg=Buffer.concat([Buffer.from([10,6,8,1,24,1,32,1,34,4]),raw]);const rawHeader=Buffer.alloc(5);rawHeader.writeUInt32BE(rawMsg.length,1);const rawPacket=Buffer.concat([rawHeader,rawMsg]);
const msg=Buffer.concat([Buffer.from([34,png.length]),png]);const header=Buffer.alloc(5);header.writeUInt32BE(msg.length,1);const packet=Buffer.concat([header,msg]);
test('fragmented native frame stream',()=>{let result;const feed=stream.parser(x=>result=x);for(const byte of packet)feed(Buffer.from([byte]));assert.equal(result.width,1920);assert.equal(result.height,1080);assert.deepEqual(result.png,png);});
test('authenticated local HTTP2 streaming and teardown',async()=>{const server=createServer();server.on('stream',(s,h)=>{assert.equal(h.authorization,'Bearer test');assert.match(h[':path'],/streamScreenshot$/);s.on('data',()=>{});s.respond({':status':200,'content-type':'application/grpc'});s.write(rawPacket);});await new Promise(r=>server.listen(0,'127.0.0.1',r));const win=new EventEmitter();const events=[];win.isDestroyed=()=>false;win.webContents={send:(...a)=>events.push(a)};try{const stop=await stream.showStream(win,'',5554,'CineOS_TV',{port:server.address().port,token:'test'},new EventEmitter());assert.equal(stop.diagnostics().width,1);assert.deepEqual(events[0][1].pixels,raw);stop();assert.deepEqual(events.at(-1),['tv-stream',null]);}finally{server.close();}});

test("raw RGBA validation",()=>{assert.deepEqual(stream.rawFrame(rawMsg),{pixels:raw,width:1,height:1});assert.throws(()=>stream.rawFrame(rawMsg.subarray(0,-1)));});

test('native-sized messages across fragmented and coalesced chunks',()=>{
 const payload=Buffer.alloc(1920*1080*4,123);const h=Buffer.alloc(5);h.writeUInt32BE(payload.length,1);
 let count=0;const feed=stream.parser(b=>{assert.equal(b.length,payload.length);assert.equal(b[0],123);assert.equal(b.at(-1),123);count++;},b=>b);
 const packet=Buffer.concat([h,payload,h,payload]);for(let i=0;i<packet.length;i+=16384)feed(packet.subarray(i,i+16384));assert.equal(count,2);
});

import {listen,decode} from "../desktop/tv-audio.cjs";
test("stereo audio stream authenticates, reassembles packets and closes", {timeout:3000}, async()=>{
  const server=createServer();
  const format=[8,128,247,2,16,1,24,1];
  const bytes=[0,12,0,10];
  const data=Buffer.from([10,8,...format,26,4,...bytes]);
  assert.throws(()=>decode(Buffer.from([26,2,1,2])));
  server.on("stream",(s,h)=>{
    assert.match(h[":path"],/streamAudio$/);
    assert.equal(h.authorization,"Bearer test");
    const chunks=[];
    s.on("data",b=>chunks.push(b));
    s.on("end",()=>{
      assert.deepEqual(Buffer.concat(chunks),Buffer.from([0,0,0,0,8,...format]));
      s.respond({":status":200,"content-type":"application/grpc"});
      s.write(Buffer.from([0,0,0,0,data.length]));
      s.write(data);
    });
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const win=new EventEmitter();
  win.isDestroyed=()=>false;
  const events=[];
  let stop;
  try {
    await new Promise(resolve=>{
      win.webContents={send:(channel,value)=>{
        assert.equal(channel,"tv-audio");
        events.push(value);
        if(value?.pcm)resolve();
      }};
      stop=listen(win,5554,"CineOS_TV",6,{port:server.address().port,token:"test"});
    });
    stop.gain(9);
    stop();
    assert.deepEqual(events,[{gain:6},{pcm:Buffer.from(bytes)},{gain:9},null]);
    assert.equal(win.listenerCount("closed"),0);
  } finally {stop?.();server.close();}
});
test("keyboard uses authenticated emulator text requests and validates lengths",async()=>{
 const server=createServer();
 const seen=[];
 server.on("stream",(s,h)=>{
   assert.equal(h.authorization,"Bearer test");
   assert.match(h[":path"],/sendKey$/);
   const packets=[];
   s.on("data",b=>packets.push(b));
   s.on("end",()=>{
     const frame=Buffer.concat(packets);
     assert.equal(frame.readUInt32BE(1),frame.length-5);
     seen.push(stream.fields(frame.subarray(5))[5].toString());
     s.respond({":status":200,"content-type":"application/grpc","grpc-status":"0"});
     s.end(Buffer.alloc(5));
   });
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const client=(await import("node:http2")).connect("http://127.0.0.1:"+server.address().port);
 try{
   const samples=["xY & + ' \" 9","a".repeat(512)];
   for(const v of samples)await stream.sendText(client,"test",v);
   assert.deepEqual(seen,samples);
   for(const v of ["","a".repeat(513),"\n",null]) assert.throws(()=>stream.sendText(client,"test",v));
 }finally{client.destroy();server.close();}
});

async function audioFixture(t,respond){
  const server=createServer(),win=new EventEmitter(),events=[];
  let attempts=0;
  server.on("stream",s=>{
    const parts=[];
    s.on("data",chunk=>parts.push(chunk));
    s.on("end",()=>respond(s,++attempts,stream.fields(Buffer.concat(parts).subarray(5))[1]));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  win.isDestroyed=()=>false;
  win.webContents={send:(_,data)=>events.push(data)};
  const stop=listen(win,5554,"CineOS_TV",6,{port:server.address().port,token:"test"});
  t.after(()=>{stop();server.close();});
  return {stop,events,win,attempts:()=>attempts};
}
async function until(check){
  for(let i=0;i<200;i++){
    if(check())return;
    await new Promise(r=>setTimeout(r,10));
  }
  assert.fail("Timed out waiting for audio");
}
const sample=Buffer.from([0,0,0,0,6,26,4,0,1,0,1]);
test("reconnects once after EOF and keeps gain while waiting",async t=>{
  const {events,stop,attempts}=await audioFixture(t,(s,n)=>{
    s.respond({":status":200});
    if(n===1)s.end(sample);else s.write(sample);
  });
  await until(()=>stop.retrying);
  stop.gain(15);
  await until(()=>events.filter(e=>e?.pcm).length===2);
  assert.equal(attempts(),2);
  assert.equal(events.at(-2).gain,15);
  assert.match(stop.diagnostics(),/receiving.*2 attempts/);
  assert(!stop.failed);
});
test("handles format rejection by requesting 44.1 kHz",async t=>{
  const {events,stop}=await audioFixture(t,(s,n,rate)=>{
    assert.equal(rate,n===1?48000:44100);
    if(n===1){s.respond({":status":200,"grpc-status":"3"});s.end();}
    else{s.respond({":status":200});s.write(sample);}
  });
  await until(()=>events.some(e=>e?.pcm));
  assert.equal(events.at(-2).rate,44100);
  assert.match(stop.diagnostics(),/44100 Hz.*gRPC 3/);
});
test("empty or isolated corrupt packets do not kill playback",async t=>{
  const {events,stop,attempts}=await audioFixture(t,s=>{
    s.respond({":status":200});
    s.write(Buffer.concat([Buffer.alloc(5),Buffer.from([0,0,0,0,4,26,2,1,2]),sample]));
  });
  await until(()=>events.some(e=>e?.pcm));
  assert.match(stop.diagnostics(),/1 skipped/);
  assert.equal(attempts(),1);
});
test("leaving TV cancels retry and does not expose credentials",async t=>{
  const {win,stop,attempts}=await audioFixture(t,s=>{s.respond({":status":200,"grpc-status":"14","grpc-message":"private-string"});s.end();});
  await until(()=>stop.retrying);
  win.emit("closed");
  await new Promise(r=>setTimeout(r,400));
  assert.equal(attempts(),1);
  assert.doesNotMatch(stop.diagnostics(),/private-string|test/);
});
test("unsupported stream shows reason and restores emulator sound",async t=>{
  const {events,stop}=await audioFixture(t,s=>{s.respond({":status":200,"grpc-status":"12"});s.end();});
  await until(()=>stop.failed);
  assert.equal(events.at(-2),null);
  assert.match(events.at(-1).error,/gRPC 12/);
});
