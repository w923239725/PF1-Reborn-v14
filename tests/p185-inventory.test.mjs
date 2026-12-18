import {afterEach,expect,it,vi} from "vitest";
import {load} from "../src/character/rules";
import {carriedInventory} from "../src/quarter/load";
import {armorFailure,inventoryWidgets} from "../src/sheet/inventory";
import {convertCoins} from "../src/sheet/inventory-actions";

afterEach(()=>vi.unstubAllGlobals());

function fixture(gm=true) {
  const viewer={id:"viewer",isGM:gm,active:true,role:gm?4:1};
  const settings={economy:true,loadMode:"light",labGM:viewer.id};
  const items=[];
  items.get=id=>items.find(i=>i.id===id);
  const flags={};
  const actor={id:"pc",type:"character",name:"Bard",isOwner:true,visible:true,items,testUserPermission:()=>true,
    system:{wallet:{pp:0,gp:0,sp:0,cp:50},npcScores:{str:10}},
    toObject(){return {system:this.system};},
    getFlag:(_,key)=>flags[key],
    async update(data) {
      if (data["system.wallet"]) this.system.wallet=data["system.wallet"];
      if (data["flags.pf1-reborn.personalPacking"]) flags.personalPacking=data["flags.pf1-reborn.personalPacking"];
      return this;
    },
    async updateEmbeddedDocuments(type,rows) {
      expect(type).toBe("Item");
      return Promise.all(rows.map(r=>items.get(r._id).update(r)));
    }};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{user:viewer,users:new Map([[viewer.id,viewer]]),i18n:{lang:"en"},combats:[],scenes:[],
    actors:new Map([[actor.id,actor]]),settings:{get:(_,key)=>settings[key]},socket:{connected:true}});
  function add(id,contentId,system={}) {
    const item={id,type:"gear",name:id,parent:actor,isOwner:true,visible:true,img:`${id}.svg`,
      _stats:{modifiedTime:1},testUserPermission:()=>true,getFlag:()=>undefined,
      system:{contentId,kind:"gear",price:100,quantity:1,weight:2,carried:true,equipped:false,...system},
      async update(data) {
        for (const [k,v] of Object.entries(data)) if (k.startsWith("system.")) this.system[k.slice(7)]=v;
        this._stats.modifiedTime++;
        return this;
      }};
    items.push(item);
    return item;
  }
  const ctx={actor,viewer,gm,editable:true,mode:"free",items,say:(_,en)=>en,verify:vi.fn(),refresh:vi.fn(),browse:vi.fn()};
  const widgets=()=>inventoryWidgets(ctx);
  const bag=()=>widgets()["inventory-grouped"];
  const group=id=>bag().groups.find(g=>g.id===id);
  const enc=()=>load(10,{index:4},carriedInventory(actor));
  return {ctx,actor,flags,settings,add,widgets,bag,group,enc};
}

it("edits only the requested denomination, rejects stale, out-of-range and unauthorized writes, and converts without loss",async()=>{
  const {actor,widgets,settings}=fixture();
  const fields=widgets().wealth.fields;
  await fields.cp.run("+50");
  expect(actor.system.wallet).toEqual({pp:0,gp:0,sp:0,cp:100});
  await expect(fields.gp.run("4")).rejects.toMatchObject({code:"Conflict"});
  await expect(widgets().wealth.fields.cp.run("-101")).rejects.toMatchObject({code:"InvalidNumber"});
  await widgets().wealth.fields.gp.run("9");
  expect(convertCoins(actor.system.wallet,"cp")).toEqual({pp:1,gp:0,sp:0,cp:0});
  expect(actor.system.wallet.cp).toBe(100);
  const run=widgets().wealth.fields.cp.run;
  settings.labGM="other";
  await expect(run("1")).rejects.toMatchObject({code:"Unavailable"});
  expect(actor.system.wallet.cp).toBe(100);
});

it.each(["token","pack"])("R1-M4 lets a %s sheet inspect readable items but not appraise or change them",async origin=>{
  const {actor,group,add}=fixture(false);
  game.actors=new Map([[actor.id,{...actor}]]);
  if (origin==="token") actor.isToken=true;else actor.pack="test.actors";
  const item=add("rope","");
  item.sheet={render:vi.fn()};
  add("seal","",{identified:false,seal:"Seal000000000001",unidentifiedName:"Parcel"});
  const row=id=>group("loot").rows.find(r=>r.id===id);
  expect.soft(group("loot").rows.find(r=>r.id.startsWith("masked-")).cells.identified.run).toBeUndefined();
  const open=row("rope").cells.name.run;
  await open();
  expect(item.sheet.render).toHaveBeenCalledOnce();
  item.visible=false;
  await expect(open()).rejects.toThrow("Conflict");
  expect(item.sheet.render).toHaveBeenCalledOnce();
});
it("does not leak a sealed loot stack via category, cells, totals, progress, search or container choices",()=>{
  const {actor,add,widgets,group,bag}=fixture(false);
  actor.type="loot";
  actor.system.venue="loot";
  add("pack","gear-backpack");
  add("treasure","magic-cloak-of-resistance-1",{identified:false,unidentifiedName:"Wrapped parcel",
    seal:"SECRET",price:987654321,quantity:739,weight:9876,product:{recipe:{kind:"wand"},charges:41}});
  const first=widgets();
  expect(first["inventory-grouped"].groups).toHaveLength(6);
  const row=group("loot").rows[0];
  expect(row.cells.name.text).toBe("Wrapped parcel");
  expect(Object.keys(row.cells).sort()).toEqual(["identified","name"]);
  expect(first.wealth.fields.cp.run).toBeUndefined();
  expect(first.encumbrance.fields.weight.text).toBe("—");
  expect(first.encumbrance.fields.assets.text).toBe("1.50 gp + ?");
  expect(JSON.stringify(first)).not.toMatch(/SECRET|739|9876|treasure.svg|cloak|shoulders|wand/);
  bag().fields.search.run("cloak");
  expect(group("loot").rows).toEqual([]);
});

