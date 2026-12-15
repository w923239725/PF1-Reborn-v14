import { afterEach, expect, it, vi } from "vitest";
import { parseBlock } from "../src/sbc/parser";
import { accept, convert, identity, options } from "../src/sbc/conversion";
import { wizard } from "../src/sbc/panel";
import { allSpells, byId } from "../src/spells/catalog";

const en=`Copper Finch CR 2
N Small magical beast
Init +6; Senses low-light vision
DEFENSE
AC 18, touch 13, flat-footed 15 (+2 Dex, +4 natural, +1 size)
hp 19 (3d10+3)
Fort +4, Ref +5, Will +1
OFFENSE
Speed 30 ft.
Melee bite +5 (1d6+1)
Wizard Spells Prepared (CL 3rd)
1st—mage armor, magic missile
STATISTICS
Str 12, Dex 14, Con 12, Int 10, Wis 10, Cha 8
Base Atk +3; CMB +3; CMD 15`;
const cn=`雾溪灵猫 挑战等级 2
中立 小型 魔法兽
先攻：＋２；感官 低光视觉
防御
防御等级 17，接触 13，措手不及 15（敏捷＋2，天生＋4，体型＋1）
生命值 19（3d10＋3）
强韧 ＋4，反射 ＋5，意志 ＋1
进攻
速度 30 尺
近战 爪抓 ＋5（1d6＋1）
法术列表（施法者等级 3）
一环—魔法飞弹、手绘星图
属性
力量 12，敏捷 14，体质 12，智力 10，感知 10，魅力 8
基本攻击加值 ＋3；战技加值 ＋3；战技防御 15`;
const spell=byId.get("magic-missile");
const candidate={name:spell.name,kind:"spell",aliases:[spell.cn],contentId:spell.id,uuid:`Compendium.pf1-reborn.spells.Item.${spell.docId}`};
const form=b=>({name:b.name,...b.source,review:true,ref0:"skip",ref1:"skip"});
afterEach(()=>vi.unstubAllGlobals());

const advancedEn=`Copper Chimera CR 5
N Medium magical beast
DEFENSE
AC 19
hp 42
DR 5/cold iron; Immune fire, poison; Resist acid 10, electricity 5; SR 16
OFFENSE
Melee +1 flaming longsword +12/+7 (1d8+6/19-20 plus 1d6 fire) or bite +10 (1d6+4) and 2 claws +10 (1d4+4)
Ranged longbow +9/+4 (1d8/×3)
Spell-Like Abilities (CL 7th; concentration +10)
At will—magic missile
3/day—fireball (DC 16), glitterdust (DC 15), invisibility
Special Attacks breath weapon (6d6 fire, Reflex DC 18 half, 1/day), poison (DC 17)
STATISTICS
Str 18, Dex 14, Con 16, Int 8, Wis 12, Cha 14
Base Atk +7`;
const advancedCn=`铜羽兽 CR 5
中立 中型 魔法兽
防御
防御等级 19
生命值 42
伤害减免 5/寒铁；免疫 火焰、毒素；抗力 强酸 10、电击 5；法术抗力 16
进攻
近战 +1 火焰长剑 +12/+7（1d8+6/19–20 外加 1d6 火焰）或 啮咬 +10（1d6+4）与 2 爪击 +10（1d4+4）
远程 长弓 +9/+4（1d8/×3）
类法术能力（施法者等级 7）
随意—魔法飞弹
每日3次—火球术（DC 16）、油腻术（难度 15）、隐形术
特殊攻击 喷吐（6d6 火焰，反射 DC 18 减半，每日1次）、毒素（DC 17）
属性
力量 18，敏捷 14，体质 16，智力 8，感知 12，魅力 14
基本攻击加值 +7`;

