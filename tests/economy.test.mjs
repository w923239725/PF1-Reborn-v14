import { afterEach, expect, it, vi } from "vitest";
import { commit, jobs, ledger, sameGoods, undo, walletStep } from "../src/economy/ledger";
import { approve, pay, quoteTransfer, split, transfer } from "../src/economy/trade";
import { estimate, progress, schedule } from "../src/economy/crafting";
import { basic, quote, total } from "../src/economy/pricing";
import { catalogById,packItem } from "../src/content/catalog";
import { initRules } from "../src/character/editor";
import { threshold, xpDraft } from "../src/character/experience";
import { gear, initCharacter, wallet } from "../src/character/sheet";
import { allowHandoff, auditRecord, combatPrivate, invalidateHandoff, inventoryBlocked, passageReceipt } from "../src/economy/ledger";

afterEach(()=>vi.unstubAllGlobals());
const money=gp=>({pp:0,gp,sp:0,cp:0});
const id=n=>String(n).padStart(16,"0");
const copy=structuredClone;
it("accepts only empty new item fields when checking older receipts",()=>{
  const prior={name:"Bag",img:"bag",system:{quantity:1}};
  const current={...prior,system:{quantity:1,contentId:"",summary:"",technique:null,details:null}};
  expect(sameGoods(prior,current)).toBe(true);
  for(const patch of [{quantity:2},{contentId:"gear-backpack"},{summary:"edited"},{technique:{dc:10}},{details:{category:"weapon"}}]){
    expect(sameGoods(prior,{...current,system:{...current.system,...patch}})).toBe(false);
  }
});
function fixture() {
  const gm={id:id(1),isGM:true,active:true},pc={id:id(2),isGM:false,active:true};
  let seq=80,log=[];
  const rnd=()=>id(seq++);
  const flags={labGM:gm.id,economy:true,crafting:true,externalTrade:false};
  const doc={
    getFlag:()=>copy(log),
    update:vi.fn(async patch=>{
      const rows=Object.values(patch)[0];
      if (JSON.stringify(log)===JSON.stringify(rows)) return;
      log=copy(rows);
      return doc;
    })
  };
  const pack={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE"},testUserPermission:u=>u.isGM,
    locked:false,documentName:"JournalEntry",getDocument:async()=>doc,getDocuments:async()=>[doc],set:vi.fn()};
  class Item {
    constructor({name,img="item.svg",system={},type="gear",_id=rnd(),flags}) {
      this.name=name;this.id=_id;this.img=img;this.type=type;this._stats={modifiedTime:1};
      this.proof=flags?.["pf1-reborn"]?.financeStep;
      this.system={quantity:1,price:100,kind:"gear",equipped:false,carried:true,reserved:"",...system};
    }
    testUserPermission(){return true;}
    getFlag(){return this.proof;}
    toObject(){return {system:copy(this.system)};}
    async update(data){this.proof=data["flags.pf1-reborn.financeStep"];this.system=copy(data["==system"]);this.name=data.name;this._stats.modifiedTime++;return this;}
  }
  const person=(n,venue="none")=>{
    const a={id:id(n),name:`A${n}`,type:venue==="none"?"character":"npc",visible:true,
      prototypeToken:{hidden:false},items:[],system:{venue,wallet:money(10000),battle:{level:10},spellSlots:{}},
      testUserPermission:(user,mode)=>user.isGM||mode==="OBSERVER"||n===3,
      getFlag:()=>a.proof,
      update:vi.fn(async data=>{
        a.proof=data["flags.pf1-reborn.financeStep"];
        if (data["system.wallet"]) a.system.wallet=copy(data["system.wallet"]);
        if ("system.experience" in data) a.system.experience=data["system.experience"];
        return a;
      }),
      createEmbeddedDocuments:vi.fn(async (_,rows)=>{
        const items=rows.map(r=>new Item(r));a.items.push(...items);return items;
      }),
      deleteEmbeddedDocuments:vi.fn(async(_,ids)=>a.items.splice(a.items.findIndex(i=>i.id===ids[0]),1))
    };
    a.items.get=k=>a.items.find(i=>i.id===k);
    return a;
  };
  const buyer=person(3),other=person(4),shop=person(5,"shop"),loot=person(6,"loot");
  const item=new Item({name:"Gem",system:{price:1234}});
  shop.items.push(item);
  const people=[buyer,other,shop,loot];
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm],[pc.id,pc]]),actors:new Map(people.map(a=>[a.id,a])),
    packs:new Map([["world.rebornledger",pack]]),combats:[],scenes:[],messages:new Map(),time:{worldTime:0},
    socket:{connected:true},settings:{get:(_,key)=>flags[key]},i18n:{localize:s=>s}});
  vi.stubGlobal("foundry",{utils:{randomID:rnd,escapeHTML:v=>v},documents:{Item},
    applications:{api:{DialogV2:{confirm:vi.fn(async()=>true)}}}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  const intent={buyer:buyer.id,shop:shop.id,item:item.id,quantity:1};
  const balances=()=>people.map(a=>total(a.system.wallet));
  const latest=async()=>(await ledger()).filter(e=>e.phase!=="undone").at(-1);
  const msg={id:id(61),whisper:[gm.id,pc.id],isContentVisible:true,author:pc};
  const order=quoteTransfer(intent);
  msg.getFlag=()=>order;
  game.messages.set(msg.id,msg);
  return {gm,pc,buyer,other,shop,loot,item,Item,balances,latest,flags,pack,doc,intent,msg};
}

function partyXP() {
  const f=fixture();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  f.gm.role=4;f.pack.ownership.ASSISTANT="NONE";f.flags.xpMode="fast";
  for (const a of [f.buyer,f.other]) {a.hasPlayerOwner=true;a.system.experience=1100;}
  f.flags.partyRoster={version:1,members:[f.buyer.id,f.other.id],stewards:[],vault:""};
  return f;
}
it("shares exact CR XP and reverses the complete party award even after switching back to milestones",async()=>{
  const {buyer,other,flags,latest}=partyXP();
  expect(["milestone","fast","medium","slow"].map(track=>threshold(track,1))).toEqual([undefined,1300,2000,3000]);
  expect(threshold("slow",19)).toBe(5350000);
  expect(threshold("slow",20)).toBeUndefined();
  await commit("xp",undefined,()=>xpDraft(1));
  expect([buyer.system.experience,other.system.experience]).toEqual([1300,1300]);
  flags.xpMode="milestone";
  expect(()=>xpDraft(1)).toThrow("Invalid");
  await undo((await latest()).id);
  expect([buyer.system.experience,other.system.experience]).toEqual([1100,1100]);
});
it("compensates partial awards when attendance changes and never pays an unapproved roster",async()=>{
  const {buyer,other,flags,latest,pc}=partyXP();
  const save=buyer.update.getMockImplementation();
  buyer.update.mockImplementationOnce(async data=>{flags.partyRoster.version++;return save(data);});
  await expect(commit("xp",undefined,()=>xpDraft(1/2))).rejects.toThrow("Conflict");
  expect([buyer.system.experience,other.system.experience]).toEqual([1100,1100]);
  expect(await latest()).toBeUndefined();
  other.system.secret=true;expect(()=>xpDraft(3)).toThrow("Unavailable");
  game.user=pc;expect(()=>xpDraft(3)).toThrow();
});
it("does not quote or transfer an empty wand or an ambiguous stack of wands",()=>{
  const {shop,item,buyer,intent}=fixture();
  item.system.product={recipe:{...basic,kind:"wand"},charges:0};
  expect(()=>quoteTransfer(intent)).toThrow("Conflict");
  expect(()=>transfer(shop,buyer,item.id,1,0)).toThrow("Blocked");
  item.system.product.charges=12;
  item.system.quantity=2;
  expect(()=>quoteTransfer(intent)).toThrow("Conflict");
  item.system.quantity=1;
  expect(quoteTransfer(intent).stock).toBe(1);
});

it("only one of two competing last-unit buyers commits and the surviving receipt is reversible",async()=>{
  const {buyer,other,shop,item,balances,latest}=fixture();
  const before=balances();
  const results=await Promise.allSettled([buyer,other].map(a=>
    commit("trade",a.id,()=>transfer(shop,a,item.id,1,1234))));
  expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  expect(item.system.quantity).toBe(0);
  expect(buyer.items.length+other.items.length).toBe(1);
  expect(balances().reduce((a,b)=>a+b)).toBe(before.reduce((a,b)=>a+b));
  await undo((await latest()).id);
  expect(balances()).toEqual(before);
  expect(item.system.quantity).toBe(1);
  expect(buyer.items.length+other.items.length).toBe(0);
  await expect(commit("trade",buyer.id,()=>transfer(shop,buyer,item.id,1,1234))).rejects.toThrow("Duplicate");
});

it("checks authorship, current ownership, updated stock and disabled writer at confirmation",async()=>{
  const {buyer,other,shop,msg,flags,pc,balances,intent,pack}=fixture();
  const before=balances();
  const order=msg.getFlag();
  msg.getFlag=()=>({...order,buyer:other.id});
  await expect(approve(msg)).rejects.toThrow("Invalid");
  msg.getFlag=()=>order;
  msg.blind=true;
  await expect(approve(msg)).rejects.toThrow("Invalid");
  msg.blind=false;
  game.combats=[{combatants:[{hidden:true,actorId:buyer.id}]}];
  await expect(approve(msg)).rejects.toThrow("Invalid");
  game.combats=[];
  flags.externalTrade=true;
  expect(quoteTransfer(intent).price).toBe(1234);
  await expect(approve(msg)).rejects.toThrow("Blocked");
  flags.externalTrade=false;
  foundry.applications.api.DialogV2.confirm.mockImplementationOnce(async()=>{shop.items[0]._stats.modifiedTime++;return true;});
  await expect(approve(msg)).rejects.toThrow("Conflict");
  game.user=pc;
  await expect(ledger()).rejects.toThrow("Unavailable");
  game.user=game.users.get(id(1));
  pack.ownership.PLAYER="OBSERVER";
  await expect(ledger()).rejects.toThrow("Unavailable");
  expect(balances()).toEqual(before);
});

it("keeps GM journal updates local and fetches the server image on writer handoff",async()=>{
  const {buyer,other,doc,pack}=fixture();
  await commit("trade",undefined,()=>pay(buyer,other,1));
  expect(doc.update.mock.calls.length).toBeGreaterThan(1);
  for (const [,options] of doc.update.mock.calls) expect(options).toMatchObject({broadcast:false});
  const server=await ledger();
  invalidateHandoff();
  pack.getDocuments=vi.fn(async()=>[{getFlag:()=>server}]);
  expect(await ledger()).toEqual(server);
  expect(pack.getDocuments).toHaveBeenCalledOnce();
});

it("refuses concurrent reads during a write and keeps edits blocked after a lost acknowledgement",async()=>{
  const {buyer,other,pack,doc}=fixture();
  await ledger();
  const entered=Promise.withResolvers(),finish=Promise.withResolvers();
  doc.update.mockImplementationOnce(async patch=>{
    entered.resolve(Object.values(patch)[0]);
    return finish.promise;
  });
  pack.getDocuments=vi.fn(async()=>[doc]);
  const payment=commit("trade",undefined,()=>pay(buyer,other,1));
  const server=await entered.promise;
  try {
    await expect(ledger()).rejects.toThrow("Pending");
    expect(pack.getDocuments).not.toHaveBeenCalled();
    expect(inventoryBlocked(buyer)).toBe(true);
  } finally {finish.resolve(undefined)}
  await expect(payment).rejects.toThrow("Uncertain");
  expect(inventoryBlocked(buyer)).toBe(true);
  pack.getDocuments.mockResolvedValueOnce([{getFlag:()=>server}]);
  expect((await ledger())[0].phase).toBe("applying");
  expect(inventoryBlocked(buyer)).toBe(true);
});

it("discards a delayed settled image after an intervening transaction was interrupted",async()=>{
  const {buyer,other,pack}=fixture();
  const delayed=Promise.withResolvers();
  pack.getDocument=vi.fn(pack.getDocument).mockReturnValueOnce(delayed.promise);
  const pending=ledger();
  buyer.update.mockResolvedValueOnce(undefined);
  await expect(commit("trade",undefined,()=>pay(buyer,other,1))).rejects.toThrow("Uncertain");
  const stale={getFlag:()=>[]};
  pack.get=()=>stale;
  delayed.resolve(stale);
  await expect(pending).rejects.toThrow("Pending");
  expect(inventoryBlocked(buyer)).toBe(true);
  const reload=vi.spyOn(pack,"getDocuments");
  pack.set=(_,doc)=>{pack.get=()=>doc};
  expect((await ledger())[0].phase).toBe("applying");
  expect(reload).toHaveBeenCalledOnce();
  expect(inventoryBlocked(buyer)).toBe(true);
});
it("closes legacy assistant access before reading a private audit record",async()=>{
  const {pack,doc}=fixture();
  pack.ownership.ASSISTANT="OBSERVER";
  pack.configure=vi.fn(async({ownership})=>{pack.ownership=ownership;});
  doc.getFlag=(_,k)=>k==="auditV1"?"[]":[];
  expect(await auditRecord()).toBe("[]");
  expect(pack.ownership.ASSISTANT).toBe("NONE");
  pack.ownership.ASSISTANT="OBSERVER";
  pack.configure.mockResolvedValue(undefined);
  await expect(auditRecord("[]")).rejects.toThrow("Unavailable");
});
it.each([true,false])("verifies assistant access again after creating an audit pack (repair: %s)",async repair=>{
  const {pack,doc}=fixture();
  game.packs.clear();
  pack.getDocument=async()=>undefined;
  pack.configure=vi.fn(async({ownership})=>{if (repair) pack.ownership=ownership;});
  const createCompendium=async()=>{
    pack.ownership.ASSISTANT="OBSERVER";
    game.packs.set("world.rebornledger",pack);
    return pack;
  };
  foundry.documents.collections={CompendiumCollection:{createCompendium}};
  foundry.documents.JournalEntry={create:async()=>doc};
  if (repair) {
    expect(await auditRecord("[]")).toBe("[]");
    expect(pack.ownership.ASSISTANT).toBe("NONE");
  } else {
    await expect(auditRecord("[]")).rejects.toThrow("Unavailable");
    expect(doc.update).not.toHaveBeenCalled();
  }
  expect(pack.configure).toHaveBeenCalledOnce();
});
it.each(["passageV1","combatPrivate"])("rejects a stale index image arriving after a %s write",async key=>{
  const {buyer,pack,doc}=fixture();
  const deferred=Promise.withResolvers(),values={economyV1:[],combatPrivate:{}};
  const receipt="a".repeat(32);
  pack.ownership.ASSISTANT="NONE";
  pack.getDocument=vi.fn(pack.getDocument).mockReturnValueOnce(deferred.promise);
  doc.getFlag=(_,k)=>values[k];
  doc.update=async()=>{
    if(key==="passageV1") values.passageV1="new";
    else values.combatPrivate[receipt]="new";
    return doc;
  };
  const late=ledger();
  if(key==="passageV1") await passageReceipt("new");
  else await combatPrivate(receipt,"new");
  const stale={getFlag:()=>[]};
  pack.get=()=>stale;
  deferred.resolve(stale);
  await expect(late).rejects.toThrow("Pending");
  expect(inventoryBlocked(buyer)).toBe(true);
  pack.set=(_,current)=>{pack.get=()=>current};
  expect(key==="passageV1"?await passageReceipt():(await combatPrivate())[receipt]).toBe("new");
  expect(inventoryBlocked(buyer)).toBe(false);
});

it.each(["throws","missing"])("keeps a warmed ledger closed when the cached read is %s",async mode=>{
  const {buyer,pack,doc}=fixture();
  await ledger();
  expect(inventoryBlocked(buyer)).toBe(false);
  pack.get=()=>doc;
  pack.getDocument=async()=>{if (mode==="throws") throw Error("offline")};
  const error=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await expect(ledger()).rejects.toThrow("Uncertain")}
  finally {error.mockRestore()}
  expect(inventoryBlocked(buyer)).toBe(true);
  pack.getDocuments=vi.fn(async()=>[doc]).mockResolvedValueOnce([]);
  await expect(ledger()).rejects.toThrow("Uncertain");
  expect(inventoryBlocked(buyer)).toBe(true);
  expect(await ledger()).toEqual([]);
  expect(inventoryBlocked(buyer)).toBe(false);
});

