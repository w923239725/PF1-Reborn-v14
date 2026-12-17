import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { makeZip, readZip } from "../src/exchange/contract";
import { readImport } from "../src/exchange/offline/convert";
import { decodeZip, encodeZip } from "../src/exchange/zip";
import { IMPORT_FILE_LIMIT, listImportAdapters, readAdaptedImport, registerImportAdapter } from "../src/sdk/import";

const gm = {id:"gm",active:true,isGM:true,role:4};
const moduleId = "fixture-import";
const header = {format:"pf1-reborn",version:1,world:"fixture",core:"13.351",system:"pf1",systemVersion:"11.11",
  created:"2026-12-17",exporter:"0.7.0",groups:["journals"],modules:[],media:[],whispers:false};
const row = {uuid:"JournalEntry.demo",kind:"JournalEntry",group:"journals",name:"Adapter demo",links:[],notes:[]};
const nativeZip = () => makeZip(header,[row],{});
const sourceFile = (...parts) => new File(parts.length?parts:["original"],"fixture.DEMO");
const definition = extra => ({moduleId,id:`${moduleId}--demo`,name:"Fixture & demo",extensions:["demo"],convert:bytes=>bytes,...extra});
const deferred = () => {
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
};
let gameStub,setting,enabled;
const disposers = [];
function register(extra) {
  const stop=registerImportAdapter(definition(extra));
  disposers.push(stop);
  return stop;
}