async function imported(raw) {
  const b=parseBlock(raw);
  return convert(b,await identity(b,""),accept(b,options(b,[]),form(b)));
}
it("keeps every catalog comma title and legacy alias intact in ordinary and SLA lists",()=>{
  for (const s of allSpells) for (const name of new Set([s.name,s.legacyName])) {
    if (!name.includes(",")) continue;
    const list=`light, ${name} (DC 19), haste`;
    const ordinary=parseBlock(`Heron\nSpells Known (CL 13th)\n7th—${list}`);
    const innate=parseBlock(`Heron\nSpell-Like Abilities (CL 13th)\n1/day—${list}`);
    for(const b of [ordinary,innate]) expect(b.requests.map(r=>r.name)).toEqual(["light",name,"haste"]);
    expect(innate.abilities[1].slaId).toBe(s.id);
  }
});
it("imports the mass cure, not the single-target version, and keeps CL/DC notes with the SLA",async()=>{
  const b=parseBlock(`Heron\nAC 17\nhp 35\nSpells Prepared (CL 14th)
7th—Cure Serious Wounds,Mass (DC 20); Teleport, Greater
Spell-Like Abilities (CL 14th)
2/day—Cure Serious Wounds，Mass (CL 13th, DC 19), fireball (DC 17)`);
  expect(b.requests.map(r=>r.name)).toEqual(["Cure Serious Wounds, Mass","Teleport, Greater","fireball"]);
  expect(b.slaOnly).toEqual([false,false,true]);
  const choices=options(b,["cure-serious-wounds","cure-serious-wounds-mass","teleport-greater"].map(id=>{
    const s=byId.get(id);
    return {kind:"spell",contentId:id,name:s.name,aliases:[],uuid:`Compendium.pf1-reborn.spells.Item.${s.docId}`};
  }));
  const review=accept(b,choices,{...form(b),ref0:choices[0][0].uuid,ref1:choices[1][0].uuid});
  const data=await convert(b,await identity(b,""),review);
  expect(data.items.filter(i=>i.type==="spell").map(i=>i.system.contentId)).toEqual(["cure-serious-wounds-mass","teleport-greater"]);
  expect(data.items.filter(i=>i.type==="feat").map(i=>i.system.technique)).toMatchObject([
    {spell:"cure-serious-wounds-mass",cl:13,dc:19,uses:2},{spell:"fireball",cl:14,dc:17}]);
});
it("does not fuse neighboring titles or offer uncastable size SLAs",async()=>{
  const raw=`Heron\nAC 17\nhp 35\nSpells Known\n1st—Invisibility, Greater Command; Heal、Mass
Spell-Like Abilities (CL 7th)
3/day—Enlarge Person (DC 16), Reduce Person (DC 16), magic missile`;
  const b=parseBlock(raw);
  expect(b.requests.slice(0,4).map(r=>r.name)).toEqual(["Invisibility","Greater Command","Heal","Mass"]);
  expect(b.abilities.slice(0,2)).toMatchObject([{slaId:"enlarge-person",value:null},{slaId:"reduce-person",value:null}]);
  expect(b.rows.at(-1).manual).toBe(true);
  expect((await imported(raw.replace("Spells Known\n1st—Invisibility, Greater Command; Heal、Mass\n",""))).items
    .map(i=>i.system.technique.spell)).toEqual(["magic-missile"]);
});
it("preserves variants with footnotes, repeated qualifiers and broken parentheses for review",()=>{
  const b=parseBlock(`Heron
Spells Prepared
7th—Cure Serious Wounds, Mass (2) (DC 22).
3rd—Fireball (DC 18, Haste, Slow
Spell-Like Abilities (CL 12th)
1/day—Heroism, Greater (CL 15th)*, Cure Serious Wounds, Mass (DC 22).
2/day—Invisibility, Greater (CL 15th) (self only)`);
  expect(b.requests.slice(0,2).map(r=>r.name)).toEqual(["Cure Serious Wounds, Mass","Fireball (DC 18, Haste, Slow"]);
  expect(b.abilities[0].value).toMatchObject({spell:"greater-heroism",cl:15});
  expect(b.abilities[1].value).toMatchObject({spell:"cure-serious-wounds-mass",dc:22});
  expect(b.abilities[2].value).toBeNull();
  expect(b.abilities[2].source).toContain("Invisibility, Greater");
  expect(b.requests.map(r=>r.name)).not.toContain("Invisibility");
});
it("does not treat narrative text, unsupported reach or a weekly frequency as combat defaults",()=>{
  const b=parseBlock(`铜羽兽
防御
生命值 38
防御等级 19
进攻
占据 5 尺，触及 15 尺
近战 猛击 +8（1d6+4）
类法术能力（施法者等级 8）
每周1次—火球术（DC 17）
每日2次—闪光尘（DC 16）
战术
防御等级 16，生命值 40
属性吸取 力量 1`);
  expect(b.source).toMatchObject({hp:38,ac:19});
  expect(b.attributes.str).toBeNull();
  expect(b.attacks[0].profiles).toEqual([]);
  expect(b.abilities.map(a=>a.value?.uses)).toEqual([undefined,2]);
  const en=parseBlock("Glider\nSpace 5 ft., Reach 10 ft.\nMelee slam +8 (1d6+4)\nSpell-Like Abilities (CL 8th)\n1/week—wish\n3/day—fireball (DC 16)");
  expect(en.attacks[0].profiles[0].reach).toBe(10);
  expect(en.abilities.map(a=>a.value?.uses)).toEqual([undefined,3]);
});
it.each(["DR 5/bludgeoning or cold iron","伤害减免 5/钝击或寒铁"])("recognizes alternative but not compound DR: %s",async clause=>{
  expect((await imported(`Shade\nAC 17\nhp 30\n${clause}`)).system).toMatchObject({dr:5,loadout:{bypass:"bludgeoning",bypassOr:"coldIron"}});
  expect((await imported(`Shade\nAC 17\nhp 30\n${clause.replace(/ or |或/," and ")}`)).system).not.toHaveProperty("dr");
});
it("keeps grouped defenses and separate alternatives with adjacent Chinese punctuation",async()=>{
  const {system}=await imported("兽\nAC 14\nhp 40\n免疫 火焰、和寒冷；抗力 强酸、电击、音波 10\n近战 啮咬 +10（1d6+4）、与 2 爪击 +10（1d4+4），或 +1 长剑 +12（1d8+6）");
  const [bite,claw,sword]=system.loadout.profiles;
  expect(bite.group).toBe(claw.group);
  expect(sword.group).not.toBe(bite.group);
  expect(system.energy).toEqual({fire:{immune:true},cold:{immune:true},acid:{resistance:10},electricity:{resistance:10},sonic:{resistance:10}});
});