it("allows a genuinely new ledger only after storage confirms it was empty",async()=>{
  const {buyer,pack}=fixture();
  pack.getDocument=async()=>{throw Error("offline")};
  const error=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await expect(ledger()).rejects.toThrow("Uncertain")}
  finally {error.mockRestore()}
  expect(inventoryBlocked(buyer)).toBe(true);
  pack.getDocuments=vi.fn(async()=>[]);
  expect(await ledger()).toEqual([]);
  expect(pack.getDocuments).toHaveBeenCalledOnce();
  expect(inventoryBlocked(buyer)).toBe(false);
});

it("blocks an unhydrated ledger and forces a database read after a lost write acknowledgement",async()=>{
  const {buyer,other,pack,doc}=fixture();
  pack.index={size:0};
  expect(inventoryBlocked(buyer)).toBe(true);
  await ledger();
  expect(inventoryBlocked(buyer)).toBe(false);
  let server;
  doc.update.mockImplementationOnce(async data=>{
    server=Object.values(data)[0];
    return undefined;
  });
  pack.get=()=>doc;
  pack.getDocuments=vi.fn(async()=>[{getFlag:()=>server}]);
  pack.set=(_,d)=>{pack.get=()=>d};
  await expect(commit("trade",undefined,()=>pay(buyer,other,1))).rejects.toThrow("Uncertain");
  expect(inventoryBlocked(buyer)).toBe(true);
  expect((await ledger())[0].phase).toBe("applying");
  expect(pack.getDocuments).toHaveBeenCalledWith({_id:"RebornLedger0001"});
  expect(inventoryBlocked(buyer)).toBe(true);
});

