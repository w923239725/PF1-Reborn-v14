import {afterEach,expect,it,vi} from "vitest";
import {archiveExport,archiveInventory,cleanArchive,closeArchiveDraft,economicStepState,handoffCombat,initArchives,saveBattleArchive} from "../src/lab/archives";
import {closeManually} from "../src/lab/battle-ledger";
import {projected,receiptEvent,secure} from "../src/lab/private-events";
import {digest} from "../src/lab/stamp";
import {pruneCombatPrivate,saveCardRecord} from "../src/economy/ledger";

const {pendingCards}=vi.hoisted(()=>({pendingCards:vi.fn()}));
vi.mock("../src/lab/cards",async importOriginal=>({...await importOriginal(),pendingCards}));
const scope="pf1-reborn";
const id=n=>String(n).padStart(16,"0");
afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  const gm={id:"gm",role:4,isGM:true,active:true};
  const authority={id:"setting",_stats:{modifiedTime:1}};
  const receives={},flags={combatPrivate:receives,economyV1:[
    {id:id(900),version:1,phase:"done",cursor:0,steps:[],mask:{original:{name:"hidden item truth"}}}
  ]};
  const book={getFlag:(_,key)=>flags[key],update:vi.fn(async patch=>{
    for (const [path,value] of Object.entries(patch)) {
      const [, ,key,entry]=path.split(".");
      if (key==="combatPrivate" && entry?.startsWith("-=")) delete receives[entry.slice(2)];
      else if (key==="combatPrivate" && entry) receives[entry]=value;
      else if (!entry) flags[key]=value;
      else throw Error(`Unexpected update: ${path}`);
    }
    return book;
  })};
  const pack={documentName:"JournalEntry",metadata:{packageType:"world"},locked:false,
    ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},getDocument:vi.fn(async()=>book)};
  const pruned=()=>book.update.mock.calls.flatMap(([patch])=>
    Object.keys(patch).filter(key=>key.startsWith(`flags.${scope}.combatPrivate.-=`)));
  pendingCards.mockReset().mockResolvedValue(0);
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[gm.id,gm]]),
    packs:new Map([["world.rebornledger",pack]]),combats:[],combat:null,messages:new Map(),
    socket:{connected:true},i18n:{lang:"en"},settings:{get:()=>gm.id,storage:new Map([["world",{getSetting:()=>authority}]])}});
  const encounter=(n,receipts=[])=>{
    const combat={id:id(n),active:true,started:true,turns:[],getFlag:(_,key)=>key==="events"?combat.log:undefined,log:[],
      update:async patch=>{
        combat.log=patch[`flags.${scope}.events`];
        return combat;
      }};
    for (const r of receipts) {
      receives[combat.id+r.id]=JSON.stringify(r);
      combat.log.push({...r,summary:"GM",changes:[]});
    }
    game.combat=combat;game.combats.push(combat);
    return combat;
  };
  const end=c=>{c.started=false;game.combat=null;game.combats=game.combats.filter(row=>row!==c);};
  return {gm,authority,receives,flags,book,pack,pruned,encounter,end};
}
const event=(n,extra={})=>({id:id(n),gm:"original-gm",private:true,kind:"strike",phase:"done",
  clock:{round:1,turn:0},source:"source",targets:["hidden"],changes:[],summary:"private hit",...extra});
const draft=(state,first=0)=>({version:1,nonce:"nonce",gm:"original-gm",epoch:"old epoch",state,first,
  original:[{detail:"privateTruth"}],lines:[{detail:"privateTruth"}]});
function keepMessage(messageId) {
  const author={id:"original-gm",role:4,isGM:true};
  game.users.set(author.id,author);
  game.messages.set(messageId,{id:messageId,author,whisper:[author.id],isContentVisible:true,
    getFlag:(s,k)=>s===scope && k==="settlement"?"nonce":undefined});
}

it("accepts identical durable card text after recalculation without asking Foundry for an empty update",async()=>{
  const {receives,book}=fixture();
  const raw=JSON.stringify(draft("review"));
  receives[`card_${id(1)}_${id(88)}`]=raw;
  book.update.mockResolvedValue(undefined);
  await saveCardRecord(id(1),id(88),raw);
  expect(book.update).not.toHaveBeenCalled();
  await expect(saveCardRecord(id(1),id(88),JSON.stringify(draft("discarded")))).rejects.toThrow("Uncertain");
});

