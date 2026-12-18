import { afterEach, expect, it, vi } from "vitest";
import { emptyPolicy } from "../src/governance/policy";
import { ledger, sold, undo } from "../src/economy/ledger";
import { openShop } from "../src/economy/shop/browser";
import { preset } from "../src/economy/shop/config";
import { approveMarket, quoteVirtualShop, request } from "../src/economy/shop/orders";
import { pendingMarket } from "../src/economy/shop/pending";
import { teamListings, teamQuote } from "../src/economy/shop/team";

const scope="pf1-reborn",bag="gear-backpack",id=n=>String(n).padStart(16,"0");
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

function fixture() {
  let seq=100,log=[];
  const randomID=()=>id(seq++), gm={id:id(1),isGM:true,active:true,name:"GM"},
    pc={id:id(2),isGM:false,active:true,name:"PC"}, other={id:id(3),isGM:false,active:true,name:"Other"};
  const users=new Map([gm,pc,other].map(u=>[u.id,u]));
  const settings={economy:true,externalTrade:false,labGM:gm.id,governance:emptyPolicy()};
  const config=preset("smallTown",randomID()),messages=new Map(),actors=new Map();
  const journal={getFlag:()=>structuredClone(log),async update(patch) {log=structuredClone(patch[`flags.${scope}.economyV1`]);return this;}};
  const packs=new Map([
    ["world.rebornledger",{documentName:"JournalEntry",metadata:{packageType:"world"},locked:false,
      ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},testUserPermission:u=>u.isGM,getDocument:async()=>journal}],
    [`${scope}.content`,{visible:true,documentName:"Item",testUserPermission:()=>true}],
    [`${scope}.spells`,{visible:true,documentName:"Item",testUserPermission:()=>true}]
  ]);
  class Item {
    constructor({type="gear",name,system,img="icons/svg/item-bag.svg",_id=randomID(),flags}) {
      Object.assign(this,{id:_id,type,name,system:{quantity:1,reserved:"",carried:true,equipped:false,...system},
        img,visible:true,flags:flags?.[scope]??{},_stats:{modifiedTime:1}});
    }
    testUserPermission(){return this.visible;}
    getFlag(_,key){return this.flags[key];}
    toObject(){return {system:structuredClone(this.system)};}
  }
  const addActor=(n,type,venue)=>{
    const a={id:id(n),type,name:`Actor ${n}`,visible:true,items:new Map(),flags:{},
      system:{venue,wallet:{pp:0,gp:100,sp:0,cp:0}},testUserPermission:()=>true,
      getFlag(_,k){return k.split(".").reduce((o,p)=>o?.[p],this.flags);},
      async update(patch){
        if (patch["system.wallet"]) this.system.wallet=patch["system.wallet"];
        this.flags.financeStep=patch[`flags.${scope}.financeStep`];
        return this;
      },
      async deleteEmbeddedDocuments(_,ids){return ids.map(id=>{const i=this.items.get(id);this.items.delete(id);return i;});},
      async createEmbeddedDocuments(_,rows){return rows.map(data=>{const i=new Item(data);i.parent=this;this.items.set(i.id,i);return i;});}};
    actors.set(a.id,a);
    return a;
  };
  const shop=addActor(4,"npc","market"),buyer=addActor(5,"character","none"),vault=addActor(6,"loot","loot");
  shop.flags.virtualShop=config;
  const confirm=vi.fn(async()=>true);
  vi.stubGlobal("game",{user:gm,users,settings:{get:(_,key)=>settings[key],settings:new Map([[`${scope}.governance`,{}]])},
    actors,messages,packs,modules:new Map(),items:[],combats:[],scenes:[],time:{worldTime:0},socket:{connected:true},
    i18n:{lang:"en",localize:k=>k}});
  const chat=vi.fn(async data=>{
    const m={id:randomID(),author:game.user,whisper:data.whisper,flags:data.flags,content:data.content,isContentVisible:true,
      getFlag(_,key){return this.flags[scope]?.[key];}};
    game.messages.set(m.id,m);
    return m;
  });
  vi.stubGlobal("foundry",{utils:{randomID,escapeHTML:s=>s},documents:{Item,ChatMessage:{create:chat}},
    applications:{api:{DialogV2:{confirm}}}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn(),info:vi.fn()}});
  const intent={shop:shop.id,buyer:buyer.id,key:bag,action:"buy",quantity:1};
  const send=async (user=pc,quantity=1)=>{
    game.user=user;
    try {
      const raw={...intent,quantity};
      const number=await request(raw,await quoteVirtualShop(raw));
      return {number,message:[...messages.values()].at(-1)};
    } finally { game.user=gm; }
  };
  return {gm,pc,other,shop,buyer,vault,config,settings,confirm,send,chat,Item};
}

