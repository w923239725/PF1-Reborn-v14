import {afterEach,expect,it,vi} from "vitest";
import {archiveExport,archiveInventory,cleanArchive,handoffCombat,initArchives,saveBattleArchive} from "../src/lab/archives";
import {projected,receiptEvent} from "../src/lab/private-events";

const {pendingCards}=vi.hoisted(()=>({pendingCards:vi.fn()}));
vi.mock("../src/lab/cards",()=>({pendingCards}));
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
    packs:new Map([["world.rebornledger",pack]]),combats:[],combat:null,
    socket:{connected:true},i18n:{lang:"en"},settings:{get:()=>gm.id,storage:new Map([["world",{getSetting:()=>authority}]])}});
  const encounter=(n,receipts=[])=>{
    const combat={id:id(n),started:true,turns:[],getFlag:()=>combat.log,log:[]};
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

it("trusts the committed event when saving the draft cursor failed, even after archiving",async()=>{
  const {encounter,end,receives}=fixture();
  const c=encounter(1,[event(120,{card:{id:id(88),first:0,count:1,total:1}})]);
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(draft("review"));
  expect(await handoffCombat()).toMatchObject([{open:0,drafts:[]}]);
  await saveBattleArchive(c,()=>[]);
  end(c);
  expect(await archiveInventory()).toMatchObject([{blocked:false,verified:true}]);
  await cleanArchive(c.id,(await archiveExport(c.id)).token);
});

it("distinguishes committed, reversed and uncertain split hits from the remaining strike",async()=>{
  const {encounter,receives}=fixture();
  const c=encounter(1,[event(120,{card:{id:id(88),first:0,count:1,total:2}})]);
  const r=draft("review");
  r.original.push({});r.lines.push({});
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(r);
  for(const [phase,written,uncertain] of [["done",1,0],["undoing",0,1],["undone",0,0]]) {
    c.log[0].phase=phase;
    expect(await handoffCombat()).toMatchObject([{open:1,drafts:[{written,uncertain,remaining:1}]}]);
  }
});

it("keeps 20 distinct reports without silently deleting evicted receipts or drafts",async()=>{
  const {encounter,end,receives,flags,pruned}=fixture();
  const economic=structuredClone(flags.economyV1);
  for(let n=1;n<=21;n++) {
    const c=encounter(n,n===1?[event(120)]:[]);
    await saveBattleArchive(c,()=>["private report"]);
    end(c);
  }
  const draftKey=`card_${id(1)}_${id(88)}`;
  receives[draftKey]=JSON.stringify(draft("closed",1));
  const rows=await archiveInventory();
  expect(rows.filter(r=>r.report).map(r=>r.combatId)).toEqual(Array.from({length:20},(_,i)=>id(21-i)));
  expect(rows.find(r=>r.combatId===id(1))).toMatchObject({receiptCount:1,verified:true});
  expect(pruned()).toEqual([]);
  const exported=await archiveExport(id(1));
  expect(JSON.parse(exported.file)).toMatchObject({report:null,receipts:[{id:id(120),event:{summary:"private hit"}}]});
  expect(exported.file).not.toContain("privateTruth");
  expect(exported.file).not.toContain("hidden item truth");
  await cleanArchive(id(1),exported.token);
  expect(pruned()).toEqual([`flags.${scope}.combatPrivate.-=${id(1)}${id(120)}`]);
  expect(receives[draftKey]).toContain("privateTruth");
  expect(flags.economyV1).toEqual(economic);
  expect((await archiveInventory()).map(r=>r.combatId)).not.toContain(id(1));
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

it("checks original ownership and distinguishes private reservations, missing writes, and undone target writes",async()=>{
  const {encounter,receives}=fixture();
  const c=encounter(1,[event(120,{changes:[{id:"p1",uuid:"a1"},{id:"p2",uuid:"a2"},{id:"p3",uuid:"a3"}]})]);
  c.log[0].phase="undoing";
  c.turns=[{id:"p1",actor:{uuid:"a1",getFlag:()=>"done"}},{id:"p2",actor:{uuid:"a2",getFlag:()=>"undone"}},
    {id:"p3",actor:{uuid:"a3",getFlag:()=>undefined}}];
  receives[c.id+id(121)]=JSON.stringify(event(121));
  receives[`card_${c.id}_${id(88)}`]=JSON.stringify(draft("review"));
  expect(await handoffCombat()).toMatchObject([{combatId:c.id,active:true,open:1,drafts:[
    {id:id(88),gm:"original-gm",epoch:"old epoch",written:0,remaining:1}
  ],rows:[
    {id:id(120),gm:"original-gm",phase:"undoing",projection:"written",health:[
      {status:"written"},{status:"reversed"},{status:"unwritten"}]},
    {id:id(121),gm:"original-gm",projection:"unwritten",privateReceipt:"written"}
  ]}]);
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