it("blocks a change of accounting party until the new GM has reread the book, even after A-B-A",async()=>{
  const {pack,doc}=fixture();
  await ledger();expect(allowHandoff()).toBe(true);
  const pending={getFlag:()=>[{phase:"applying",version:1,steps:[]}]};
  pack.get=()=>pending;
  expect(allowHandoff()).toBe(false);
  pack.get=()=>doc;
  invalidateHandoff();
  expect(allowHandoff()).toBe(false);
  pack.getDocuments=vi.fn(async()=>[pending]);
  pack.set=(_,book)=>{pack.get=()=>book};
  await ledger();
  expect(pack.getDocuments).toHaveBeenCalledOnce();
  expect(allowHandoff()).toBe(false);
});

it("blocks owner writes to book rulings, provenance and ammunition including flag operators",()=>{
  const {buyer,pc,Item}=fixture(),hooks={};
  game.settings.register=vi.fn();
  ui.notifications.warn=vi.fn();
  foundry.utils.flattenObject=x=>x;
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  initCharacter();initRules();
  game.user=pc;
  const i=new Item({type:"spell",name:"Note"});i.parent=buyer;
  expect(hooks.preCreateItem(i,{name:"Note"},{})).toBeUndefined();
  expect(hooks.preCreateItem(i,{"flags.pf1-reborn.bookOrigin":"haste"},{})).toBe(false);
  const worldGear=new Item({name:"Note"});
  expect(hooks.preCreateItem(worldGear,{name:"Note"},{})).toBeUndefined();
  expect(hooks.preCreateItem(worldGear,{"flags.pf1-reborn.attackAmmo":"other"},{})).toBe(false);
  for (const key of ["bookRuling-wizard","==attackAmmo","-=bookOrigin","bookRuling-cleric.notes"]) {
    const patch={[`flags.pf1-reborn.${key}`]:1};
    expect(hooks.preUpdateActor(buyer,patch)).toBe(false);
    expect(hooks.preUpdateItem(i,patch,{})).toBe(false);
  }
  expect(hooks.preUpdateActor(buyer,{"flags.pf1-reborn.display":1})).toBeUndefined();
});