it("looks up reloaded private order numbers without reusing another author's message or a spoofed receipt",async()=>{
  const {gm,pc,other,shop,buyer,confirm,send,chat}=fixture();
  const first=await send(),foreign=await send(other,3),repeat=await send(pc,2);
  expect(first.number).toMatch(/^#[A-F0-9]{8}$/);
  expect(repeat.number).not.toBe(first.number);
  const prompt=confirm.mock.lastCall[0].content;
  expect(prompt).toContain(first.number);
  expect(prompt).not.toContain(foreign.number);
  // The lookup uses rehydrated documents, not the objects originally returned by create().
  game.messages=new Map([...game.messages].map(([key,message])=>[key,{...message}]));
  game.user=pc;
  await chat({whisper:[pc.id,gm.id],flags:{[scope]:{marketReceipt:first.message.id}}});
  expect((await pendingMarket(shop.id,buyer.id,first.number.toLowerCase())).map(x=>x.status)).toEqual(["pending"]);
  expect(await pendingMarket(shop.id,buyer.id,foreign.number)).toEqual([]);
  game.user=gm;
  await expect(approveMarket(first.message)).rejects.toThrow("Unavailable");
  await approveMarket(game.messages.get(first.message.id));
  expect(chat.mock.lastCall[0].whisper).toEqual([pc.id,gm.id]);
  expect(chat.mock.lastCall[0].flags[scope].marketReceipt).toBe(first.message.id);
  expect([...buyer.items.values()].map(i=>i.system.quantity)).toEqual([1]);
  game.user=pc;
  expect((await pendingMarket(shop.id,buyer.id,first.number)).map(x=>x.status)).toEqual(["settled"]);
  expect((await pendingMarket(shop.id,buyer.id)).map(x=>x.number)).toEqual([repeat.number]);
});

it("R3-M1 closes a player's standing order when the wallet changes before dispatch",async()=>{
  const {pc,shop,buyer,send}=fixture(),{message,number}=await send();
  const doc=await game.packs.get("world.rebornledger").getDocument(),save=doc.update.bind(doc);
  vi.spyOn(doc,"update").mockImplementationOnce(async patch=>{
    const saved=await save(patch);
    buyer.system.wallet.gp--;
    return saved;
  });
  await expect(approveMarket(message)).rejects.toThrow("Conflict");
  expect(buyer.items.size).toBe(0);
  expect(buyer.system.wallet.gp).toBe(99);
  expect((await ledger()).at(-1)).toMatchObject({phase:"undone",cursor:0,reversalSent:true});
  game.user=pc;
  expect((await pendingMarket(shop.id,buyer.id,number))[0].status).toBe("closed");
  expect([...game.messages.values()].filter(m=>m.getFlag(scope,"marketReversed"))).toHaveLength(1);
});
it("closes a standing order on both clients after reversal despite the original settlement receipt",async()=>{
  const {pc,shop,buyer,send}=fixture(),{message,number}=await send();
  await approveMarket(message);
  await undo((await ledger()).at(-1).id);
  const lookup=async()=>(await pendingMarket(shop.id,buyer.id,number))[0]?.status;
  const gm=await lookup();game.user=pc;
  expect([gm,await lookup()]).toEqual(["closed","closed"]);
  expect(await pendingMarket(shop.id,buyer.id)).toEqual([]);
});
it.each([false,true])("repairs failed private reversal delivery on GM lookup without sending duplicates, lost ack=%s",async landed=>{
  const {pc,shop,buyer,send,chat}=fixture(),{message,number}=await send();
  await approveMarket(message);
  const create=chat.getMockImplementation();
  chat.mockImplementationOnce(async data=>{if(landed)await create(data);throw Error("Delivery failed");});
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  await undo((await ledger()).at(-1).id);
  expect((await ledger()).at(-1).phase).toBe("undone");
  await pendingMarket(shop.id,buyer.id,number);
  await pendingMarket(shop.id,buyer.id,number);
  expect([...game.messages.values()].filter(m=>m.getFlag(scope,"marketReversed"))).toHaveLength(1);
  game.user=pc;
  expect((await pendingMarket(shop.id,buyer.id,number))[0].status).toBe("closed");
  warn.mockRestore();
});
it.each([false,true])("keeps a delivered refund terminal when saving its notification marker fails, landed=%s",async landed=>{
  const {shop,buyer,send}=fixture(),{message,number}=await send();
  await approveMarket(message);
  const pack=game.packs.get("world.rebornledger"),doc=await pack.getDocument(),update=doc.update.bind(doc);
  pack.getDocuments=async()=>[doc];pack.set=vi.fn();
  let failed=false;
  doc.update=async patch=>{
    if(!failed && patch[`flags.${scope}.economyV1`].at(-1).reversalSent){
      failed=true;if(landed)await update(patch);throw Error("Receipt marker failed");
    }
    return update(patch);
  };
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const entry=(await ledger()).at(-1);
  await expect(undo(entry.id)).resolves.toBeUndefined();
  expect(failed).toBe(true);
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringMatching(/delivered/i));
  expect((await pendingMarket(shop.id,buyer.id,number))[0].status).toBe("closed");
  expect((await ledger()).at(-1)).toMatchObject({phase:"undone",reversalSent:true});
  expect([...game.messages.values()].filter(m=>m.getFlag(scope,"marketReversed"))).toHaveLength(1);
});
it("keeps a cross-GM reversal closed after another handoff and reload",async()=>{
  const {pc,gm,settings,shop,buyer,send}=fixture();
  game.settings.set=async(_,k,v)=>{settings[k]=structuredClone(v)};
  const {message,number}=await send();
  await approveMarket(message);
  const next={...gm,id:id(90)};
  game.users.set(next.id,next);
  game.user=next;settings.labGM=next.id;
  await undo((await ledger()).at(-1).id);
  settings.labGM=gm.id;game.user=pc;
  game.messages=new Map([...game.messages].map(([k,m])=>[k,{...m}]));
  expect((await pendingMarket(shop.id,buyer.id,number))[0].status).toBe("closed");
});
it("does not settle two overlapping GM confirmations without re-review",async()=>{
  const {buyer,send,confirm}=fixture();
  const a=await send(),b=await send();
  const release=[];
  confirm.mockImplementation(()=>new Promise(resolve=>release.push(resolve)));
  const approveA=approveMarket(a.message);
  await vi.waitFor(()=>expect(release).toHaveLength(1));
  const approveB=approveMarket(b.message);
  const approvals=Promise.allSettled([approveA,approveB]);
  await vi.waitFor(()=>expect(release).toHaveLength(2));
  expect(confirm.mock.calls.at(-2)[0].content).toContain(b.number);
  expect(confirm.mock.lastCall[0].content).toContain(a.number);
  release[0](true);
  await approveA;
  release[1](true);
  expect((await approvals).map(result=>result.status)).toEqual(["fulfilled","rejected"]);
  expect(buyer.items.size).toBe(1);
  const [entry]=await ledger();
  const next=entry.request===a.message.id?b.message:a.message;
  confirm.mockResolvedValue(true);
  await approveMarket(next);
  expect(buyer.items.size).toBe(2);
});

