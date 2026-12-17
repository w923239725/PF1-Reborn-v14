import { afterEach, expect, it, vi } from "vitest";
import { channels } from "../src/chronicle/model";
import { chronicleSettings } from "../src/preferences";
import { battle, cardMode, conceal, chat, economy, elapsed, missed, quick, rested, sceneChange, travel } from "../src/chronicle/record";
import { capture, chronicleReview, finishChronicleBatch, forget, insert, load, options, registerChronicleSettings, remove, saveOptions, sync } from "../src/chronicle/service";
import { projection, render, select } from "../src/chronicle/export";
import { initChronicle } from "../src/chronicle/index";
import { digest } from "../src/lab/stamp";

const {ops}=vi.hoisted(()=>({ops:vi.fn()}));
vi.mock("../src/economy/ledger",async actual=>({...await actual(),opsRecord:ops}));
const scope="pf1-reborn",collection="world.rebornchronicle";
afterEach(()=>{game.ready=false;sync();vi.unstubAllGlobals();vi.restoreAllMocks();});
function fixture(){
  const gm={id:"gm",isGM:true,active:true},pc={id:"pc",isGM:false,active:true};
  const settings={...chronicleSettings,labGM:gm.id,messageMode:"public"};
  const docs=new Map(),packs=new Map(),users=new Map([[gm.id,gm],[pc.id,pc]]),records=new Map();
  const pages=()=>[...docs.values()].filter(d=>d.id!=="ChronicleReview1");
  ops.mockReset().mockImplementation(async (key,value)=>{
    if(value!==undefined) records.set(key,value);
    return records.get(key)??null;
  });
  const pack={collection,metadata:{packageType:"world"},locked:false,documentName:"JournalEntry",index:docs,getIndex:vi.fn(async()=>docs),
    folders:new Map(),deleteCompendium:vi.fn(async()=>packs.delete(collection)),
    getDocument:vi.fn(async id=>docs.get(id)),testUserPermission:u=>u===gm};
  const createDocument=async data=>{
    const flags={...data.flags[scope]};
    const doc={id:data._id,getFlag:(_,key="chronicleV1")=>flags[key],delete:vi.fn(async()=>docs.delete(doc.id)),update:vi.fn(async changes=>{
      for(const [key,value] of Object.entries(changes)) flags[key.split(".").at(-1)]=value;
      return doc;
    })};
    docs.set(doc.id,doc);return doc;
  };
  const create=vi.fn(createDocument);
  let n=0;
  vi.stubGlobal("foundry",{utils:{randomID:()=>String(++n).padStart(16,"0")},documents:{JournalEntry:{create},
    collections:{CompendiumCollection:{createCompendium:async({ownership})=>{
      pack.ownership={...ownership};packs.set(collection,pack);return pack;
    }}}}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4},CHAT_MESSAGE_STYLES:{IC:2,EMOTE:3,OOC:1,OTHER:0}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  const scene={id:"s",name:"Square",active:true,navigation:true,levels:new Map(),testUserPermission:()=>true,tokens:[]};
  scene.tokens.get=id=>scene.tokens.find(t=>t.id===id);
  const actors=new Map();
  const turns=["Scout","Masked"].map((name,i)=>{
    const id=`p${i}`,actor={id,name:`Prototype${i}`,system:{hp:{value:i?-3:5}},prototypeToken:{},testUserPermission:()=>true};
    const token={id,name,actorId:id,actor,parent:scene,hidden:false};
    actors.set(id,actor);scene.tokens.push(token);return {id,actor,token,hidden:false};
  });
  const combat={id:"fight",scene,turns};
  vi.stubGlobal("game",{ready:true,user:gm,users,actors,combat,scenes:{active:scene,get:()=>scene},socket:{connected:true},
    data:{users:[{_id:"gm",role:4},{_id:"pc",role:1}]},packs,time:{worldTime:86400},i18n:{lang:"en",localize:k=>k},
    settings:{get:(_,k)=>settings[k],set:async(_,k,v)=>{settings[k]=v;sync();}}});
  sync();
  const enable=async(...keys)=>saveOptions({...options(),chronicle:true,
    ...Object.fromEntries(channels.map(k=>[k,keys.includes(k)]))});
  const say=(content,extra={})=>chat({author:gm,style:1,content,whisper:[],rolls:[],flags:{},blind:false,
    id:String(++n),isContentVisible:true,...extra});
  const strike={id:"hit",source:"p0",targets:["p1"],kind:"strike",changes:[{id:"p1",hp:-9}],
    summary:"d20 AC 99 HP 123",results:{p1:{hit:true,critical:true,damage:[{amount:999}]}}};
  return {gm,pc,enable,settings,scene,combat,turns,pack,docs,pages,create,createDocument,say,strike,records};
}

it("highlights dying, stable and dead without leaking hidden participants; undo removes the linked highlight",async()=>{
  const {combat,turns,enable,strike}=fixture();await enable("battle");
  const {snapshot,initialSurvival}=await import("../src/depth/rules");
  const a=turns[1].actor;
  Object.assign(a.system,{survival:structuredClone(initialSurvival),npcScores:{con:12},battle:{level:5}});
  battle(combat,strike);
  const before=snapshot(a);a.system.survival.stable=true;
  battle(combat,{...strike,id:"stabilize",changes:[{id:"p1",hp:0,care:{before,after:snapshot(a)}}]});
  turns[1].token.hidden=true;a.system.hp.value=-12;
  battle(combat,{...strike,id:"death"});
  const rows=await load(),brief=gm=>render(rows,{brief:true,gm,zh:false},"txt");
  expect(brief(true)).toMatch(/Dying[\s\S]*Stable[\s\S]*Dead/);
  expect(brief(false)).not.toContain("Dead");
  forget("b:stabilize");expect((await load()).some(r=>r.text==="Stable")).toBe(false);
});
it("records a lost concentration spell as failure without targets and forgets it on undo",async()=>{
  const {enable,combat}=fixture();await enable("battle");
  battle(combat,{id:"lost",source:"p0",kind:"cast",concentrationLost:true,private:true,targets:[],changes:[]});
  expect(await load()).toMatchObject([{ref:"b:lost",secret:true,outcome:"failure"}]);
  forget("b:lost");expect(await load()).toEqual([]);
});
it("keeps recording off by default, and each channel independently controls its own writes",async()=>{
  const {enable,create}=fixture();
  expect(options()).toMatchObject({chronicle:false,gm:false,ic:false});
  const sample=vi.fn(kind=>[{kind,secret:false,text:kind}]);
  const all=()=>channels.forEach(k=>capture(k,()=>sample(k)));
  all();expect(sample).not.toHaveBeenCalled();expect(create).not.toHaveBeenCalled();
  for(const k of channels){await enable(k);all();}
  expect((await load()).map(r=>r.kind)).toEqual(channels);
  await saveOptions({...options(),chronicle:false});all();
  expect(sample).toHaveBeenCalledTimes(8);
});

it("records full GM prose and only IC/emotes, never cards, rolls, OOC players or hidden identities publicly",async()=>{
  const {enable,pc,gm,say,turns}=fixture();
  await enable("gm","ic");
  const text="Long narrative. ".repeat(500).trim();
  say(`<p>${text}</p><script>danger</script>`);say("secret whisper",{whisper:["pc"]});say("blind",{blind:true});
  say("card",{flags:{[scope]:{settlement:true}}});say("roll",{rolls:[{}]});say("<br>");
  say("<article class='chat-card'>card</article>");say("second referee",{author:{...gm,id:"second"}});
  say("<p class='reborn-owner-result'>damage: 4</p>",{whisper:["pc"]});
  const speaker={actor:"p0",token:"p0",scene:"s",alias:"Prototype0"};
  say("ignored",{author:pc,speaker});say("no actor",{author:pc,style:2});
  say("Hello",{author:pc,speaker,style:2});say("waves",{author:pc,speaker,style:3});
  turns[0].token.hidden=true;
  say("hidden token",{author:pc,speaker,style:2});
  turns[0].token.hidden=false;turns[0].actor.system.secret=true;
  say("secret actor",{author:pc,speaker,style:3});
  const rows=await load();
  expect(rows.map(r=>r.text)).toEqual([text,"secret whisper","blind","Hello","waves","hidden token","secret actor"]);
  expect(rows.filter(r=>!r.secret).map(r=>r.text)).toEqual([text,"Hello","waves"]);
  expect(rows[3].who).toBe("Scout");
  expect(JSON.stringify(rows)).not.toContain("Prototype");
});

it("projects four outcomes, saves and only a downward zero crossing, with queued undo of all linked rows",async()=>{
  const {enable,combat,strike,settings,turns,pages}=fixture();await enable("battle","loot");
  for(const [i,result] of [{hit:true,critical:true},{hit:false},{hit:false},{hit:true}].entries()){
    if(i===2)missed(result);
    battle(combat,{...strike,id:`a${i}`,changes:i?[]:strike.changes,results:{p1:result}});
  }
  const first=await load();
  expect(first.filter(r=>r.kind==="battle").map(r=>r.outcome)).toEqual(["crit_success","failure","crit_failure","success"]);
  expect(first.filter(r=>r.kind==="loot")).toHaveLength(1);
  const raw=pages()[0].getFlag();
  expect(raw).not.toMatch(/Prototype|d20|AC 99|HP 123|damage|999\]/);
  expect(new TextEncoder().encode(raw).length/first.length).toBeLessThan(200);
  forget("b:a0");
  battle(combat,{...strike,kind:"cast",changes:[{id:"p1",hp:-1}],results:{p1:{saved:false}}});
  battle(combat,{...strike,id:"mistake"});forget("b:mistake");
  settings.messageMode="blind";battle(combat,{...strike,id:"blind"});
  settings.messageMode="public";turns[1].hidden=true;battle(combat,{...strike,id:"hidden"});
  const rows=await load();
  expect(rows.some(r=>r.ref==="b:a0" || r.ref==="b:mistake")).toBe(false);
  expect(rows.filter(r=>r.ref==="b:hit")).toHaveLength(2);
  expect(rows.find(r=>r.text==="Save")).toMatchObject({who:"Masked",outcome:"failure"});
  expect(rows.filter(r=>r.secret)).toHaveLength(4);
  expect(render(rows,{gm:false,brief:true,zh:false},"txt")).not.toContain("Defeated");
});

