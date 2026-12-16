import { afterEach, expect, it, vi } from "vitest";
import { makeZip, readZip, digest, validate } from "../src/exchange/contract";
import { decodeZip, encodeZip } from "../src/exchange/zip";
import { initial, mapDocument, planRows, richText, spellLink } from "../src/exchange/mapping";
import { prepare, redact, tally } from "../src/exchange/importer";
import { packAllowed, signature } from "../src/exchange/native";
import { seal, unseal } from "../src/exchange/private";

const header={format:"pf1-reborn",version:1,world:"origin",core:"13.351",system:"pf1",systemVersion:"11.11",
  created:"2026-12-15",exporter:"0.7.0",groups:["chat","archive","journals","items","packs","scenes","actors"],modules:[],media:[],whispers:false};
const chat={uuid:"ChatMessage.1234567890abcdef",name:"Chat",group:"chat",kind:"ChatMessage",links:[],notes:[],
  body:"<button>secret</button> [[1d20]] @Macro[expr]",message:{author:"private alias",private:false,at:100,rolls:["1d6 = 3"]}};
const privateChat={...chat,message:{...chat.message,private:true}};
afterEach(()=>vi.unstubAllGlobals());

it("rejects active macro fields, invalid timestamps and mixed private metadata",()=>{
  const macro={kind:"Macro",group:"archive",name:"unknown",uuid:"Macro.abcdefgh12345678",notes:[],links:[]};
  expect(validate(macro)).toEqual(macro);
  for(const data of [{...macro,body:"command"},{...macro,links:["Actor.ref"]},{...privateChat,notes:["hidden"]},
    {...chat,message:{...chat.message,at:Number.MAX_SAFE_INTEGER}}]) expect(()=>validate(data)).toThrow();
});

it("requires GM-only pack role defaults before the first PC is created",()=>{
  vi.stubGlobal("game",{users:[]});
  const pack={metadata:{packageType:"world"},locked:false,ownership:{PLAYER:"OBSERVER",TRUSTED:"NONE"}};
  expect(packAllowed(pack)).toBe(false);
  pack.ownership.PLAYER="NONE";
  expect(packAllowed(pack)).toBe(true);
});

it("hashes a native document even when it also has a collection, excluding children and receipts only",async()=>{
  let value=3,child="first",receipt="old";
  const doc={documentName:"Actor",collection:{},getFlag:()=>null,toObject:()=>({
    system:{value},items:[child],flags:{"pf1-reborn":{source:"source",receipt}}
  })};
  const first=await signature(doc);
  child="second";receipt="new";
  expect(await signature(doc)).toBe(first);
  value=4;
  expect(await signature(doc)).not.toBe(first);
});

it("orders token prototypes, quarantines orphans and does not point at children of a reused actor",async()=>{
  const gm={id:"gm",active:true,isGM:true};
  vi.stubGlobal("game",{user:gm,users:new Map([["gm",gm]]),settings:{get:()=>"gm"},socket:{connected:true}});
  vi.stubGlobal("foundry",{utils:{fromUuid:async uuid=>({uuid})}});
  const actor={name:"A",kind:"Actor",uuid:"Actor.1234567890abcdef",hash:"1",notes:[],links:[]};
  const scene={...actor,kind:"Scene",uuid:"Scene.1234567890abcdef"};
  const token={...actor,kind:"Token",uuid:`${scene.uuid}.Token.1234567890abcdef`,parent:scene.uuid,token:{actor:actor.uuid}};
  const item={...actor,kind:"Item",uuid:`${actor.uuid}.Item.1234567890abcdef`,parent:actor.uuid};
  const orphan={...item,parent:`Compendium.world.mine.${actor.uuid}`};
  const rows=[token,item,scene,actor];
  const choices=new Map([[actor.uuid,{action:"use",target:"Actor.aaaaaaaaaaaaaaaa"}]]);
  const {links,plans}=await prepare({manifest:header,rows},choices,new Map());
  expect(plans.findIndex(p=>p.type==="Actor")).toBeLessThan(plans.findIndex(p=>p.type==="Token"));
  expect(links.has(item.uuid)).toBe(false);
  expect((await planRows("test",[orphan],new Map()))[0].type).toBe("Archive");
  await expect(planRows("test",rows,new Map([[item.uuid,{action:"use",target:"Item.aaaaaaaaaaaaaaaa"}]]))).rejects.toThrow();
});

it("rewrites bracketed media names and keeps table descriptions as sanitized rich text",async()=>{
  const media=new Map([["art/[boss]@2x.png","art/[boss]@2x.png"]]);
  expect(richText("[media:art/[boss%5D@2x.png]",new Map(),media)).toContain("art/%5Bboss%5D%402x.png");
  const table={kind:"RollTable",name:"T",body:"1d2",results:[{name:"",description:"Long result <button>x</button>",low:1,high:2,weight:1}]};
  const data=mapDocument({row:table,type:"RollTable",id:"x",notes:[]},new Map(),media);
  expect(data.results[0].description).toContain("Long result &lt;button&gt;");
});