it("persists nested contents, drops and retrieves the real carried items, and rejects a changed packing map",async()=>{
  const {group,bag,add,flags,enc,widgets}=fixture();
  const outer=add("pack","gear-backpack");
  const inner=add("sack","supply-sack");
  const blade=add("blade","weapon-longsword",{weight:40});
  await group("weapons").rows[0].cells.container.run(inner.id);
  await group("containers").rows.find(row=>row.id===inner.id).cells.container.run(outer.id);
  expect(group("containers").rows[0].children[0].children[0].id).toBe(blade.id);
  expect(group("weapons").rows).toEqual([]);
  expect(enc()).toMatchObject({weight:45,category:"medium"});
  expect(widgets().encumbrance.fields.light.progress.max).toBe(33);
  expect(widgets().encumbrance.fields.drag.text).toBe("500 lb");
  await bag().fields.drop.run();
  expect([outer,inner,blade].every(i=>!i.system.carried)).toBe(true);
  expect(enc()).toMatchObject({weight:1,category:"light"});
  await bag().fields.recover.run();
  expect(enc().weight).toBe(45);
  const stale=bag().fields.drop;
  flags.personalPacking="[]";
  await expect(stale.run()).rejects.toMatchObject({code:"Conflict"});
  expect(enc().weight).toBe(45);
});

it("only exempts valid dimensional contents, failing closed for overloads, cycles, reservations and missing parents",async()=>{
  const {group,add,flags,enc}=fixture();
  add("bag","magic-bag-of-holding-type-i",{weight:15});
  const cargo=add("cargo","supply-sack",{weight:250});
  await group("containers").rows.find(r=>r.id==="cargo").cells.container.run("bag");
  expect(enc().weight).toBe(16);
  cargo.system.weight=251;
  expect(enc().weight).toBe(267);
  cargo.system.weight=20;
  cargo.system.reserved="order";
  expect(enc().weight).toBe(36);
  cargo.system.reserved="";
  for (const broken of ['[["cargo","bag"],["bag","cargo"]]','[["cargo","missing"]]','not JSON']) {
    flags.personalPacking=broken;
    expect(enc().weight).toBe(36);
  }
});

it("allows packing an unrelated bag while a dimensional bag is overloaded; loot does not use personal links",async()=>{
  const {add,group,flags,actor}=fixture();
  add("magic","magic-bag-of-holding-type-i");
  add("stone","",{weight:251});
  add("bag","gear-backpack");
  add("rope","");
  flags.personalPacking=JSON.stringify([["stone","magic"]]);
  const move=group("loot").rows.find(r=>r.id==="rope").cells.container.run;
  await expect(move("magic")).rejects.toMatchObject({code:"Blocked"});
  await move("bag");
  expect(JSON.parse(flags.personalPacking)).toContainEqual(["rope","bag"]);
  actor.type="loot";actor.system.venue="loot";
  expect(group("loot").rows.map(r=>r.id).sort()).toEqual(["rope","stone"]);
  expect(group("loot").rows[0].cells.container).toBeUndefined();
  expect(group("containers").rows[0].cells.weight.detail).toBeUndefined();
});

it("applies wear guards, uses registered ASF only, and never offers stacking charged or reserved equipment",async()=>{
  const {ctx,add,group}=fixture();
  const suit=add("suit","armor-chain-shirt",{kind:"armor"});
  add("shield","shield-heavy-steel",{kind:"shield"});
  expect(armorFailure(ctx)).toBe(0);
  await group("armor").rows[0].cells.equipped.run();
  await group("armor").rows[1].cells.equipped.run();
  expect(armorFailure(ctx)).toBe(35);
  expect(group("armor").rows[0].cells.carried.run).toBeUndefined();
  suit.system.contentId="";
  expect(armorFailure(ctx)).toBeNull();
  const stack=add("tools","",{quantity:3});
  await group("loot").rows[0].cells.less.run();
  expect(stack.system.quantity).toBe(2);
  stack.system.reserved="craft";
  expect(group("loot").rows[0].cells.more).toBeUndefined();
  add("wand","",{carried:false,product:{recipe:{kind:"wand"},charges:12}});
  const wand=group("consumables").rows[0].cells;
  expect(wand.charges.text).toBe("12 / 50");
  expect(wand.more).toBeUndefined();
  expect(wand.quantity.run).toBeUndefined();
});
