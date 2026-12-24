const { contextBridge, ipcRenderer } = require("electron");
const bridge = {};
for (const name of [
  "state",
  "scan",
  "choose",
  "remove",
  "site",
  "launch",
  "service",
  "tv",
  "connect",
  "list",
  "info",
  "flag",
  "report",
  "window",
  "paste",
  "theme",
  "cache",
  "fallback",
]) {
  bridge[name] = (...args) => ipcRenderer.invoke("cine:" + name, ...args);
}
bridge.changed = (fn) => {
  const handler = () => fn();
  ipcRenderer.on("library", handler);
  return () => ipcRenderer.removeListener("library", handler);
};
bridge.status = (fn) => {
  const handler = (_event, id, event, detail) => fn(id, event, detail);
  ipcRenderer.on("service-status", handler);
  return () => ipcRenderer.removeListener("service-status", handler);
};
contextBridge.exposeInMainWorld("cine", bridge);

// The isolated preload owns the display surface; no remote page receives emulator credentials.
let tvCanvas, tvContext, pendingFrame, animation, gpu;
function makeGPU(canvas) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false});
  if(!gl)return null;
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,'attribute vec2 p; varying vec2 uv; void main(){gl_Position=vec4(p,0.,1.);uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);}'));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'precision mediump float; varying vec2 uv; uniform sampler2D frame; void main(){gl_FragColor=texture2D(frame,uv);}'));
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  let w=0,h=0;
  return {draw(pixels,width,height){if(gl.isContextLost())throw Error('WebGL context lost');gl.viewport(0,0,width,height);if(w!==width||h!==height){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);w=width;h=height;}else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}};
}
function clearTV() {
  closeAudio();
  if (animation !== undefined) cancelAnimationFrame(animation);
  animation = undefined; pendingFrame = null;
  tvCanvas?.remove(); tvCanvas = null; tvContext = null; gpu=null;
}
ipcRenderer.on("tv-stream", (_event, frame) => {
  if (!frame) { clearTV(); return; }
  pendingFrame = frame;
  if (animation !== undefined) return;
  animation = requestAnimationFrame(() => {
    animation = undefined;
    const {pixels,width,height} = pendingFrame; pendingFrame = null;
    try {
      if (!tvCanvas) {
        tvCanvas = document.createElement("canvas");
        Object.assign(tvCanvas.style,{position:"fixed",inset:"0",width:"100%",height:"100%",objectFit:"contain",background:"black",zIndex:"2147483646",pointerEvents:"none"});
        document.body.appendChild(tvCanvas);
        try {gpu=makeGPU(tvCanvas);} catch {gpu=null;}
        if(!gpu){const replacement=tvCanvas.cloneNode();tvCanvas.replaceWith(replacement);tvCanvas=replacement;tvContext=tvCanvas.getContext('2d',{alpha:false});}
      }
      if(tvCanvas.width!==width)tvCanvas.width=width;
      if(tvCanvas.height!==height)tvCanvas.height=height;
      if(gpu){try{gpu.draw(new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength),width,height);}catch{const replacement=tvCanvas.cloneNode();tvCanvas.replaceWith(replacement);tvCanvas=replacement;gpu=null;tvContext=tvCanvas.getContext('2d',{alpha:false});}}
      if(!gpu){const rgba=new Uint8ClampedArray(pixels.buffer,pixels.byteOffset,pixels.byteLength);tvContext.putImageData(new ImageData(rgba,width,height),0,0);}
    } finally { ipcRenderer.send("tv-frame-consumed"); }
  });
});
ipcRenderer.on("tv-stream-error", (_event,message)=>{clearTV();console.warn(message);});

// A short scheduling buffer smooths gRPC jitter without accumulating delay.
let sound, level, nextTime = 0, audioNotice;
let pulseAt = 0;
function closeAudio() {
  if (sound) ipcRenderer.send("tv-audio-playing",false);
  pulseAt = 0;
  if (sound) void sound.close();
  sound = level = undefined;
  nextTime = 0;
}
function audioMessage(text) {
  audioNotice?.remove();
  const el = document.createElement("div");
  el.className = "tvVolumeHud";
  el.textContent = text;
  document.body.appendChild(el);
  audioNotice = el;
  setTimeout(()=>el.remove(),3000);
}
ipcRenderer.on("tv-audio", (_event, data) => {
  if (!data) { closeAudio(); audioNotice?.remove(); return; }
  if (data.error) { audioMessage(data.error); return; }
  try {
    if (data.gain !== undefined) {
      if (!sound) {
        sound = new AudioContext({latencyHint:"interactive",sampleRate:48000});
        const limiter = sound.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 3;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.14;
        level = sound.createGain();
        level.gain.value = 0;
        // Offset Chromium compressor makeup gain and bound sudden peaks.
        const trim = sound.createGain();
        trim.gain.value = 0.715;
        const ceiling = sound.createWaveShaper();
        ceiling.curve = Float32Array.from({length:4097}, (_,i) => {
          const x = i / 2048 - 1;
          return Math.abs(x) < 0.8 ? x : Math.sign(x)*(0.8+0.16*Math.tanh((Math.abs(x)-0.8)/0.16));
        });
        level.connect(limiter).connect(trim).connect(ceiling).connect(sound.destination);
        void sound.resume().catch(()=>audioMessage("CineOS audio could not start"));
      }
      level.gain.setTargetAtTime(data.gain === -33 ? 0 : 10 ** (data.gain / 20),sound.currentTime,0.015);
      return;
    }
    if (!sound || !data.pcm) return;
    const now = sound.currentTime;
    if (nextTime > now + 0.18) return;
    const samples = new DataView(data.pcm.buffer,data.pcm.byteOffset,data.pcm.byteLength);
    const audio = sound.createBuffer(2,samples.byteLength/4,48000);
    for(let ch=0;ch<2;ch++) {
      const out = audio.getChannelData(ch);
      for(let i=0;i<out.length;i++) out[i]=samples.getInt16(i*4+ch*2,true)/32768;
    }
    const source = sound.createBufferSource();
    source.buffer = audio;
    source.connect(level);
    if(nextTime < now + 0.003) nextTime = now + 0.055;
    source.start(nextTime);
    nextTime += audio.duration;
    if (sound.state === "running" && now >= pulseAt) {
      ipcRenderer.send("tv-audio-playing",true);
      pulseAt = now + 0.5;
    }
  } catch {
    closeAudio();
    audioMessage("Audio playback failed · Using emulator sound");
  }
});