it("trusts the committed event when saving the draft cursor failed, even after archiving",async()=>{
  const {encounter,end,receives}=fixture();
  const c=encounter(1,[event(120,{card:{id:id(88),first:0,count:1,total:1}})]);
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(draft("review"));
  keepMessage(id(88));
  expect(await handoffCombat()).toMatchObject([{open:0,drafts:[]}]);
  await saveBattleArchive(c,()=>[]);
  end(c);
  expect(await archiveInventory()).toMatchObject([{blocked:false,verified:true}]);
  await cleanArchive(c.id,(await archiveExport(c.id)).token);
  expect(await handoffCombat()).toEqual([]);
  expect(JSON.parse(receives[`card_${c.id}_${id(88)}`])).toMatchObject({state:"closed",first:1});
});

it("distinguishes committed, reversed and uncertain split hits from the remaining strike",async()=>{
  const {encounter,receives}=fixture();
  const c=encounter(1,[event(120,{card:{id:id(88),first:0,count:1,total:2}})]);
  const r=draft("review");
  r.original.push({});r.lines.push({});
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(r);
  keepMessage(id(88));
  for(const [phase,written,uncertain] of [["done",1,0],["undoing",0,1],["undone",0,0]]) {
    c.log[0].phase=phase;
    expect(await handoffCombat()).toMatchObject([{open:1,drafts:[{written,uncertain,remaining:1}]}]);
  }
});

it.each(["applying","undoing"])("blocks a real %s event until closeManually, then archives its audit without re-closing the card",async phase=>{
  const {encounter,end,receives}=fixture();
  const messageId=id(88),e=event(120,{card:{id:messageId,first:0,count:1,total:1}});
  const c=encounter(1,[e]);
  const key=`card_${c.id}_${messageId}`,before=draft("review");
  receives[key]=JSON.stringify(before);
  keepMessage(messageId);
  vi.stubGlobal("ui",{chat:{updateMessage:vi.fn(async()=>{})}});
  c.log=[projected({...e,phase},c)];
  await secure(c,e);
  await expect(saveBattleArchive(c,()=>[])).rejects.toThrow("Pending");
  await closeManually(c,e.id);
  expect(c.log[0].phase).toBe("manual");
  await saveBattleArchive(c,()=>[]);
  end(c);
  expect(await archiveInventory()).toMatchObject([{blocked:false,verified:true,
    report:{events:[{id:e.id,phase:"manual",summary:e.summary}]}}]);
  await cleanArchive(c.id,(await archiveExport(c.id)).token);
  expect(await handoffCombat()).toEqual([]);
  expect(JSON.parse(receives[key])).toMatchObject({original:before.original,lines:before.lines});
});

it.each([false,true])("requires GM disposition for an unseen review draft (message loaded: %s)",async loaded=>{
  const {encounter,end,receives}=fixture();
  const messageId=id(88),e=event(120,{card:{id:messageId,first:0,count:1,total:2}});
  const c=encounter(1,[e]);
  c.log=[projected(e,c)];
  const key=`card_${c.id}_${messageId}`,before=draft("review",1);
  before.original.push({detail:"unapplied original roll"});
  before.lines.push({detail:"unapplied edited roll"});
  receives[key]=JSON.stringify(before);
  if(loaded) {
    keepMessage(messageId);
    game.messages.get(messageId).isContentVisible=false;
  }
  const [beforeClose]=await handoffCombat();
  expect(beforeClose).toMatchObject({open:1,drafts:[{id:messageId,remaining:1,closeToken:expect.any(String)}]});
  await expect(saveBattleArchive(c,()=>[])).rejects.toThrow("Pending");
  c.log[0].phase="undoing";
  await expect(closeArchiveDraft(c.id,messageId,beforeClose.drafts[0].closeToken)).rejects.toThrow("Pending");
  await expect(saveBattleArchive(c,()=>[])).rejects.toThrow("Pending");
  c.log[0].phase="done";
  await closeArchiveDraft(c.id,messageId,beforeClose.drafts[0].closeToken);
  expect(await handoffCombat()).toMatchObject([{open:0,drafts:[]}]);
  await saveBattleArchive(c,()=>[]);
  end(c);
  expect(await archiveInventory()).toMatchObject([{blocked:false,verified:true}]);
  expect(JSON.parse(receives[key])).toMatchObject({original:before.original,lines:before.lines});
});