it.each(["preCreateItem","preUpdateItem"])("checks the original item before flattening its private state in %s",async hook=>{
  const {buyer,Item}=fixture(),hooks={};
  await ledger();
  game.settings.register=vi.fn();
  foundry.utils.flattenObject=x=>x;
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  initRules();
  const i=new Item({name:"Shell",system:{kind:"armor",identified:true}});
  i.parent=buyer;
  Object.defineProperty(i.system,"_source",{value:{identification:{status:"misidentified"}}});
  expect(hooks[hook](i,{"system.equipped":true},{})).toBe(false);
});

it("blocks native edits on affected actors during interruption and allows only actual ledger recovery",async()=>{
  const {buyer,other,loot,Item,latest}=fixture();
  const hooks={};
  game.settings.register=vi.fn();
  ui.notifications.warn=vi.fn();
  foundry.utils.flattenObject=x=>x;
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  initCharacter();
  initRules();
  const existing=new Item({name:"Original"});
  expect(hooks.preUpdateItem(existing,{"==system":{identified:false}},{})).toBe(false);
  expect(hooks.preUpdateItem(existing,{"-=system":null},{})).toBe(false);
  expect(hooks.preUpdateItem(existing,{name:"World item"},{})).toBeUndefined();
  existing.parent=buyer;
  buyer.items.push(existing);
  const check=()=>{
    expect(hooks.preUpdateItem(existing,{name:"Copy"},{})).toBe(false);
    expect(hooks.preUpdateItem(existing,{"system.house.entries":[]},{rebornLedger:true})).toBe(false);
    expect(hooks.preDeleteItem(existing,{})).toBe(false);
    expect(hooks.preCreateItem(existing,{},{})).toBe(false);
    expect(hooks.preUpdateActor(buyer,{"system.wallet.gp":100})).toBe(false);
    expect(hooks.preUpdateActor(buyer,{"system.==wallet":{}})).toBe(false);
    expect(hooks.preUpdateActor(buyer,{"system.hp.value":5})).toBeUndefined();
  };
  loot.items.push(new Item({name:"Amber",system:{quantity:5}}));
  other.createEmbeddedDocuments.mockResolvedValueOnce([]);
  await expect(commit("trade",undefined,()=>split(loot,[buyer,other]))).rejects.toThrow("Uncertain");
  const receipt=await latest();
  expect(receipt.phase).toBe("applying");
  check();
  await expect(wallet(buyer)).rejects.toThrow("Pending");
  await expect(gear(buyer,existing.id)).rejects.toThrow("Pending");
  const controls={};
  const root={querySelector:()=>null,ownerDocument:{createElement:()=>({
    dataset:{},addEventListener(_,cb){controls[this.dataset.reborn]=cb}
  })},append(el){this.lastElementChild=el}};
  buyer.isOwner=true;
  game.items=[existing];
  const input=foundry.applications.api.DialogV2.input=vi.fn();
  ui.notifications.error=vi.fn();
  hooks.renderCreatureSheet({actor:buyer},{querySelector:()=>root});
  const report=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await controls.itemRules()}
  finally {report.mockRestore()}
  expect(input).not.toHaveBeenCalled();
  expect(ui.notifications.error).toHaveBeenCalledWith("Reborn.Lab.Pending");
  buyer.deleteEmbeddedDocuments.mockResolvedValueOnce([]);
  await expect(undo(receipt.id)).rejects.toThrow("Uncertain");
  expect((await latest()).phase).toBe("undoing");
  check();
  const remove=buyer.deleteEmbeddedDocuments.getMockImplementation();
  buyer.deleteEmbeddedDocuments.mockImplementationOnce(async(type,ids,options)=>{
    const item=buyer.items.get(ids[0]);
    item.parent=buyer;
    if (hooks.preDeleteItem(item,options)===false) return [];
    return remove(type,ids);
  });
  await undo(receipt.id);
  expect(hooks.preUpdateItem(existing,{name:"New"},{})).toBeUndefined();
  expect(hooks.preDeleteItem(existing,{})).toBeUndefined();
  expect(hooks.preUpdateActor(buyer,{"system.wallet.gp":100})).toBeUndefined();
  expect(buyer.items).toHaveLength(1);
});