beforeEach(()=>{
  setting="gm";
  enabled={active:true};
  const user={...gm};
  gameStub={user,users:new Map([[user.id,user]]),modules:new Map([[moduleId,enabled]]),
    world:{id:"fixture"},socket:{connected:true},settings:{get:()=>setting}};
  vi.stubGlobal("game",gameStub);
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
});
afterEach(()=>{
  for (const stop of disposers.splice(0)) stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("snapshots enabled module metadata, rejects invalid descriptors and isolates idempotent disposers",()=>{
  const getter=vi.fn(()=>"getter");
  const invalid=[
    {moduleId:"another-module"},{id:"foreign--demo"},{id:`${moduleId}--`},{id:`${moduleId}--demo\n`},{id:`${moduleId}--extra--demo`},
    {name:"<b>markup</b>"},{name:"control\u202E"},{name:" "},{extensions:[".demo"]},{extensions:["Demo"]},
    {extensions:["demo","demo"]},{extensions:Array(1)},{convert:"return bytes"},
  ];
  for (const extra of invalid) expect(()=>registerImportAdapter(definition(extra))).toThrow("invalid");
  expect(()=>registerImportAdapter(Object.defineProperty(definition(),"name",{get:getter}))).toThrow("invalid");
  expect(getter).not.toHaveBeenCalled();
  enabled.active=false;
  expect(()=>register()).toThrow("unavailable");
  enabled.active=true;

  const extensions=["demo"],stop=register({extensions});
  extensions[0]="other";
  const [picked]=listImportAdapters();
  expect(picked).toEqual({id:`${moduleId}--demo`,moduleId,name:"Fixture & demo",extensions:["demo"]});
  expect(()=>register()).toThrow("invalid");
  stop();
  register({name:"Replacement"});
  stop();
  expect(listImportAdapters().map(a=>a.name)).toEqual(["Replacement"]);
  enabled.active=false;
  expect(listImportAdapters()).toEqual([]);
});

it("passes only independent bytes after explicit consent, and returns the same validated transfer as ordinary ZIP",async()=>{
  const zip=await nativeZip();
  const file=sourceFile(zip);
  let output;
  const convert=vi.fn(function (...args){
    expect(this).toBeUndefined();
    expect(args).toHaveLength(1);
    const [bytes]=args;
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toEqual(zip);
    output=new Uint8Array(bytes.length+2);
    output.set(bytes,1);
    bytes.fill(0);
    return output.subarray(1,-1);
  });
  register({convert});
  const [choice]=listImportAdapters();
  await expect(readAdaptedImport(choice,file,false)).rejects.toMatchObject({code:"consent"});
  await expect(readAdaptedImport(choice,new File(["original"],"different.zip"),true)).rejects.toMatchObject({code:"file"});
  await expect(readAdaptedImport(choice,sourceFile(""),true)).rejects.toMatchObject({code:"file"});
  const chunk=new Blob([new Uint8Array(1024*1024)]);
  const oversized=sourceFile(...Array(129).fill(chunk));
  await expect(readAdaptedImport(choice,oversized,true)).rejects.toMatchObject({code:"file"});
  expect(convert).not.toHaveBeenCalled();
  const transfer=await readAdaptedImport(choice,file,true);
  output.fill(0);
  expect(transfer).toEqual(await readImport(zip));
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(zip);
  expect(transfer.rows).toMatchObject([row]);
});

it("does not give a replacement registration an earlier selection's file or consent",async()=>{
  const zip=await nativeZip(),convert=vi.fn(()=>zip);
  const stop=register({convert});
  const [stale]=listImportAdapters();
  stop();
  register({convert});
  await expect(readAdaptedImport(stale,sourceFile(),true)).rejects.toMatchObject({code:"unavailable"});
  expect(convert).not.toHaveBeenCalled();
});

it.each([
  ["another designated GM",()=>{setting="other";}],
  ["an assistant",()=>{gameStub.user.role=3;}],
  ["an inactive GM",()=>{gameStub.user.active=false;}],
  ["a disconnected client",()=>{gameStub.socket.connected=false;}],
  ["a disabled module",()=>{enabled.active=false;}],
])("rechecks authority and registration for %s",async(_,invalidate)=>{
  const zip=await nativeZip(),entered=deferred(),result=deferred();
  const convert=vi.fn(()=>{entered.resolve();return result.promise;});
  register({convert});
  const [choice]=listImportAdapters();
  const running=readAdaptedImport(choice,sourceFile(),true);
  const rejected=expect(running).rejects.toMatchObject({code:"unavailable"});
  await entered.promise;
  invalidate();
  expect(listImportAdapters()).toEqual([]);
  await expect(readAdaptedImport(choice,sourceFile(),true)).rejects.toMatchObject({code:"unavailable"});
  result.resolve(zip);
  await rejected;
  expect(convert).toHaveBeenCalledOnce();
});

it("checks again after reading the file, before handing its bytes to a now-disabled module",async()=>{
  const file=sourceFile(),contents=deferred(),convert=vi.fn();
  vi.spyOn(Blob.prototype,"arrayBuffer").mockReturnValueOnce(contents.promise);
  register({convert});
  const reading=readAdaptedImport(listImportAdapters()[0],file,true);
  const rejected=expect(reading).rejects.toMatchObject({code:"unavailable"});
  enabled.active=false;
  contents.resolve(new Uint8Array(file.size).buffer);
  await rejected;
  expect(convert).not.toHaveBeenCalled();
});

it("rejects raw worlds, nonbytes, oversize results, bad versions and altered records or ZIP envelopes",async()=>{
  const zip=await nativeZip();
  const files=await decodeZip(zip);
  const manifest=JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  const wrongVersion=await encodeZip({...files,"manifest.json":strToU8(JSON.stringify({...manifest,version:2}))});
  const badRecords=await encodeZip({...files,"records.json":strToU8("[]")});
  const badEnvelope=zip.slice();
  const view=new DataView(badEnvelope.buffer);
  const central=view.getUint32(badEnvelope.length-22+16,true);
  view.setUint32(central+38,view.getUint32(central+38,true)|0x40,true);
  await expect(readZip(badEnvelope)).resolves.toMatchObject({rows:[row]});
  await expect(readImport(badEnvelope)).rejects.toThrow();
  const rawWorld=zipSync({"world.json":strToU8(JSON.stringify({id:"old",system:"pf1",coreVersion:"10"})),
    "data/journal.db":strToU8(JSON.stringify({_id:"A",name:"Old journal"}))});
  await expect(readImport(rawWorld)).resolves.toMatchObject({manifest:{sourceFormat:"nedb-world"}});

  let output;
  register({convert:()=>output});
  const [choice]=listImportAdapters();
  for (const invalid of [{documentName:"Actor"},new Uint8ClampedArray(zip),new Uint8Array(IMPORT_FILE_LIMIT+1),
    wrongVersion,badRecords,badEnvelope,rawWorld]) {
    output=invalid;
    await expect(readAdaptedImport(choice,sourceFile(),true)).rejects.toMatchObject({code:"archive"});
  }
});

it("contains failures without exposing module errors, and unregisters a pending converter immediately",async()=>{
  const zip=await nativeZip(),entered=deferred(),late=deferred();
  const convert=vi.fn()
    .mockImplementationOnce(()=>{throw new Error("private file content");})
    .mockRejectedValueOnce(new Error("private file content"))
    .mockImplementationOnce(()=>{entered.resolve();return late.promise;});
  const stop=register({convert});
  const [choice]=listImportAdapters();
  for (let i=0;i<2;i++) await expect(readAdaptedImport(choice,sourceFile(),true)).rejects
    .toMatchObject({code:"conversion",message:"conversion"});
  const pending=readAdaptedImport(choice,sourceFile(),true);
  const rejected=expect(pending).rejects.toMatchObject({code:"unavailable"});
  await entered.promise;
  stop();
  register({convert:()=>zip});
  await rejected;
  late.reject(new Error("late error is consumed"));
  await expect(readAdaptedImport(listImportAdapters()[0],sourceFile(),true)).resolves.toMatchObject({rows:[row]});
});

it("times out without waiting for the module, and does not accept or retry late work",async()=>{
  const zip=await nativeZip(),entered=deferred(),late=deferred();
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
  const convert=vi.fn(()=>{entered.resolve();return late.promise;});
  register({convert});
  register({id:`${moduleId}--other`,convert:()=>zip});
  const [choice,other]=listImportAdapters();
  const pending=readAdaptedImport(choice,sourceFile(),true);
  const rejected=expect(pending).rejects.toMatchObject({code:"timeout"});
  await entered.promise;
  await vi.advanceTimersByTimeAsync(10_000);
  await rejected;
  expect(listImportAdapters()).toEqual([other]);
  await expect(readAdaptedImport(choice,sourceFile(),true)).rejects.toMatchObject({code:"busy"});
  await expect(readAdaptedImport(other,sourceFile(),true)).resolves.toMatchObject({rows:[row]});
  late.resolve(zip);
  await vi.advanceTimersByTimeAsync(0);
  expect(listImportAdapters()).toEqual([choice,other]);
  expect(convert).toHaveBeenCalledOnce();
});