it.each([advancedEn,advancedCn])("imports bilingual weapon alternatives and complete natural routines",async raw=>{
  const {system:s}=await imported(raw);
  const [sword,bite,claw,bow]=s.loadout.profiles;
  expect(s.loadout).toMatchObject({active:sword.id,bab:7,bypass:"coldIron"});
  expect(sword).toMatchObject({ability:"manual",bonus:11,enhancement:1,flat:5,routine:[0,-5],
    threshold:19,multiplier:2,parts:[{type:"fire",count:1,faces:6,flat:0}]});
  expect(bite).toMatchObject({bonus:10,flat:4,routine:[0],group:claw.group});
  expect(claw).toMatchObject({routine:[0,0],style:"natural"});
  expect(bite.group).not.toBe(sword.group);
  expect(bow.group).not.toBe(sword.group);
  expect(bow).toMatchObject({style:"bow",range:100,routine:[0,-5],multiplier:3});
  expect(s.npcScores).toEqual({str:18,dex:14,con:16,int:8,wis:12,cha:14});
  expect(s).toMatchObject({dr:5,battle:{sr:16},energy:{fire:{immune:true},acid:{resistance:10},electricity:{resistance:5}}});
  expect(s).not.toHaveProperty("build");
});

it.each([[advancedEn,"glitterdust","will"],[advancedCn,"grease","ref"]])(
  "embeds only proven SLA templates and distinguishes automatic breath from manual DC",async (raw,spell,save)=>{
    const b=parseBlock(raw);
    const {items}=await imported(raw);
    expect(items).toHaveLength(5);
    expect(items.every(i=>i.type==="feat")).toBe(true);
    const [missile,ball,area,breath,poison]=items.map(i=>i.system.technique);
    expect(missile).toMatchObject({template:"sla",spell:"magic-missile",cl:7,uses:0,save:"none",sr:true});
    expect(ball).toMatchObject({spell:"fireball",cl:7,uses:3,dc:16,save:"ref",sr:true,check:"half"});
    expect(area).toMatchObject({spell,cl:7,uses:3,dc:15,save,sr:false});
    expect(breath).toMatchObject({template:"breath",dc:18,uses:1,save:"ref",check:"half",
      parts:[{count:6,faces:6,type:"fire",flat:0}]});
    expect(breath).not.toHaveProperty("manual");
    expect(poison).toMatchObject({template:"special",dc:17,parts:[],manual:expect.stringContaining("DC 17")});
    expect(poison).not.toHaveProperty("spell");
    expect(b.abilities.find(e=>/invisibility|隐形术/.test(e.source)).value).toBeNull();
  });