it("compensates a vetoed split, resumes interrupted undo, and leaves no partial payout",async()=>{
  const {buyer,other,loot,Item,latest,balances}=fixture();
  loot.system.wallet={pp:0,gp:11,sp:2,cp:3};
  const gems=new Item({name:"Amber",system:{quantity:5}});
  loot.items.push(gems);
  const before=balances();
  other.createEmbeddedDocuments.mockResolvedValueOnce([]);
  await expect(commit("trade",undefined,()=>split(loot,[buyer,other]))).rejects.toThrow("Uncertain");
  expect((await latest()).phase).toBe("applying");
  expect(balances()[3]).toBe(1);
  expect(buyer.items[0].system.quantity).toBe(2);
  await expect(commit("trade",undefined,()=>split(loot,[buyer,other]))).rejects.toThrow("Pending");
  buyer.deleteEmbeddedDocuments.mockResolvedValueOnce([]);
  const action=(await latest()).id;
  await expect(undo(action)).rejects.toThrow("Uncertain");
  expect((await latest()).phase).toBe("undoing");
  await undo(action);
  expect(balances()).toEqual(before);
  expect(gems.system.quantity).toBe(5);
  expect(buyer.items).toHaveLength(0);
  expect(other.items).toHaveLength(0);
});

it("will not undo while external trade owns the books or overwrite later inventory changes",async()=>{
  const {shop,item,buyer,latest,flags,balances}=fixture();
  await commit("trade",undefined,()=>transfer(shop,buyer,item.id,1,1234));
  const e=await latest(),paid=balances();
  flags.externalTrade=true;
  await expect(undo(e.id)).rejects.toThrow("Blocked");
  flags.externalTrade=false;
  buyer.items[0].system.quantity=0;
  await expect(undo(e.id)).rejects.toThrow("Conflict");
  expect(balances()).toEqual(paid);
  expect((await latest()).phase).toBe("done");
});