it("does not apply an approval if a same-item order arrives while its confirmation is open",async()=>{
  const {buyer,send,confirm,config,shop}=fixture();
  const first=await send();
  let release;
  confirm.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  const approval=approveMarket(first.message);
  const result=expect(approval).rejects.toThrow("Conflict");
  await vi.waitFor(()=>expect(release).toBeTypeOf("function"));
  const late=await send();
  release(true);
  await result;
  expect(buyer.items.size).toBe(0);
  expect((await pendingMarket(shop.id,buyer.id)).map(o=>o.number)).toEqual([first.number,late.number]);
  config.version++;
  expect((await pendingMarket(shop.id,buyer.id,late.number)).map(o=>o.status)).toEqual(["expired"]);
});

it("quotes aggregated stock and buyback without writes, rechecking live limits, visibility and P10",async()=>{
  const {shop,buyer,vault,gm,pc,config,settings,Item}=fixture();
  config.specialStock=[{key:bag,quantity:3}];
  const item=new Item({name:"Ring",system:{price:100,quantity:3}});
  item.parent=vault;vault.items.set(item.id,item);
  const sales=[{actor:vault.id,item:item.id,quantity:1},{actor:vault.id,item:item.id,quantity:1}];
  const buys=[{actor:buyer.id,key:bag,quantity:2},{actor:vault.id,key:bag,quantity:1}];
  game.user=pc;
  expect((await teamListings(shop.id,pc)).find(r=>r.key===bag)?.remaining).toBe(3);
  const quote=teamQuote(shop.id,sales,buys,pc);
  expect([quote.cost,quote.income]).toEqual([600,100]);
  expect(quote.steps.map(s=>s.kind)).toEqual(["item","stock","item","item"]);
  expect(quote.steps.find(s=>s.kind==="stock")).toMatchObject({before:0,after:3});
  expect(quote.steps[0].after.system.quantity).toBe(1);
  expect(teamQuote(shop.id,[{...sales[0],quantity:2}],[...buys].reverse(),pc).revision).toBe(quote.revision);
  expect(item.system.quantity).toBe(3);
  expect(sold(shop,bag)).toBe(0);
  expect(buyer.items.size).toBe(0);
  expect(()=>teamQuote(shop.id,sales,[...buys,buys[1]],pc)).toThrow("Blocked");
  config.purchaseLimit=99;
  expect(()=>teamQuote(shop.id,sales,[],pc)).toThrow("Blocked");
  config.purchaseLimit=100;
  item.system.identified=false;
  expect(()=>teamQuote(shop.id,sales,[],pc)).toThrow("Blocked");
  expect(()=>teamQuote(shop.id,[],buys,gm)).toThrow("Unavailable");
  vault.system.secret=true;
  expect(()=>teamQuote(shop.id,[],buys,pc)).toThrow("Unavailable");
  vault.system.secret=false;
  settings.governance.bans=[{kind:"content",id:bag,reason:"House ruling"}];
  expect(()=>teamQuote(shop.id,[],buys,pc)).toThrow("Blocked");
  expect((await teamListings(shop.id,pc)).some(r=>r.key===bag)).toBe(false);
  settings.externalTrade=true;
  expect(()=>teamQuote(shop.id,[],buys,pc)).toThrow("Blocked");
});

