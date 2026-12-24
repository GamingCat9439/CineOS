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