it("does not mistake an unrelated matching value for an interrupted debit",async()=>{
  const {buyer,latest}=fixture();
  buyer.update.mockImplementationOnce(async data=>{buyer.system.wallet=copy(data["system.wallet"]);return undefined;});
  await expect(commit("trade",undefined,()=>({summary:"test",steps:[walletStep(buyer,-123)]}))).rejects.toThrow("Uncertain");
  await expect(undo((await latest()).id)).rejects.toThrow("Conflict");
  expect(total(buyer.system.wallet)).toBe(999877);
});

it.each([1,0])("R3-H1 refuses to close a rollback when the in-flight credit arrives at cursor %i",async cursor=>{
  const {buyer,other,balances,doc,latest}=fixture(),before=balances();
  const write=other.update.getMockImplementation(),persist=doc.update.getMockImplementation();
  let delayed;
  other.update.mockImplementationOnce(async data=>{delayed=data;throw Error("timeout");});
  await expect(commit("trade",undefined,()=>pay(buyer,other,1))).rejects.toThrow("timeout");
  const interrupted=await latest();
  expect(interrupted).toMatchObject({phase:"applying",cursor:1});
  doc.update.mockImplementation(async patch=>{
    const saved=await persist(patch),row=Object.values(patch)[0].at(-1);
    if (row.phase==="undoing" && row.cursor===cursor && delayed) {
      await write(delayed);
      delayed=undefined;
    }
    return saved;
  });
  await expect(undo(interrupted.id)).rejects.toThrow("Conflict");
  expect(balances().slice(0,2)).toEqual([before[0],before[1]+1]);
  expect(await latest()).toMatchObject({phase:"undoing",cursor:0,rollbackLimit:1});
  await expect(undo(interrupted.id)).rejects.toThrow("Conflict");
  await expect(commit("trade",undefined,()=>pay(buyer,other,1))).rejects.toThrow("Pending");
  expect(buyer.update).toHaveBeenCalledTimes(2);
});
it("recovers the marked write if the connection is lost before the cursor is advanced",async()=>{
  const {buyer,other,latest,balances,doc}=fixture();
  const before=balances();
  const persist=doc.update.getMockImplementation();
  doc.update.mockImplementationOnce(persist).mockResolvedValueOnce(undefined);
  await expect(commit("trade",undefined,()=>pay(buyer,other,1))).rejects.toThrow("Uncertain");
  expect((await latest()).cursor).toBe(0);
  expect(total(buyer.system.wallet)).toBe(before[0]-1);
  await undo((await latest()).id);
  expect(balances()).toEqual(before);
  await commit("trade",undefined,()=>pay(buyer,other,1));
  expect(balances().slice(0,2)).toEqual([before[0]-1,before[1]+1]);
  await undo((await latest()).id);
  expect(balances()).toEqual(before);
});