it("remembers each tab's filters after reopening the same shop in this session",async()=>{
  const {shop,buyer,pc}=fixture();
  game.user=pc;
  const node=()=>({dataset:{},children:[],events:{},value:"",
    ownerDocument:{createElement:node},append(...children){this.children.push(...children);},
    replaceChildren(...children){this.children=children;},setAttribute(){},addEventListener(key,fn){this.events[key]=fn;}});
  let root,close;
  foundry.applications.api.DialogV2=class {
    element={querySelector:()=>root};
    addEventListener(_,fn){close=fn;}
    async render(){}
  };
  vi.stubGlobal("window",{innerWidth:1000});
  vi.stubGlobal("Hooks",{on:vi.fn(),off:vi.fn()});
  const find=(tree,attr,value="")=>tree.dataset[attr]===value?tree:tree.children.map(n=>find(n,attr,value)).find(Boolean);
  const open=async()=>{root=node();await openShop(shop.id,buyer.id);};
  const set=(attr,value,event)=>{const control=find(root,attr);control.value=value;control.events[event]();};
  await open();
  set("shopSearch","backpack","input");
  set("shopCategory","supply","change");
  set("shopMaxPrice","3.00","input");
  find(root,"shopTab","sell").events.click();
  set("shopSearch","gems","input");
  close();
  await open();
  try {
    expect(find(root,"shopSearch").value).toBe("gems");
    find(root,"shopTab","buy").events.click();
    expect(find(root,"shopSearch").value).toBe("backpack");
    expect(find(root,"shopCategory").value).toBe("supply");
    expect(find(root,"shopMaxPrice").value).toBe("3.00");
  } finally {close();}
});