it("records only completed commerce and crafting, isolates ledger undo, travel and rest",async()=>{
  const {enable,scene,turns}=fixture();await enable("trade","craft","time","loot","travel");
  const wallet=gp=>({pp:0,gp,sp:0,cp:0});
  const deal={shop:"p1",buyer:"p0",action:"buy"};
  const trade={id:"x",phase:"done",summary:"PRIVATE REASON",steps:[
    {actor:"p0",kind:"wallet",before:wallet(5),after:wallet(3)},
    {actor:"p0",kind:"item",after:{name:"Pack",system:{quantity:1}}}]};
  economy({...trade,phase:"applying"},deal);economy(trade,deal);
  expect((await load())[0].text).toContain("2.00 gp");
  economy({...trade,phase:"undone"});
  economy({...trade,id:"sale"},{...deal,action:"sell"});
  for(const state of ["working","failed","complete"])economy({...trade,id:state,job:{state,name:"Lantern",actor:"p0",reason:"Private"}});
  turns[0].actor.system.venue="loot";economy({...trade,id:"split"},"split");
  sceneChange(scene,{active:true});travel(scene,turns[0].token);elapsed(3600);rested(turns[0].actor);
  const rows=await load();
  expect(rows.map(r=>r.kind)).toEqual(["trade","craft","loot","travel","travel","time","time"]);
  expect(rows[0].text).toContain("sold");expect(rows[1].text).toContain("Lantern");
  expect(JSON.stringify(rows)).not.toMatch(/private|Prototype/i);
});