it("keeps compound defenses, incomplete routines and unverifiable DCs out of executable data",async ()=>{
  const raw=`Uncertain Beast
DEFENSE
AC 18
hp 29
DR 5/magic; DR 8/silver and good; Immune paralysis; Immune fire and cold (nonmagical only); Resist acid 5; Resist acid 10
OFFENSE
Melee bite +7 (1d8+4 plus grab), 2 claws +7 (1d4+4) or slam +5 (1d6+2)
or 2 hooves +4 (1d4+1)
Spell-Like Abilities
3/day—fireball (DC 19)
类法术能力（施法者等级 6）
每日3次—火球术、油腻术（难度 102）
常驻—魔法飞弹
Special Attacks breath weapon (30-ft. cone, 4d6 fire, Reflex DC 16 half, every 1d4 rounds)
STATISTICS
Str 15, Dex 12, Dex 14`;
  const b=parseBlock(raw);
  expect(b.attacks.map(g=>g.manual)).toEqual([true,false,false]);
  expect(b.defenses.every(e=>e.defense===null)).toBe(true);
  const a=await imported(raw);
  expect(a.system).not.toHaveProperty("dr");
  expect(a.system.energy).toEqual({});
  expect(a.system.npcScores).toEqual({str:15});
  expect(a.system.loadout.profiles.map(p=>p.name)).toEqual(["slam","hooves"]);
  expect(a.items).toHaveLength(1);
  expect(a.items[0].system.technique).toMatchObject({template:"breath",dc:16,manual:expect.stringContaining("1d4 rounds")});
});

it("applies reviewed single-attack edits without storing enhancement twice",async ()=>{
  const b=parseBlock("Guard CR 2\nAC 15\nhp 20\nMelee +2 longsword +8 (1d8+4)");
  const data=await convert(b,await identity(b,""),accept(b,[],{...form(b),attack:9,flatDamage:5}));
  expect(data.system.loadout.profiles[0]).toMatchObject({bonus:7,flat:3,enhancement:2});
  expect(data.system.attack.base).toBe(9);
  expect(data.system.damage.flat).toBe(5);
});

it("keeps precise local caster levels and applies shared resistance only to named energy types",async ()=>{
  const raw=`游荡妖魔 CR 3
AC 15
hp 20
Resist acid and cold 10; DR 2/—
近战 双爪 +7（1d6+3 加1d4 火焰 与1d4 寒冷）
类法术能力: 1/day—grease (CL 5th; DC 13), fireball (CL 6th; DC 14)
随意—魔法飞弹`;
  const {items,system:s}=await imported(raw);
  expect(s).toMatchObject({dr:2,loadout:{bypass:"none",profiles:[
    {routine:[0,0],parts:[{type:"fire",count:1,faces:4,flat:0},{type:"cold",count:1,faces:4,flat:0}]}
  ]},energy:{acid:{resistance:10},cold:{resistance:10}}});
  expect(items.map(i=>i.system.technique)).toEqual([
    expect.objectContaining({spell:"grease",cl:5,dc:13}),expect.objectContaining({spell:"fireball",cl:6,dc:14})
  ]);
  const repeated=await imported(raw.replace("随意—魔法飞弹","每日3次—火球术（施法者等级 6；DC 14）"));
  expect(repeated.items.map(i=>i.system.technique.spell)).toEqual(["grease"]);
});

it("compares the printed values independently, including Chinese punctuation and ability modifiers",()=>{
  const a=parseBlock(en),b=parseBlock(cn);
  expect(a.source).toMatchObject({hp:19,ac:18,init:6,attack:5,flatDamage:1,cl:3,fort:4,ref:5,will:1});
  expect(a.derived).toEqual({hp:19,ac:17,touch:13,flat:15,init:2,cmb:3,cmd:15});
  expect(b.derived).toEqual(a.derived);
  expect(b.source).toEqual({...a.source,ac:17,init:2});
  expect(options(b,[candidate])).toEqual([[candidate],[]]);
  expect(b.rows.find(r=>r.line.includes("爪抓")).manual).toBe(true);
});

