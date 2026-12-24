const fs = require('node:fs');
const path = require('node:path');
const baseline = {'hw.lcd.width':'1920','hw.lcd.height':'1080','hw.lcd.density':'320','hw.lcd.depth':'32','hw.lcd.vsync':'60','hw.gpu.enabled':'yes','hw.gpu.mode':'swiftshader','hw.ramSize':'4096','hw.cpu.ncore':'4','hw.initialOrientation':'landscape','hw.keyboard':'yes','showDeviceFrame':'no','fastboot.forceColdBoot':'yes','fastboot.forceFastBoot':'no'};
function migrate(folder, renderer = 'swiftshader') {
  const file = path.join(folder, 'config.ini');
  const old = fs.readFileSync(file,'utf8');
  const values = {...baseline, 'hw.gpu.mode':renderer};
  const seen = new Set();
  const eol = old.includes('\r\n') ? '\r\n' : '\n';
  const lines = old.split(/\r?\n/).filter(line => {
    const key = line.split('=')[0].trim();
    if (!Object.hasOwn(values,key)) return true;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).map(line => {const key=line.split('=')[0].trim(); return Object.hasOwn(values,key)? `${key}=${values[key]}`:line;});
  for(const key of Object.keys(values)) if(!seen.has(key)) lines.push(`${key}=${values[key]}`);
  const next=lines.join(eol);
  if(next!==old){if (fs.existsSync(path.join(folder,'hardware-qemu.ini.lock')) || fs.existsSync(path.join(folder,'multiinstance.lock'))) throw Error('Close the emulator before changing graphics.');const backup=file+'.cineos-'+Date.now()+'.bak'; fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL); const temp=file+'.cineos.tmp'; fs.writeFileSync(temp,next,{flag:'wx'}); try{fs.renameSync(temp,file);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}}
  return values;
}
module.exports={migrate,baseline};
