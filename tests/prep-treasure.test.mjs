import { afterEach, expect, it, vi } from "vitest";
import { catalogById, packItem } from "../src/content/catalog";
import { price, total } from "../src/economy/pricing";
import { split } from "../src/economy/trade";
import { decision, emptyPolicy } from "../src/governance/policy";
import { corePack } from "../src/governance/sources";
import { kinds } from "../src/prep/model";
import { treasure } from "../src/prep/treasure";
import { device } from "../src/spells/consumable";

afterEach(()=>vi.unstubAllGlobals());
const first=()=>0,last=()=>0.999999;
const permitted=(...ids)=>id=>ids.includes(id);
const cost=items=>items.reduce((sum,{system:s})=>sum+s.price*s.quantity,0);
const checkPolicy=patch=>{
  const check=decision({...emptyPolicy(),...patch});
  return id=>check({contentId:id}).availability==="allowed";
};

it.each([[0,0],[0.019,1],[1.15,115],[1234.56,123456],[1000000,100000000]])(
  "accounts for every copper of %s gp without overspending on stock",(gp,budget)=>{
    const loot=treasure(gp,kinds,()=>true,last);
    expect(loot.total).toBe(budget);
    expect(cost(loot.items)+total(loot.wallet)).toBe(budget);
    expect(loot.items.length).toBeLessThanOrEqual(10);
    expect(loot.items.reduce((sum,i)=>sum+i.system.quantity,0)).toBeLessThanOrEqual(30);
    for (const {system:s} of loot.items) expect(Number.isInteger(s.quantity) && s.quantity>=1 && s.quantity<=6).toBe(true);
  });

it("reserves enough for every affordable category and does not convert an unspent balance to coins",()=>{
  const allow=permitted("gear-backpack","guidance");
  const wanted=["gems","gear","consumables"];
  const loot=treasure(24.50,wanted,allow,last);
  expect(loot.items.map(i=>i.system.price).sort((a,b)=>a-b)).toEqual([200,1000,1250]);
  expect(loot.items.find(i=>i.system.price===1000).system).toMatchObject({sourceBook:{id:"crb"},sourcePack:corePack});
  expect(loot.total).toBe(2450);
  expect(total(loot.wallet)).toBe(0);
  const limited=treasure(2.03,["gear","magic"],allow,last);
  expect(limited.total).toBe(200);
  expect(cost(limited.items)).toBe(200);
  expect(total(limited.wallet)).toBe(0);
  expect(treasure(1.99,["gear","gems","magic"],allow,last).items).toEqual([]);
});

it.each([
  {disabledBooks:["crb"]},
  {disabledPacks:[corePack]},
  {bans:[{kind:"book",id:"crb",reason:""}]},
  {bans:[{kind:"pack",id:corePack,reason:""}]}
])("does not bypass P10 with an unregistered gemstone or spell device: %j",policy=>{
  const on=checkPolicy(policy);
  const loot=treasure(2099.07,kinds,on,last);
  expect(loot.items).toEqual([]);
  expect(total(loot.wallet)).toBe(209907);
});

it("checks device spell IDs and catalog bans independently while retaining legitimate alternatives",()=>{
  const allowed=checkPolicy({bans:["guidance","gear-backpack"].map(id=>({kind:"content",id,reason:""}))});
  const loot=treasure(55,["gear","consumables"],allowed,first);
  expect(loot.items.every(({system:s})=>s.contentId!=="gear-backpack" &&
    s.product?.recipe.spell!=="guidance")).toBe(true);
  expect(loot.items.some(i=>i.system.product)).toBe(true);
  const cheap=treasure(2,["consumables"],permitted("supply-sunrod"),last);
  expect(cheap.items).toHaveLength(1);
  expect(cheap.items[0].system).toMatchObject({contentId:"supply-sunrod",price:200,quantity:1});
  expect(treasure(99,["gems","consumables"],()=>false,first).items).toEqual([]);
});

it.each([
  ["gear","armor-chain-shirt"],["gear","weapon-arrows"],
  ["curios","supply-signal-whistle"],["magic","magic-cloak-of-resistance-1"]
])("keeps the approved market price and gear fields for %s / %s",(kind,id)=>{
  const template=packItem(catalogById.get(id));
  const {items}=treasure(template.system.price/100,[kind],permitted(id),last);
  expect(items).toEqual([{type:"gear",name:template.name,system:{...template.system,reserved:""}}]);
});

it.each([["guidance",25,"scroll"],["shield-of-faith",100,"potion"]])(
  "generates usable %s devices that P4 can split without changing their recipes",(spell,gp,kind)=>{
    const result=treasure(gp+0.07,["consumables","coins"],permitted(spell),first);
    const actorId=n=>String(n).padStart(16,"0");
    const gm={isGM:true};
    vi.stubGlobal("game",{user:gm,scenes:[],combats:[],i18n:{localize:k=>k}});
    let id=10;
    vi.stubGlobal("foundry",{utils:{randomID:()=>actorId(id++)}});
    const items=result.items.map((row,i)=>({...row,id:actorId(i+1),img:"item.svg",_stats:{},
      toObject:()=>structuredClone(row),getFlag:()=>null}));
    items.get=id=>items.find(row=>row.id===id);
    expect(items).toHaveLength(1);
    const item=items[0],source=item.system.product;
    expect(item.system.quantity).toBe(2);
    expect(price(source.recipe)).toMatchObject({market:item.system.price,charges:source.charges});
    expect(device(item)).toMatchObject({spell:{id:spell},left:2,use:{kind,charges:1}});
    const loot={id:actorId(4),name:"Loot",type:"npc",system:{venue:"loot",wallet:result.wallet},
      prototypeToken:{hidden:false},testUserPermission:()=>true,items};
    const players=[5,6].map(n=>({id:actorId(n),name:`PC ${n}`,type:"character",system:{wallet:{pp:0,gp:0,sp:0,cp:0}}}));
    const {steps}=split(loot,players);
    expect(steps.filter(s=>s.kind==="wallet").map(s=>total(s.after))).toEqual([1,3,3]);
    expect(steps.filter(s=>s.kind==="item").map(s=>s.after.system.quantity)).toEqual([0,1,1]);
    expect(steps.filter(s=>s.kind==="item" && s.before===null).map(s=>s.after.system.product)).toEqual([source,source]);
    const native=split({...loot,type:"loot"},players).steps;
    expect(native.filter(s=>s.kind==="wallet").map(s=>total(s.after))).toEqual([1,3,3]);
    expect(native.filter(s=>s.kind==="item").map(s=>s.after.system.quantity)).toEqual([0,1,1]);
    expect(()=>split({...loot,type:"loot",system:{...loot.system,venue:"market"}},players)).toThrow("Invalid");
    item.system.identified=false;
    expect(split({...loot,type:"loot"},players).steps.every(s=>s.kind==="wallet")).toBe(true);
    expect(item.system.quantity).toBe(2);
  });

it("uses the Chinese labels without mutating templates or previously generated recipes",()=>{
  vi.stubGlobal("game",{i18n:{lang:"cn"}});
  const allow=permitted("gear-backpack","guidance");
  const result=treasure(25,["gear","consumables","gems"],allow,first);
  expect(result.items.map(i=>i.name)).toEqual([
    catalogById.get("gear-backpack").cn.name,"抛光玉片",`卷轴：${catalogById.get("guidance").cn.name}`
  ]);
  result.items.at(-1).system.product.recipe.cl=20;
  expect(treasure(25,["consumables"],allow,first).items[0].system.product.recipe.cl).toBe(1);
});