it("requires an exception when the only matching crafting feat is disabled",()=>{
  const {buyer,Item}=fixture();
  const feat=new Item({name:"Craft",type:"feat",system:{contentId:"craftArms",enabled:false}});
  buyer.items.push(feat);
  const design={name:"Armor",recipe:{...basic,base:35000},masterwork:true,start:0,reason:""};
  expect(estimate(buyer,design).q.exceptions).toEqual(["craftArms"]);
  expect(()=>schedule(buyer,design,id(75))).toThrow("Blocked");
  feat.system.enabled=true;
  expect(estimate(buyer,design).q.exceptions).toEqual([]);
});
it("keeps a catalog shield identifiable through sale, reservation, upgrade and ledger reversals",async()=>{
  const {buyer,shop,Item,latest}=fixture();
  const base=packItem(catalogById.get("shield-heavy-steel"));
  const stock=new Item({...base,system:{...base.system,price:17000,penalty:1}});
  shop.items.push(stock);
  const cash=total(buyer.system.wallet);
  await commit("trade",undefined,()=>transfer(shop,buyer,stock.id,1,17000));
  const sale=await latest();
  const bought=buyer.items.find(i=>i.system.contentId==="shield-heavy-steel");
  const design={name:"Shield +1",recipe:{...basic,kind:"shield",slot:"shield",base:17000},
    masterwork:true,original:bought.id,start:0,reason:"GM approval"};
  await commit("craft",undefined,()=>schedule(buyer,design,id(76)));
  const queued=await latest();
  expect(bought.system).toMatchObject({quantity:0,reserved:id(76)});
  await commit("craft",undefined,log=>progress(buyer,queued.job,log,"work",8,20));
  expect(bought.system).toMatchObject({contentId:"shield-heavy-steel",quantity:1,defense:3,penalty:1,price:117000});
  expect(total(buyer.system.wallet)).toBe(cash-67000);
  await undo((await latest()).id);
  await undo(queued.id);
  expect(bought.system).toMatchObject({quantity:1,defense:2,price:17000});
  await undo(sale.id);
  expect(buyer.items.get(bought.id)).toBeUndefined();
  expect(stock.system.quantity).toBe(1);
  expect(total(buyer.system.wallet)).toBe(cash);
});
it("does not let a registered supply or magic item serve as a mundane crafting base",()=>{
  const {buyer,Item}=fixture();
  for(const id of ["gear-backpack","magic-ring-of-protection-1","weapon-arrows","weapon-shuriken"]) {
    const stock=new Item(packItem(catalogById.get(id)));
    buyer.items.push(stock);
    expect(()=>estimate(buyer,{recipe:{...basic,kind:"weapon",slot:"hand",base:stock.system.price},
      masterwork:true,original:stock.id})).toThrow("Invalid");
  }
});
it("reserves a priced mundane base, excludes it from transfer, and restores it if work fails",async()=>{
  const {buyer,other,Item,latest}=fixture();
  const baseItem=new Item({name:"Blank",system:{price:35000,defense:4,weight:25,kind:"armor"}});
  buyer.items.push(baseItem);
  const design={name:"Finished",recipe:{...basic,base:35000},masterwork:true,original:baseItem.id,
    start:0,reason:"GM approval"};
  await commit("craft",undefined,()=>schedule(buyer,design,id(75)));
  const queued=await latest();
  expect(queued.job.quote.cost).toBe(50000);
  expect(()=>transfer(buyer,other,baseItem.id,1,0)).toThrow("Conflict");
  await commit("craft",undefined,log=>progress(buyer,queued.job,log,"work",8,2));
  expect((await latest()).job.state).toBe("failed");
  expect(baseItem.system).toMatchObject({quantity:1,reserved:"",price:35000,defense:4,weight:25});
  expect(total(buyer.system.wallet)).toBe(950000);
});

it("won't spend tomorrow's spell today or resume two active jobs for one crafter",()=>{
  const {buyer}=fixture();
  const design={name:"Scroll",recipe:{...basic,kind:"scroll",slot:"none",cl:1,enhancement:0,spell:"cure-light-wounds"},
    start:1,reason:"GM approval"};
  const entry={...schedule(buyer,design,id(73)),phase:"done"};
  expect(entry.job.quote.exceptions).not.toContain("spellReady");
  expect(()=>progress(buyer,entry.job,[entry],"work",2,20)).toThrow("Blocked");
  game.time.worldTime=86400;
  expect(()=>progress(buyer,entry.job,[entry],"work",2,20)).toThrow("NoSlots");
  const a={...entry,job:{...entry.job,hours:8,state:"paused"}};
  const b={...entry,job:{...entry.job,id:id(74),hours:8,state:"working"}};
  expect(()=>progress(buyer,a.job,[a,b],"resume")).toThrow("Blocked");
});

