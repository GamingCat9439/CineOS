const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http2 = require('node:http2');
const MAX = 32 * 1024 * 1024;
function discoverEndpoint(name, port, dirs = [os.tmpdir(), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,'Temp'), process.env.ANDROID_EMULATOR_HOME, process.env.ANDROID_USER_HOME, path.join(os.homedir(),'.android')].filter(Boolean)) {
  for (const root of new Set(dirs)) {
    const dir = path.join(root,'avd','running');
    for (const file of fs.readdirSync(dir,{throwIfNoEntry:false}) || []) {
      if (!/^pid_\d+(?:_info)?\.ini$/.test(file)) continue;
      const p = Object.fromEntries(fs.readFileSync(path.join(dir,file),'utf8').split(/\r?\n/).filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1).trim()]));
      if (p['port.serial'] !== String(port) || (p['avd.id'] || p['avd.name']) !== name) continue;
      const grpc = Number(p['grpc.port']);
      if (!Number.isInteger(grpc)||grpc<1||grpc>65535||!p['grpc.token']||!/^[\w+/=.-]+$/.test(p['grpc.token'])) continue;
      return {pid:Number(file.split("_")[1].split(".")[0]),port:grpc, token:p['grpc.token']};
    }
  }
  throw Error('Authenticated emulator stream unavailable. Restart the TV with CineOS or add -grpc-use-token to its launch command.');
}
function fields(buf) {
  let pos=0; const result={};
  function number(){let n=0,s=0;while(pos<buf.length&&s<56){const b=buf[pos++];n+=(b&127)*2**s;if(!(b&128))return n;s+=7;}throw Error('Invalid protobuf');}
  while(pos<buf.length){const tag=number(), wire=tag%8, key=Math.floor(tag/8);if(wire===0)result[key]=number();else if(wire===2){const n=number();if(n>buf.length-pos)throw Error('Truncated protobuf');result[key]=buf.subarray(pos,pos+n);pos+=n;}else if(wire===1||wire===5){pos+=wire===1?8:4;if(pos>buf.length)throw Error('Truncated protobuf');}else throw Error('Unsupported protobuf field');}
  return result;
}
function pngFrame(buf){const p=fields(buf), png=p[4];if(!Buffer.isBuffer(png)||!png.length)return null;if(png.length<24||!png.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('Invalid PNG frame');return {png,width:png.readUInt32BE(16),height:png.readUInt32BE(20)};}
function rawFrame(buf){const p=fields(buf), pixels=p[4];if(!Buffer.isBuffer(pixels)||!pixels.length)return null;const f=Buffer.isBuffer(p[1])?fields(p[1]):{};const width=f[3]||p[2],height=f[4]||p[3];if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height*4!==pixels.length)throw Error('Invalid RGBA frame');return {pixels,width,height};}
// Copy each HTTP/2 fragment directly into its final message buffer.
function parser(onFrame, decode=pngFrame, allowEmpty=false){
  const header=Buffer.alloc(5); let message=null, offset=0;
  return chunk=>{while(chunk.length){
    const target=message||header;
    const take=Math.min(target.length-offset,chunk.length);
    chunk.copy(target,offset,0,take); offset+=take; chunk=chunk.subarray(take);
    if(offset!==target.length)continue;
    offset=0;
    if(!message){
      if(header[0]!==0)throw Error('Unexpected gRPC compression');
      const length=header.readUInt32BE(1);
      if(!length && allowEmpty)continue;
      if(!length||length>MAX)throw Error('Invalid gRPC frame size');
      message=Buffer.allocUnsafe(length);
    }else{const complete=message;message=null;const frame=decode(complete);if(frame)onFrame(frame);}
  }};
}
function sendText(client, token, text) {
  if(typeof text !== "string" || !/^[ -~]{1,512}$/.test(text))
    throw Error("Use 1–512 printable English keyboard characters.");
  // KeyboardEvent.text uses protobuf field 5. Keep keystrokes off command lines.
  const length = text.length;
  const body = Buffer.concat([Buffer.from(length<128 ? [42,length] :
    [42,(length&127)|128,length>>7]),Buffer.from(text)]);
  const header = Buffer.alloc(5);
  header.writeUInt32BE(body.length,1);
  return new Promise((resolve,reject)=>{
    const call = client.request({":method":"POST",":path":"/android.emulation.control.EmulatorController/sendKey",
      "content-type":"application/grpc",te:"trailers",authorization:"Bearer "+token});
    let status, ok=false;
    const failed=()=>reject(Error("TV keyboard unavailable. Reopen Watch in CineOS."));
    call.on("response",h=>{ok=h[":status"]===200;status=h["grpc-status"];});
    call.on("trailers",h=>{status=h["grpc-status"]??status;});
    call.on("error",failed);
    call.on("end",()=>ok && status==="0" ? resolve() : failed());
    call.on("close",failed);
    call.setTimeout(3000,()=>call.destroy());
    call.resume();
    call.end(Buffer.concat([header,body]));
  });
}
async function showStream(win, root, port, name, endpoint = discoverEndpoint(name,port), ipc = require("electron").ipcMain) {
  const client=http2.connect('http://127.0.0.1:'+endpoint.port,{settings:{initialWindowSize:32*1024*1024}});
  let received=0, dropped=0, presented=0; const started=Date.now();
  client.on("connect",()=>client.setLocalWindowSize(32*1024*1024));
  let stream, stopped=false, ready=false, last=null, sent=0, pending=null, busy=false, timer, rejectFirst, resolveFirst;
  const first=new Promise((resolve,reject)=>{resolveFirst=resolve;rejectFirst=reject;});
  function ack(event){if(event.sender!==win.webContents)return;if(!busy)return;presented++;busy=false;flush();}
  function flush(){if(stopped||busy||!pending)return;const frame=pending;pending=null;busy=true;sent++;win.webContents.send("tv-stream",frame);}
  ipc.on("tv-frame-consumed",ack);
  function stop(){if(stopped)return;stopped=true;ipc.removeListener("tv-frame-consumed",ack);pending=null;clearTimeout(timer);win.removeListener('closed',stop);stream?.destroy();client.destroy();if(!win.isDestroyed())win.webContents.send('tv-stream',null);if(!ready)rejectFirst(Error('TV stream closed'));}
  function fail(e){if(!ready)rejectFirst(e);else if(!win.isDestroyed())win.webContents.send('tv-stream-error','Framebuffer stream disconnected. Return to CineOS and reconnect.');stop();}
  client.on('error',fail);win.on('closed',stop);
  try {
    stream=client.request({':method':'POST',':path':'/android.emulation.control.EmulatorController/streamScreenshot','content-type':'application/grpc','te':'trailers','authorization':'Bearer '+endpoint.token,'grpc-accept-encoding':'identity'});
    stream.on('error',fail);stream.on('end',()=>fail(Error('Emulator ended framebuffer stream')));
    stream.on('response',h=>{if(h[':status']!==200||Number(h['grpc-status']||0)!==0)fail(Error('Emulator rejected framebuffer stream'));});
    stream.on('trailers',h=>{if(Number(h['grpc-status']||0)!==0)fail(Error('Emulator rejected framebuffer stream (gRPC '+Number(h['grpc-status'])+')'));});
    const receive=parser(frame=>{if(stopped)return;received++;if(pending)dropped++;last={width:frame.width,height:frame.height,transport:'gRPC RGBA (lossless)',framesSent:sent};pending=frame;flush();if(!ready){ready=true;clearTimeout(timer);resolveFirst();}},rawFrame);
    stream.on('data',chunk=>{try{receive(chunk);}catch(e){fail(e);}});
    timer=setTimeout(()=>fail(Error('No framebuffer received within 15 seconds')),15000);
    stream.end(Buffer.from([0,0,0,0,2,8,1])); // RGBA8888, native dimensions (width/height omitted).
    await first;
  }catch(e){stop();throw e;}
  stop.type = text => sendText(client,endpoint.token,text);
  stop.diagnostics=()=>last&&({...last,received,dropped,presented,averagePresentedFps:Math.round(presented*10000/Math.max(1,Date.now()-started))/10});
  return stop;
}
module.exports={sendText,fields,discoverEndpoint,pngFrame,parser,rawFrame,showStream};