it("keeps an explicit fixed NPC without executable pack data or an automatic compensation",async()=>{
  const b=parseBlock(en);
  const other={...candidate,uuid:"Compendium.world.other.Item.other",flags:{rule:"ignore"},effects:[{}]};
  const choices=options(b,[other,candidate]);
  const answer={...form(b),ref1:other.uuid,ac:17};
  expect(()=>accept(b,choices,{...answer,ref1:""})).toThrow("mapping");
  expect(()=>accept(b,choices,{...answer,ref1:"unknown"})).toThrow("mapping");
  const review=accept(b,choices,answer);
  const source=await identity(b,"manual #1");
  const a=await convert(b,source,review);
  expect(a).toMatchObject({type:"npc",prototypeToken:{actorLink:false},ownership:{default:0},
    system:{hp:{value:19,max:19},ac:17,initiative:6,attack:{base:5,cmb:3},defenses:{touch:13,flat:15,maneuver:15}}});
  expect(a.items).toEqual([{type:"spell",name:spell.name,system:{contentId:spell.id}}]);
  expect(a.system).not.toHaveProperty("rulings");
  expect(a.system).not.toHaveProperty("build");
  expect(a.flags["pf1-reborn"].sbc.printed.ac).toBe(18);
  const changed=await convert(b,source,accept(b,choices,{...answer,ac:18}));
  expect(changed._id).toBe(a._id);
  expect(changed.flags["pf1-reborn"].sbc.hash).not.toBe(a.flags["pf1-reborn"].sbc.hash);
  expect(await identity(parseBlock(en.replaceAll("\n","  \r\n")),"MANUAL #1")).toEqual(source);
});

it("refuses missing or duplicated mandatory data and invalid overrides",()=>{
  const b=parseBlock("Blue Fog CR 1\nAC 12\nAC 14\nSpeed 9 m");
  expect(b.source).toEqual({});
  expect(b.repeated).toEqual(["ac"]);
  for (const patch of [{hp:10},{ac:14},{hp:-1,ac:14},{hp:10,ac:14,review:false},{hp:10,ac:14,cl:22}]) {
    expect(()=>accept(b,[],{...form(b),...patch})).toThrow();
  }
  expect(accept(b,[],{...form(b),hp:8,ac:14}).values).toEqual({hp:8,ac:14});
});

it("does not parse a second AC from qualified labels or strip feat choices",()=>{
  const b=parseBlock(`Sentry CR 2
AC 14, touch AC 9, flat-footed AC 14 (-1 Dex, +5 armor)
hp 13 (3 HD; 3d8)
Feats Weapon Focus (bite), Alertness`);
  expect(b.repeated).toEqual([]);
  expect(b.source).toEqual({hp:13,ac:14,touch:9,flat:14});
  expect(b.derived).toEqual({hp:13,ac:14,touch:9,flat:14});
  expect(b.requests.map(r=>r.name)).toEqual(["Weapon Focus (bite)","Alertness"]);
  expect(parseBlock("卫士\n护甲值 14，接触 护甲值 9，措手不及 护甲值 14").source)
    .toEqual({ac:14,touch:9,flat:14});
});

it("keeps defenses separate from contact attacks, gear CLs and narrative alternatives",()=>{
  const block=parseBlock(`Shade [CR 1/3]
Init –1
DEFENSE
AC 12, touch AC 9, flat‑footed AC 12 (+3 natural, –1 Dex)
hp 7 (2d8–2)
Ref –1
OFFENSE
Melee incorporeal touch +4 (1d8–1/19–20)
Wizard Spells Prepared (CL 5th)
1st—shield
TACTICS
Base Statistics AC 16, touch 9; hp 38.
STATISTICS
Combat Gear potion of cure light wounds (CL 1st)`);
  expect(block.name).toBe("Shade");
  expect(block.source).toMatchObject({hp:7,ac:12,touch:9,flat:12,ref:-1,init:-1,attack:4,threshold:19,flatDamage:-1,cl:5});
  expect(block.derived).toMatchObject({hp:7,ac:12,touch:9,flat:12});
  const answer=accept(block,options(block,[]),{...form(block),cl:""});
  expect(answer.values.cl).toBeUndefined();
  expect(parseBlock("地精（CR 1/3）\n近战 接触 +4\n装备 法杖 (CL 3)").source).toEqual({});
  expect(parseBlock("Wolf\nMelee bite +7 (1d8+5) and 2 claws +7 (1d4+5)").source.attack).toBeUndefined();
});

it("recognizes common Chinese class prefixes and both languages' frequency labels",()=>{
  const b=parseBlock(`妖精（CR 3）
法师准备法术 (CL 5)
1环—魔法飞弹
每日3次—火球术
1级—光亮术
Spell-Like Abilities
Constant—detect evil, true seeing
At-will—invisibility`);
  expect(b.name).toBe("妖精");
  expect(b.source.cl).toBe(5);
  expect(b.requests.map(r=>r.name)).toEqual(["魔法飞弹","火球术","光亮术","detect evil","true seeing","invisibility"]);
});