it("rejects private records without consent, duplicate identity, hidden commands and broken checksums",async()=>{
  await expect(makeZip(header,[privateChat],{})).rejects.toThrow();
  await expect(makeZip(header,[chat,chat],{})).rejects.toThrow();
  await expect(makeZip(header,[{...chat,command:"ignore"}],{})).rejects.toThrow();
  const raw=await makeZip(header,[chat],{});
  const pkg=await readZip(raw);
  expect(pkg.rows[0].message).toEqual(chat.message);
  const files=await decodeZip(raw);
  files["records.json"]=new TextEncoder().encode("[]");
  await expect(readZip(await encodeZip(files))).rejects.toThrow("checksum");
});

it("keeps a stable identity across changed input, distinguishes worlds and orders parents before children",async()=>{
  const pack={kind:"Pack",group:"packs",subtype:"Item",uuid:"Compendium.world.mine",links:[],name:"Mine",notes:[],hash:"1"};
  const item={kind:"Item",group:"packs",uuid:"Compendium.world.mine.Item.1234567890abcdef",links:[],notes:[],pack:pack.uuid,name:"Amber",hash:"2"};
  const plan=(world,row)=>planRows(world,[row,pack],new Map());
  const [p,i]=await plan("origin",item);
  expect(i.dest).toBe(`Compendium.${p.dest}.Item.${i.id}`);
  const update=(await plan("origin",{...item,name:"Edited",hash:"3"}))[1];
  expect(update.dest).toBe(i.dest);
  expect(update.hash).not.toBe(i.hash);
  expect((await plan("another",item))[1].dest).not.toBe(i.dest);
});

it("preserves only mapped native links; chat remains literal and never executes an inline roll",async()=>{
  const source="Compendium.pf1.spells.Item.6oq1wcryviik9ice";
  const target=spellLink(source);
  expect(target).toBe("Compendium.pf1-reborn.spells.Item.90f67799b6ef8e7f");
  const html=richText(`@UUID[${source}]{Fire} <a onclick=""> @Macro[x] [[1d6]]`,new Map([[source,target]]),new Map());
  expect(html).toContain(`@UUID[${target}]{Fire}`);
  expect(html).not.toMatch(/<a |@Macro|\[\[/);
  const [p]=await planRows("origin",[{...chat,hash:await digest(chat)}],new Map());
  const data=mapDocument(p,new Map(),new Map());
  expect(data.ownership.default).toBe(2);
  expect(data.pages[0].text.content).toContain("1d6 = 3");
  expect(data.pages[0].text.content).not.toMatch(/<button|@Macro|\[\[/);
  expect(()=>mapDocument({...p,row:privateChat},new Map(),new Map())).toThrow("私聊");
  expect(initial(chat)).toEqual({action:"create"});
});

it("keeps private history outside public text, restricts decryption, and produces a total, redacted report",async()=>{
  const gm={id:"gm",active:true,isGM:true};
  vi.stubGlobal("game",{user:gm,users:new Map([["gm",gm]]),settings:{get:()=>"gm"},socket:{connected:true}});
  const secret=crypto.randomUUID();
  const encrypted=await seal(privateChat,secret,"entry");
  expect(JSON.stringify(encrypted)).not.toMatch(/secret|private alias/);
  expect(await unseal(encrypted,secret,"entry")).toContain("private alias");
  await expect(unseal(encrypted,secret,"wrong-entry")).rejects.toThrow();
  game.user={id:"pc",isGM:false};
  await expect(unseal(encrypted,secret,"entry")).rejects.toThrow();
  const result={world:"hidden",created:1,paused:false,media:["hidden path"],entries:
    ["automatic","review","skipped","failed"].map(status=>({status,name:"secret",source:"Actor.unknown",kind:"Actor",notes:["private alias"],links:[]}))};
  expect(tally(result).Actor).toEqual({input:4,automatic:1,review:1,skipped:1,failed:1});
  expect(JSON.stringify(redact(result))).not.toMatch(/hidden|secret|private alias|unknown/);
});

it("accepts both 1.0.0 and legacy 0.7.0 exporter manifests and rejects unknown exporter versions",async()=>{
  const v1 = await readZip(await makeZip({...header,exporter:"1.0.0"},[chat],{}));
  expect(v1.manifest.exporter).toBe("1.0.0");
  const legacy = await readZip(await makeZip({...header,exporter:"0.7.0"},[chat],{}));
  expect(legacy.manifest.exporter).toBe("0.7.0");
  await expect(makeZip({...header,exporter:"0.9.9"},[chat],{})).rejects.toThrow();
});