it("guards every read and deletion, including after an asynchronous loss of authority",async()=>{
  const {pc,gm,pack}=fixture();await insert("note","private",true);
  const first=await load();
  expect(pack.ownership).toEqual({PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"});
  game.user=pc;await expect(load()).rejects.toThrow("Unavailable");
  await expect(remove(first,digest(first))).rejects.toThrow("Unavailable");
  game.user=gm;game.data.users[0].role=3;await expect(load()).rejects.toThrow("Unavailable");
  game.data.users[0].role=4;pack.ownership.ASSISTANT="OBSERVER";await expect(load()).rejects.toThrow("Unavailable");
  pack.ownership.ASSISTANT="NONE";
  pack.getDocument.mockImplementationOnce(async id=>{game.user=pc;return pack.index.get(id)});
  await expect(load()).rejects.toThrow("Unavailable");
  game.user=gm;expect(await load()).toEqual(first);
});

it("persists corrections after stopping capture without reopening combat or reading economic receipts",async()=>{
  const {enable,combat,strike,pack,records}=fixture();
  await enable("battle","craft","travel");
  battle(combat,strike);
  economy({id:"work",phase:"done",job:{state:"complete",actor:"p0",name:"Charm"}});
  travel(combat.scene,combat.turns[0].token,"p:test");
  await saveOptions({...options(),chronicle:false});
  expect(await load()).toHaveLength(3);
  pack.getDocument.mockClear();
  game.packs.set("world.rebornledger",{getDocument:vi.fn(()=>{throw Error("must not read")})});
  game.combat=null;
  forget(`b:${strike.id}`);
  economy({phase:"undone",id:"work"});forget("p:test");
  expect(pack.getDocument).not.toHaveBeenCalled();
  expect(await load()).toEqual([]);
  expect(JSON.parse(records.get("corrections")).withdrawn.map(r=>r.ref)).toEqual([`b:${strike.id}`,"e:work","p:test"]);
  expect(game.packs.get("world.rebornledger").getDocument).not.toHaveBeenCalled();
});

it("loads a cold pack index before choosing the tail page and rechecks permissions after indexing",async()=>{
  const {pack,docs}=fixture();await insert("note","first",false);
  pack.index=new Map();
  pack.getIndex.mockImplementation(async()=>{pack.index=docs});
  await insert("note","second",false);
  expect((await load()).map(r=>r.text)).toEqual(["first","second"]);
  pack.getIndex.mockImplementationOnce(async()=>{pack.ownership.PLAYER="OBSERVER"});
  await expect(load()).rejects.toThrow("Unavailable");
});

it("ignores replicated quick-attack undo on a player without probing the private pack or warning",async()=>{
  const {pc,turns}=fixture();
  await insert("note","GM",true);
  const get=vi.spyOn(game.packs,"get");
  game.user=pc;
  quick(turns[1].token,{id:"prior",status:"undone"});
  await Promise.resolve();
  expect(get).not.toHaveBeenCalled();
  expect(ui.notifications.warn).not.toHaveBeenCalled();
});

it("keeps mixed secret HTML, private scenes and subsequently concealed settlement cards GM-only",async()=>{
  const {enable,say,pc,strike,combat,turns,scene}=fixture();await enable("gm","ic","time","battle");
  say('<p>Start</p><section class="secret"><b>Private text</b></section>');
  scene.navigation=false;
  say("scene dialogue",{author:pc,speaker:{actor:"p0",token:"p0",scene:"s"},style:2});
  rested(turns[0].actor);
  scene.navigation=true;
  cardMode(strike,"public");strike.private=true;conceal(strike);battle(combat,strike);
  const rows=await load();
  expect(rows).toHaveLength(4);expect(rows.every(r=>r.secret)).toBe(true);
  expect(rows[0].text).toContain("Private text");
  expect(JSON.parse(render(rows,{gm:false,zh:false,brief:true},"json"))).toEqual([]);
});

it("resumes capture after reconnect and checks the current GM role",async()=>{
  const {enable,say,gm}=fixture(),hooks={},socket={};
  game.settings.register=vi.fn();
  game.socket.on=(key,fn)=>socket[key]=fn;
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  registerChronicleSettings();hooks.ready();await enable("gm");
  game.socket.connected=false;socket.disconnect();say("lost");
  game.socket.connected=true;socket.connect();say("back");
  expect((await load()).map(r=>r.text)).toEqual(["back"]);
  gm.role=3;await expect(load()).rejects.toThrow("Unavailable");
});

it("deletes only verified rows across chunk boundaries and rejects stale selections",async()=>{
  const {pages,enable}=fixture();await enable("gm");
  await insert("chapter","Act",false);
  capture("gm",()=>Array.from({length:130},(_,i)=>({kind:"gm",text:`Line ${i}`,secret:i===20})));
  const rows=await load();expect(pages()).toHaveLength(2);
  const targets=select(rows,{chapters:[rows[0].id]}).filter(r=>r.kind==="gm"&&!r.secret);
  await expect(remove([{...targets[0],text:"altered"}],digest(rows))).rejects.toThrow("Conflict");
  await insert("note","late",false);
  await expect(remove(targets,digest(rows))).rejects.toThrow("Conflict");
  const revision=digest(await load());
  await remove(targets,revision);
  await expect(remove(targets,revision)).rejects.toThrow("Conflict");
  expect((await load()).map(r=>r.text)).toEqual(["Act","Line 20","late"]);
});

it("marks restricted visibility, mixed-case classes and raw private inline rolls before every public export",async()=>{
  const {enable,say}=fixture();await enable("gm");
  const hidden=[
    ...["gm","owner","none","self","unknown",""].map(v=>`<span data-visibility="${v}">Spoiler</span>`),
    ...["Secret","GM-Only","gm-sensitive-DATA"].map(v=>`<p class="lead ${v} more">Spoiler</p>`),
    ...["gmr","br","sr","gmroll","blindroll","SELFROLL"].map(cmd=>`Spoiler [[/${cmd} 1d6]]`)
  ];
  hidden.forEach(text=>say(text));
  say('<span data-visibility=" ALL ">Visible</span>');
  say('<div class="ChAt-CaRd">Discarded</div>');
  const rows=await load();
  expect(rows.filter(r=>r.secret)).toHaveLength(hidden.length);
  for(const format of ["md","txt","csv","json"])for(const gm of [false,true]){
    const text=render(rows,{gm,brief:false,zh:false},format);
    expect(text).toContain("Visible");expect(text).not.toContain("Discarded");
    expect(text.includes("Spoiler")).toBe(gm);
  }
});

it("does not infer public ownership from an empty or individually authorized audience",async()=>{
  const {enable,scene,turns,pc}=fixture();await enable("travel","time");
  scene.tokens.length=0;
  const actor=turns[0].actor;
  const emit=()=>{sceneChange(scene,{active:true});rested(actor)};
  scene.ownership=actor.ownership={default:0,pc:3};emit();
  game.users.delete(pc.id);emit();
  delete scene.ownership;delete actor.ownership;emit();
  scene.ownership=actor.ownership={default:2};emit();
  game.users.set(pc.id,pc);scene.testUserPermission=actor.testUserPermission=()=>false;emit();
  expect((await load()).map(r=>r.secret)).toEqual([true,true,true,true,true,true,false,false,true,true]);
});

it("projects only effective condition applications, removals and cancellations and supports undo",async()=>{
  const {enable,strike,combat,turns}=fixture();await enable("battle");
  const event={...strike,kind:"status",results:undefined,changes:[],effect:{subject:"p1",kind:"prone"}};
  battle(combat,event);
  const clear={...event,kind:"clear",effect:undefined,id:"noop"};
  battle(combat,clear);
  battle(combat,{...clear,id:"remove",removed:["hit"]});
  turns[1].token.hidden=true;
  battle(combat,{...clear,id:"cancel",cancel:["secret-ref"]});
  const rows=await load();
  expect(rows.map(r=>[r.ref,r.outcome,r.secret])).toEqual([
    ["b:hit","success",false],["b:remove","success",false],["b:cancel","success",true]]);
  expect(rows[0].text).toContain("prone");expect(rows[0].target).toBe("Masked");
  expect(JSON.stringify(rows)).not.toMatch(/secret-ref|Prototype|d20/);
  forget("b:remove");expect((await load()).map(r=>r.ref)).toEqual(["b:hit","b:cancel"]);
});

it("binds a preview to invisible changes and rechecks the full revision inside queued deletion",async()=>{
  fixture();await insert("note","keep",false);
  const project=rows=>projection(rows,{}, {gm:false,brief:true,zh:false},"json");
  const initial=project(await load());
  const pending=insert("chapter","elsewhere",true);
  const deletion=remove(initial.selected,initial.revision);
  await pending;
  await expect(deletion).rejects.toThrow("Conflict");
  const current=project(await load());
  expect(current.signature).toEqual(initial.signature);
  expect(current.revision).not.toEqual(initial.revision);
  expect(await load()).toHaveLength(2);
});

it("rejects an assistant with LIMITED access and removes only freshly created empty packs on failure",async()=>{
  const {pack}=fixture();
  const assistant={id:"helper",role:3,isGM:true};
  game.users.set(assistant.id,assistant);
  pack.testUserPermission=()=>true;
  await expect(insert("note","private",true)).rejects.toThrow("Unavailable");
  expect(pack.deleteCompendium).toHaveBeenCalledOnce();
  expect(game.packs.has(collection)).toBe(false);
  pack.locked=true;pack.configure=vi.fn(async()=>{throw Error("configure failed")});
  await expect(insert("note","private",true)).rejects.toThrow("configure failed");
  expect(pack.deleteCompendium).toHaveBeenCalledTimes(2);
  pack.folders.set("f",{});
  await expect(insert("note","private",true)).rejects.toThrow("configure failed");
  expect(pack.deleteCompendium).toHaveBeenCalledTimes(2);
});

it("retries a failed undo before a read and reclaims only the fully removed page",async()=>{
  const {enable,pages}=fixture();await enable("battle");
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  capture("battle",()=>Array.from({length:128},()=>({kind:"battle",text:"hit",secret:false,ref:"b:prior"})));
  await insert("note","keep",false);
  const [first,second]=pages();
  first.delete.mockRejectedValueOnce(Error("unavailable"));
  forget("b:prior");
  expect((await load()).map(r=>r.text)).toEqual(["keep"]);
  expect(first.delete).toHaveBeenCalledTimes(2);
  expect(second.delete).not.toHaveBeenCalled();expect(pages()).toHaveLength(1);
  expect(ui.notifications.warn).toHaveBeenCalledOnce();
});

it("removes a stale directory button immediately on local rerender after permission loss",()=>{
  const {pc}=fixture(),hooks={};
  game.settings.register=vi.fn();vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  initChronicle();
  const button={remove:vi.fn()},html={querySelector:()=>button};
  hooks.renderJournalDirectory({},html);expect(button.remove).not.toHaveBeenCalled();
  game.user=pc;hooks.renderJournalDirectory({},html);expect(button.remove).toHaveBeenCalledOnce();
});

it("quarantines automatic 1.4.5 records whose visibility markup was lost without losing manual notes",async()=>{
  const {pages}=fixture();await insert("note","first",false);
  const doc=pages()[0];
  const old=["old",1,1,"gm",false,"LegacySpoiler",null,null,null,null,null,null];
  await doc.update({[`flags.${scope}.chronicleV1`]:JSON.stringify([old,["note",1,1,"note",false,"Manual",null,null,null,null,null,null]])});
  const rows=await load();
  expect(rows.map(r=>r.secret)).toEqual([true,false]);
  await remove([rows[1]],digest(rows));
  expect(await load()).toEqual([rows[0]]);
});

it("isolates a rejected background write and does not block the following event",async()=>{
  const {enable,create,say}=fixture();await enable("gm");
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  create.mockRejectedValueOnce(Error("offline"));
  expect(()=>say("lost")).not.toThrow();say("next");
  expect((await load()).map(r=>r.text)).toEqual(["next"]);
  expect(ui.notifications.warn).toHaveBeenCalled();
});

it("keeps a partially written batch out of exports across windows and fills only missing rows on review",async()=>{
  const {enable,create,createDocument,pages,settings,pc}=fixture();
  await enable("battle");vi.spyOn(console,"warn").mockImplementation(()=>{});
  create.mockImplementation(async data=>{
    if(data._id==="Chronicle0000002") throw Error("offline after the first page");
    return createDocument(data);
  });
  capture("battle",()=>Array.from({length:129},(_,i)=>({kind:"battle",text:`hit ${i}`,secret:false,ref:"b:one"})));
  expect(await load()).toEqual([]);
  expect(pages()).toHaveLength(1);
  expect(ui.notifications.warn).toHaveBeenCalled();
  game.packs=new Map(game.packs);
  pc.isGM=true;pc.role=4;game.user=pc;settings.labGM=pc.id;
  const [{id,gm,entries,durable}]=(await chronicleReview()).pending;
  expect({gm,durable}).toEqual({gm:"gm",durable:true});
  expect(entries.map(e=>e.status)).toEqual([...Array(128).fill("written"),"unwritten"]);
  create.mockImplementation(createDocument);
  await finishChronicleBatch(id);
  expect((await load()).map(r=>r.text)).toEqual(Array.from({length:129},(_,i)=>`hit ${i}`));
  expect((await chronicleReview()).pending).toEqual([]);
});

it("suppresses stale withdrawn rows on the next window, even when both physical deletes fail",async()=>{
  const {enable,pages,records}=fixture();
  await enable("battle");vi.spyOn(console,"warn").mockImplementation(()=>{});
  const item=()=>[{kind:"battle",text:"withdrawn",secret:false,ref:"b:undo"}];
  capture("battle",item);
  await load();
  const [page]=pages();
  page.delete.mockRejectedValue(Error("could not delete page"));
  forget("b:undo");
  expect((await chronicleReview()).withdrawals).toMatchObject([{ref:"b:undo",gm:"gm"}]);
  expect(JSON.parse(records.get("corrections")).withdrawn).toMatchObject([{ref:"b:undo",gm:"gm"}]);
  game.packs=new Map(game.packs);
  expect(await load()).toEqual([]);
  expect(pages()[0]).toBe(page);
  capture("battle",item);
  expect(await load()).toEqual([]);
  expect(JSON.parse(page.getFlag())).toHaveLength(1);
});

it("falls back to a durable restricted marker if writing the corrections key fails",async()=>{
  const {enable,pages,records}=fixture();
  await enable("battle");vi.spyOn(console,"warn").mockImplementation(()=>{});
  capture("battle",()=>[{kind:"battle",text:"withdrawn",secret:true,ref:"b:fallback"}]);
  await load();
  pages()[0].delete.mockRejectedValue(Error("offline"));
  ops.mockImplementation(async (_,value)=>{
    if(value!==undefined) throw Error("ledger busy");
    return null;
  });
  forget("b:fallback");
  expect((await chronicleReview()).withdrawals).toMatchObject([{ref:"b:fallback",gm:"gm"}]);
  expect(records.has("corrections")).toBe(false);
  game.packs=new Map(game.packs);
  expect(await load()).toEqual([]);
  expect(ui.notifications.warn).toHaveBeenCalled();
});