function fixture(raw=en) {
  const user={id:"gm",isGM:true,active:true};
  const settings={sbc:true,labGM:"gm",translations:{}};
  const actors=[];
  const b=parseBlock(raw);
  const pack={collection:"private",documentName:"Item",visible:false,testUserPermission:()=>false,getIndex:vi.fn()};
  const input=vi.fn(async opts=>opts.content.includes('name="raw"')?{raw}:form(b));
  const confirm=vi.fn(async()=>true);
  const create=vi.fn(async data=>{
    const raw=structuredClone(data);
    const a={...structuredClone(data),id:data._id,source:raw,toObject:()=>structuredClone(raw),
      getFlag:(s,k)=>k.split(".").reduce((o,p)=>o?.[p],data.flags[s]),sheet:{render:vi.fn()}};
    a.items=a.items.map((item,i)=>({...item,toObject:()=>structuredClone(raw.items[i])}));
    a.system.magic={};
    const {CreatureData}=await import("../src/models");
    CreatureData.prototype.prepareDerivedData.call({parent:a});
    actors.push(a);
    return a;
  });
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),actors,packs:[pack],socket:{connected:true},
    settings:{get:(_,key)=>settings[key]},i18n:{localize:k=>k}});
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{input,confirm}}},documents:{Actor:{create}},
    abstract:{TypeDataModel:class {}},data:{fields:{}},utils:{escapeHTML:s=>s}});
  return {user,settings,actors,create,pack,confirm,input};
}
it("creates nothing on rejection, never duplicates or overwrites on approval or retry",async()=>{
  const {actors,create,confirm,pack}=fixture();
  confirm.mockResolvedValueOnce(false);
  await wizard();
  expect(create).not.toHaveBeenCalled();
  await wizard();
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.duplicate");
  actors[0].system.hp.value=2;
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  expect(actors).toHaveLength(1);
  expect(actors[0].system.hp.value).toBe(2);
  expect(pack.getIndex).not.toHaveBeenCalled();
});

it("previews the bilingual decisions, confirms, and checks both source and effective combat values",async ()=>{
  const {actors,create,confirm,input}=fixture(advancedEn);
  confirm.mockResolvedValueOnce(false);
  await wizard();
  expect(create).not.toHaveBeenCalled();
  expect(input.mock.lastCall[0].content).toContain("before enhancement +11 / +5");
  expect(input.mock.lastCall[0].content).toContain("invisibility → manual review; not imported");
  await wizard();
  const [a]=actors;
  expect(a.toObject().system.attack.base).toBe(0);
  expect(a.system.attack.base).toBe(12);
  expect(a.system.damage.flat).toBe(6);
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.duplicate");
  // A change to the stored scalar is invisible through the prepared active loadout.
  a.source.system.attack.base=12;
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  a.source.system.attack.base=0;
  a.source.system.loadout.profiles[0].routine.push(-10);
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  expect(actors).toHaveLength(1);
});
it("reports locally added DR or immunity as conflicts rather than silently accepting a duplicate",async()=>{
  const {actors,confirm}=fixture();
  await wizard();
  actors[0].system.dr=10;
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  actors[0].system.dr=0;
  actors[0].source.system.energy.fire={immune:true};
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  expect(actors).toHaveLength(1);
});
it("checks the domain and designated GM before reading and again after confirmation",async()=>{
  const {settings,user,input,confirm,create}=fixture();
  user.isGM=false;
  await expect(wizard()).rejects.toThrow();
  expect(input).not.toHaveBeenCalled();
  user.isGM=true;
  confirm.mockImplementationOnce(async()=>{settings.sbc=false;return true});
  await expect(wizard()).rejects.toThrow("Blocked");
  expect(create).not.toHaveBeenCalled();
});

it("rejects a compendium that changed visibility while the final confirmation was open",async()=>{
  const {pack,confirm,create}=fixture();
  pack.visible=true;
  pack.testUserPermission=()=>true;
  pack.getIndex.mockResolvedValue([{_id:spell.docId,type:"spell",name:spell.name}]);
  confirm.mockImplementationOnce(async()=>{pack.visible=false;return true;});
  await expect(wizard()).rejects.toThrow("Conflict");
  expect(create).not.toHaveBeenCalled();
});