it.each([false,true])("keeps the final phase of evicted receipts without dropping audit (legacy seal: %s)",async legacy=>{
  const {encounter,end,receives,flags,pruned}=fixture();
  const economic=structuredClone(flags.economyV1);
  for(let n=1;n<=21;n++) {
    const c=encounter(n,n===1?[event(120)]:[]);
    if(n===1) c.log[0].phase="undone";
    await saveBattleArchive(c,()=>["private report"]);
    if(n===1 && legacy) {
      const {version,reports,seals}=JSON.parse(flags.archives);
      flags.archives=JSON.stringify({version,reports,seals:seals.map(({combatId,receiptDigest})=>({combatId,receiptDigest}))});
    }
    end(c);
  }
  const draftKey=`card_${id(1)}_${id(88)}`;
  receives[draftKey]=JSON.stringify(draft("closed",1));
  const rows=await archiveInventory();
  expect(rows.filter(r=>r.report).map(r=>r.combatId)).toEqual(Array.from({length:20},(_,i)=>id(21-i)));
  expect(rows.find(r=>r.combatId===id(1))).toMatchObject({receiptCount:1,verified:true});
  expect(pruned()).toEqual([]);
  const exported=await archiveExport(id(1));
  expect(JSON.parse(exported.file)).toMatchObject({report:null,receipts:[{id:id(120),finalPhase:"undone",event:{summary:"private hit"}}]});
  expect(JSON.parse(receives[id(1)+id(120)]).phase).toBe("done");
  expect(exported.file).not.toContain("privateTruth");
  expect(exported.file).not.toContain("hidden item truth");
  await cleanArchive(id(1),exported.token);
  expect(pruned()).toEqual([`flags.${scope}.combatPrivate.-=${id(1)}${id(120)}`]);
  expect(receives[draftKey]).toContain("privateTruth");
  expect(flags.economyV1).toEqual(economic);
  expect((await archiveInventory()).map(r=>r.combatId)).not.toContain(id(1));
});

it.each([true,false])("exports a legacy sealed receipt with a truthful final phase (retained report: %s)",async retained=>{
  const {flags,receives}=fixture();
  const combatId=id(1),e=event(120),raw=JSON.stringify(e);
  receives[combatId+e.id]=raw;
  const report={combatId,gm:"gm",epoch:"old epoch",at:1,resources:[],
    events:[{id:e.id,gm:e.gm,round:1,kind:e.kind,phase:"undone",summary:e.summary}]};
  flags.archives=JSON.stringify({version:1,reports:retained?[report]:[],
    seals:[{combatId,receiptDigest:digest([{combatId,id:e.id,raw}])}]});
  const {verified,file}=await archiveExport(combatId);
  expect(verified).toBe(true);
  expect(JSON.parse(file).receipts).toMatchObject([
    {id:e.id,finalPhase:retained?"undone":"unknown",event:{summary:e.summary}}
  ]);
});

it("blocks active encounters on any scene, unresolved writes, and existing open cards before cleanup",async()=>{
  const {encounter,end,pruned,receives}=fixture();
  const c=encounter(1,[event(120)]);
  c.log[0].phase="undoing";
  await expect(saveBattleArchive(c,()=>[])).rejects.toThrow("Pending");
  c.log[0].phase="done";
  pendingCards.mockResolvedValue(1);
  await expect(saveBattleArchive(c,()=>[])).rejects.toThrow("Pending");
  pendingCards.mockResolvedValue(0);
  await saveBattleArchive(c,()=>[]);
  const token=(await archiveExport(c.id)).token;
  game.combat=null;
  await expect(cleanArchive(c.id,token)).rejects.toThrow("Blocked");
  end(c);
  pendingCards.mockResolvedValue(1);
  await expect(cleanArchive(c.id,token)).rejects.toThrow("Pending");
  pendingCards.mockResolvedValue(0);
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(draft("review"));
  await expect(cleanArchive(c.id,token)).rejects.toThrow("Pending");
  expect(pruned()).toEqual([]);
});

it("rejects a stale export, a changed writer epoch, and a prune that leaves receipts behind",async()=>{
  const {encounter,end,authority,receives,book,pruned}=fixture();
  const c=encounter(1,[event(120)]);
  await saveBattleArchive(c,()=>[]);
  end(c);
  const {token}=await archiveExport(c.id);
  receives[c.id+id(121)]=JSON.stringify(event(121));
  await expect(cleanArchive(c.id,token)).rejects.toThrow("Conflict");
  delete receives[c.id+id(121)];
  authority._stats.modifiedTime++;
  await expect(cleanArchive(c.id,token)).rejects.toThrow("Conflict");
  expect(pruned()).toEqual([]);
  book.update.mockResolvedValueOnce(book);
  await expect(cleanArchive(c.id,(await archiveExport(c.id)).token)).rejects.toThrow("Uncertain");
});