it("blocks a disabled spell before prepayment but returns a reserved stack after a later ban",async()=>{
  const {buyer,Item,flags,latest}=fixture();
  game.settings.settings=new Map([["pf1-reborn.governance",{}]]);
  flags.governance={disabledBooks:[],disabledPacks:[],bans:[{kind:"content",id:"cure-light-wounds",reason:""}]};
  const initial=copy(buyer.system.wallet);
  const scroll={name:"Scroll",recipe:{...basic,kind:"scroll",slot:"none",cl:1,enhancement:0,spell:"cure-light-wounds"},
    start:1,reason:"Craft prerequisite exception"};
  await expect(commit("craft",undefined,()=>schedule(buyer,scroll,id(73)))).rejects.toThrow("Blocked");
  expect(buyer.system.wallet).toEqual(initial);
  expect(await latest()).toBeUndefined();
  const material=new Item({name:"Supply",system:{quantity:5,contentId:"gear-backpack"}});
  const base=new Item({name:"Base",system:{quantity:1,kind:"armor",price:35000,contentId:"fixture-armor"}});
  buyer.items.push(material,base);
  const design={name:"Fixture",recipe:{...basic,base:35000},masterwork:true,start:0,original:base.id,
    material:{id:material.id,quantity:2},reason:"Fixture"};
  await commit("craft",undefined,()=>schedule(buyer,design,id(74)));
  expect(base.system.quantity).toBe(0);
  flags.governance.bans.push({kind:"content",id:"fixture-armor",reason:""});
  flags.governance.disabledBooks.push("crb");
  await commit("craft",undefined,log=>progress(buyer,jobs(log)[0],log,"cancel"));
  expect(material.system).toMatchObject({quantity:5,reserved:""});
  expect(base.system).toMatchObject({quantity:1,reserved:"",contentId:"fixture-armor"});
  expect(total(buyer.system.wallet)).toBe(total(initial));
});
it("tracks prepayment, locked material, work days, upgrade differential, cancellation and exact unwind",async()=>{
  const {buyer,Item,latest,flags}=fixture();
  const gem=new Item({name:"Dust",system:{quantity:5}});
  const armor=new Item({name:"A+1",system:{quantity:1,price:135000,product:{recipe:{...basic,base:35000},charges:0},
    kind:"armor",defense:5,weight:25,dexCap:3}});
  buyer.items.push(gem,armor);
  const design={name:"A+2",recipe:{...basic,cl:6,enhancement:2,base:35000},masterwork:true,original:armor.id,
    start:0,material:{id:gem.id,quantity:2},reason:"GM fixture"};
  const initial=copy(buyer.system.wallet);
  const work=async(op,hours=0,check)=>commit("craft",undefined,log=>progress(buyer,jobs(log)[0],log,op,hours,check));
  await commit("craft",undefined,()=>schedule(buyer,design,id(71)));
  expect(total(buyer.system.wallet)).toBe(850000);
  expect(armor.system).toMatchObject({reserved:id(71),quantity:0});
  expect(gem.system.quantity).toBe(3);
  await work("cancel");
  expect(total(buyer.system.wallet)).toBe(1000000);
  expect(gem.system.quantity).toBe(5);
  await undo((await latest()).id);
  await work("work",8);
  await work("pause");
  flags.crafting=false;
  await expect(work("resume")).rejects.toThrow("Blocked");
  flags.crafting=true;
  await work("resume");
  await expect(work("work",8)).rejects.toThrow("Blocked");
  await work("cancel");
  expect((await latest()).job.hours).toBe(8);
  expect(armor.system.quantity).toBe(1);
  expect(gem.system).toMatchObject({quantity:3,reserved:""});
  expect(total(buyer.system.wallet)).toBe(850000);
  await undo((await latest()).id);
  game.time.worldTime+=86400;await work("work",8);
  game.time.worldTime+=86400;await work("work",8,20);
  expect(armor.system).toMatchObject({quantity:1,defense:6,price:435000,weight:25,dexCap:3,reserved:""});
  expect((await latest()).job.state).toBe("complete");
  while(await latest()) await undo((await latest()).id);
  expect(buyer.system.wallet).toEqual(initial);
  expect(armor.system).toMatchObject({quantity:1,defense:5,price:135000,reserved:""});
  expect(gem.system).toMatchObject({quantity:5,reserved:""});
});

it("returns a failed enchantment's mundane base, not its consumed ingredients",async()=>{
  const {buyer}=fixture();
  const plan=schedule(buyer,{name:"A",recipe:{...basic,base:35000},properties:{defense:4,weight:25},masterwork:true,
    start:0,reason:"test"},id(44));
  const finish=progress(buyer,plan.job,[{...plan,phase:"done"}],"work",8,1);
  expect(finish.job.state).toBe("failed");
  expect(finish.steps[0].after.system).toMatchObject({price:35000,defense:4,weight:25});
  expect(finish.steps.some(s=>s.kind==="wallet")).toBe(false);
});

it("uses overall caster level for feats but the actual supplying class for consumables",()=>{
  const q={level:5,bookLevel:1,feats:["craftArms","craftWand"],masterwork:true,spellReady:true,eligibleTarget:true};
  expect(quote({...basic,cl:10,equivalent:1},q)).toMatchObject({exceptions:[],dc:15});
  const r={...basic,kind:"wand",slot:"none",cl:1,enhancement:0,spell:"cure-light-wounds"};
  expect(quote(r,q).exceptions).toEqual([]);
  expect(quote({...r,cl:2},q).exceptions).toEqual(["casterLevel"]);
  expect(()=>quote({...basic,fixed:1},q)).toThrow("fraction");
});
