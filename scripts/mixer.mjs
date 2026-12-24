import {execFileSync} from "node:child_process";
execFileSync("go",["build","-buildvcs=false","-trimpath","-ldflags=-s -w","-o","../../build/CineOS-Mixer.exe","."],{
  cwd:"tools/tv-mixer",stdio:"inherit",env:{...process.env,GOOS:"windows",GOARCH:"amd64",CGO_ENABLED:"0"}
});