it("does not accept missing receipts at the final journal update",async()=>{
  const {book}=fixture();
  await expect(pruneCombatPrivate(id(1),new Map(),[{id:id(120),raw:JSON.stringify(event(120))}])).rejects.toThrow("Conflict");
  expect(book.update).not.toHaveBeenCalled();
});

it("checks original ownership and distinguishes private reservations, missing writes, and undone target writes",async()=>{
  const {encounter,receives}=fixture();
  const c=encounter(1,[event(120,{changes:[{id:"p1",uuid:"a1"},{id:"p2",uuid:"a2"},{id:"p3",uuid:"a3"}]})]);
  c.log[0].phase="undoing";
  c.turns=[{id:"p1",actor:{uuid:"a1",getFlag:()=>"done"}},{id:"p2",actor:{uuid:"a2",getFlag:()=>"undone"}},
    {id:"p3",actor:{uuid:"a3",getFlag:()=>undefined}}];
  receives[c.id+id(121)]=JSON.stringify(event(121));
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(draft("review"));
  keepMessage(id(88));
  expect(await handoffCombat()).toMatchObject([{combatId:c.id,active:true,open:1,drafts:[
    {id:id(88),gm:"original-gm",epoch:"old epoch",written:0,remaining:1}
  ],rows:[
    {id:id(120),gm:"original-gm",phase:"undoing",projection:"written",health:[
      {status:"written"},{status:"reversed"},{status:"unwritten"}]},
    {id:id(121),gm:"original-gm",projection:"unwritten",privateReceipt:"written"}
  ]}]);
});

it("R3-L1 distinguishes a rolled-back prefix, an uncertain dispatch and untouched suffix in handoff",()=>{
  const row={phase:"undoing",cursor:2,rollbackLimit:3};
  const states=r=>[0,1,2,3,4].map(i=>economicStepState(r,i));
  expect(states(row)).toEqual(["written","unknown","reversed","unwritten","unwritten"]);
  expect(states({...row,uncertainStep:3})).toEqual(["written","unknown","reversed","unknown","unwritten"]);
  expect(states({phase:"undoing",cursor:0})).toEqual(Array(5).fill("reversed"));
  expect(states({phase:"applying",cursor:1})).toEqual(["written","unknown","unwritten","unwritten","unwritten"]);
});
it("does not fetch private records for an assistant and removes a stale journal button",async()=>{
  const {gm,pack}=fixture();
  gm.role=3;
  await expect(archiveInventory()).rejects.toThrow("Unavailable");
  expect(pack.getDocument).not.toHaveBeenCalled();
  const hooks={},button={remove:vi.fn()};
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  initArchives();
  hooks.renderJournalDirectory({}, {querySelector:()=>button});
  expect(button.remove).toHaveBeenCalledOnce();
});

it("projects only the owned stance and same-source clock anchor, without request, targets, or hidden anchor",()=>{
  const p={id:"source",actor:{hasPlayerOwner:true,system:{},prototypeToken:{}},token:{hidden:false}};
  const old=event(120,{request:"private request",stance:{key:"defensive",enabled:true},
    committedStances:["defensive"],clock:{round:1,turn:0,anchor:"source"}});
  delete old.summary;
  expect(receiptEvent({id:old.id,raw:JSON.stringify(old)})).toEqual(old);
  const c={turns:[p],combatant:p};
  const row=projected(old,c);
  expect(row).toMatchObject({source:"source",targets:[],stance:{key:"defensive",enabled:true},
    committedStances:["defensive"],clock:{round:1,turn:0,anchor:"source"}});
  expect(row).not.toHaveProperty("request");
  expect(JSON.stringify(row)).not.toContain("hidden");
  expect(projected({...old,clock:{...old.clock,anchor:"hidden"}},c).clock).not.toHaveProperty("anchor");
  p.token.hidden=true;
  expect(projected(old,c)).toMatchObject({source:"",targets:[]});
  expect(projected(old,c)).not.toHaveProperty("stance");
});
