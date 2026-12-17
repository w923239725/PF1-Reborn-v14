import { afterEach, expect, it, vi } from "vitest";
import { coreImportSchema } from "../src/core/types";
import { digest, validate } from "../src/exchange/contract";
import { planRows } from "../src/exchange/mapping";
import { physicalDR } from "../src/rules/components";
import { parseCoreText } from "../src/sbc/core";
import { accept, convert, identity } from "../src/sbc/conversion";
import { wizard } from "../src/sbc/panel";
import { parseBlock } from "../src/sbc/parser";

const en=`Ash guardian CR 8
DEFENSE
AC 21; hp 60 (8d10+16)
Fort +9, Ref +6, Will +5; Spell Resistance 19
DR 5/magic and silver, 10/good or cold iron, 2/—
Resist acid and electricity 10; Resist fire 5
Immune cold; Weaknesses vulnerability to sonic
Active Affliction: poison: Briar venom (Fort DC 17; onset immediate; frequency 1/round; effect 2 Dexterity damage; cure 2 consecutive saves)
Active Disease: Bog fever (Fortitude DC 15; onset 1 day; frequency every 2 days; effect 3 hit point damage; cure 1 save)
Negative Levels: 1 temporary, 2 permanent
OFFENSE
Melee bite +12 (1d8+6 plus poison)
Special Attacks poison (Fort DC 17; onset immediate; frequency 1/round; effect 2 Dexterity damage; cure 2 consecutive saves)
STATISTICS
Base Atk +9
Init +4`;
const cn=`灰烬卫士 挑战等级 8
防御
防御等级 21；生命值 60（8d10+16）
强韧 +9，反射 +6，意志 +5；法术抗力 19
伤害减免 5／魔法且炼银、10／善良或者寒铁、2／—
抗力 强酸、电击 10；抗力 火焰 5
免疫 寒冷；弱点 音波易伤
当前折磨：毒素：荆棘毒（强韧 难度 17；潜伏期 立即；频率 每轮；效果 2 点敏捷伤害；治愈 2 次连续成功豁免）
已患疾病：沼泽热（强韧 DC 15；潜伏期 1 日；频率 每 2 日；效果 生命伤害 3 点；痊愈 1 次成功豁免）
临时负向等级 1；永久负向等级 2
进攻
近战 啮咬 +12（1d8+6 附加毒素）
特殊攻击 毒素（强韧 DC 17）
统计
基本攻击加值 +9
先攻 +4`;
const proven={
  defenseArray:{
    dr:[{amount:5,requires:["magic","silver"],match:"all"},{amount:10,requires:["good","coldIron"],match:"any"},
      {amount:2,requires:[],match:"all"}],
    energy:[
      {type:"acid",resistance:10,immune:false,vulnerable:false},
      {type:"electricity",resistance:10,immune:false,vulnerable:false},
      {type:"fire",resistance:5,immune:false,vulnerable:false},
      {type:"cold",resistance:0,immune:true,vulnerable:false},
      {type:"sonic",resistance:0,immune:false,vulnerable:true}
    ],conceal:0,trueSight:false,seeInvisible:false
  },
  sr:19,negativeLevels:{temp:1,permanent:2}
};
const reviewForm=b=>({name:b.name,...b.source,review:true});
it("P16R1 distinguishes two checks per day from a two-day interval",()=>{
  const parse=f=>parseCoreText(`Active Disease: Bog fever (Fort DC 15; onset 1 day; frequency ${f}; effect 3 hp damage; cure 1 save)`);
  expect(parse("every 2 days").core.afflictions[0].interval).toBe(2);
  expect(parse("1/day").core.afflictions[0].interval).toBe(1);
  const twice=parse("2/day");
  expect(twice.core.afflictions).toBeUndefined();
  expect(twice.notes.join(" ")).toMatch(/手裁/);
});
afterEach(()=>vi.unstubAllGlobals());

it.each([[en,"Briar venom","Bog fever"],[cn,"荆棘毒","沼泽热"]])("parses equivalent declared core mechanics: %s", (raw,poison,disease)=>{
  const {core,notes}=parseCoreText(raw);
  expect(notes).toEqual([]);
  expect(coreImportSchema.parse(core)).toEqual({
    ...proven,afflictions:[
      {kind:"poison",name:poison,onset:0,unit:"round",interval:1,save:"fort",dc:17,cures:2,target:"dex",amount:2},
      {kind:"disease",name:disease,onset:1,unit:"day",interval:2,save:"fort",dc:15,cures:1,target:"hp",amount:3}
    ]
  });
  expect(parseBlock(raw).core).toEqual(core);
  const dr=core.defenseArray.dr;
  expect(physicalDR(0,dr,undefined,0).amount).toBe(10);
  const hit=tags=>({type:"slashing",tags});
  expect(physicalDR(0,dr,hit(["good","magic"])).amount).toBe(5);
  expect(physicalDR(0,dr,hit(["good","magic","silver"])).amount).toBe(2);
});

it("keeps the legacy scalar projection and fingerprint for a proven single alternative DR",async()=>{
  const b=parseBlock("Sentry\nAC 15\nhp 40\nDR 5/bludgeoning or cold iron; Resist fire 5; SR 16");
  const source=await identity(b,"historical");
  const review=accept(b,[],reviewForm(b));
  const data=await convert(b,source,review);
  expect(data.system).toMatchObject({dr:5,loadout:{bypass:"bludgeoning",bypassOr:"coldIron"},
    energy:{fire:{resistance:5}},battle:{sr:16}});
  expect(data.system).not.toHaveProperty("defenseArray");
  const row=validate({uuid:`Actor.${source.key}`,name:b.name,kind:"Actor",subtype:"npc",group:"actors",
    actor:{stats:{hp:40,max:40,temp:0,ac:15,touch:null,flat:null,cmd:null,fort:null,ref:null,will:null,bab:null,
      init:null,speed:null,slots:[],wealth:null,nonlethal:null},attributes:b.attributes,wallet:{pp:0,gp:0,sp:0,cp:0},
    race:"",classes:[]},links:[],notes:[]});
  const hash=await digest([source.content,row,review.values,data.system.loadout,{fire:{resistance:5}},5,[]]);
  const [historical]=await planRows("sbc",[{...row,hash}],new Map());
  expect(data.flags["pf1-reborn"].sbc.hash).toBe(historical.hash);
  const and=parseBlock("Sentry\nAC 15\nhp 40\nDR 5/bludgeoning and cold iron");
  const andSource=await identity(and,"historical");
  const accepted=accept(and,[],reviewForm(and));
  const converted=await convert(and,andSource,accepted);
  expect(converted.system).not.toHaveProperty("dr");
  expect(converted.system.defenseArray.dr).toEqual([{amount:5,requires:["bludgeoning","coldIron"],match:"all"}]);
  const alternate={...and,core:{...and.core,defenseArray:{...and.core.defenseArray,
    dr:[{amount:5,requires:["bludgeoning","coldIron"],match:"any"}]}}};
  expect((await convert(alternate,andSource,accepted)).flags["pf1-reborn"].sbc.hash)
    .not.toBe(converted.flags["pf1-reborn"].sbc.hash);
});

it("does not choose a DR operator, protection, SR, or injury when the text cannot establish one",()=>{
  const result=parseCoreText(`Uncertain specimen
DEFENSE
DR 5/magic; DR 8/silver and good
Resist acid 5; Resist acid 10
Immune fire and cold (nonmagical only)
Vulnerable to sonic or electricity
SR 16; SR 18
Negative Levels: 2
Active Poison: private specimen (Fort DC 13; frequency 1/round; effect 1d4 Strength damage; cure 2 saves)
Poison: another specimen (Fort DC 13; onset immediate; frequency 1/round; effect 2 Strength damage; cure 1 save)
OFFENSE
Melee bite +9 (1d8+4 plus poison and 1 temporary negative level)`);
  expect(result.core).toEqual({});
  for (const reason of ["repeated DR","spell resistance","energy defense","active poison or disease"])
    expect(result.notes.join("\n")).toContain(reason);
  expect(result.notes.join("\n")).not.toContain("specimen");
  expect(parseCoreText("DR 5/silver and good or magic, 12/adamantine").core).toEqual({});
  expect(parseCoreText("DR 5/silver/magic; SR 14 against spells only").core).toEqual({});
  expect(parseCoreText("DR 5/silver, 10/silver").core).toEqual({});
  expect(parseCoreText("DR 5/magic; 8/silver and good").core.defenseArray.dr).toHaveLength(2);
});

it("keeps incomplete or conflicting rows out without erasing independently proven fields",()=>{
  const {core,notes}=parseCoreText(`DR 8/magic and silver; SR +0
Temporary Negative Levels: 1; Temporary Negative Levels: 3
2 permanent negative levels
Active Disease: Bell fever (Will DC 12; onset 1 day; frequency every minute; effect 2 hp damage; cure 1 save)
Active Poison: Bad wound (Fort DC 12; onset 0 rounds; frequency 1/round; effect 2 hp damage; cure 2 consecutive saves)
Active Poison: Bad wound (Fort DC 14; onset 0 rounds; frequency 1/round; effect 3 hp damage; cure 1 save)`);
  expect(core).toMatchObject({sr:0,negativeLevels:{temp:0,permanent:2},defenseArray:{dr:[{amount:8,match:"all"}]}});
  expect(core).not.toHaveProperty("afflictions");
  expect(notes).toHaveLength(4);
});

it("previews, lands and reads back both source and effective mechanics without restarting timers on retry",async()=>{
  const b=parseBlock(en);
  const actors=[];
  const user={id:"gm",isGM:true,active:true};
  const time={worldTime:1000};
  const input=vi.fn(async o=>o.content.includes('name="raw"')?{raw:en}:{...reviewForm(b),sr:20});
  const confirm=vi.fn(async()=>true);
  const create=vi.fn(async data=>{
    const raw=structuredClone(data);
    const a={...structuredClone(data),id:data._id,toObject:()=>structuredClone(raw),raw,
      getFlag:(scope,key)=>key.split(".").reduce((o,k)=>o?.[k],raw.flags[scope]),sheet:{render:vi.fn()}};
    a.items=a.items.map((item,i)=>({...item,toObject:()=>structuredClone(raw.items[i])}));
    a.system.magic={};
    const {CreatureData}=await import("../src/models");
    CreatureData.prototype.prepareDerivedData.call({parent:a});
    actors.push(a);
    return a;
  });
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),actors,packs:[],time,socket:{connected:true},
    settings:{get:(_,key)=>({sbc:true,labGM:"gm",translations:{}})[key]},i18n:{localize:k=>k}});
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{input,confirm}}},documents:{Actor:{create}},
    abstract:{TypeDataModel:class {}},data:{fields:{}},utils:{escapeHTML:s=>s}});
  await wizard();
  expect(input.mock.lastCall[0].content).toContain("DR 5/magic and silver");
  expect(input.mock.lastCall[0].content).toContain("sonic: vulnerable");
  expect(input.mock.lastCall[0].content).toContain("Active poison: Briar venom");
  const [a]=actors;
  expect(a.raw.system).toMatchObject({hp:{value:45,max:60},battle:{fort:9,sr:20},creature:{level:8},negativeLevels:{temp:1,permanent:2},
    defenseArray:{dr:proven.defenseArray.dr,energy:[expect.objectContaining({type:"sonic",vulnerable:true})]},
    survival:{afflictions:[{unit:"round",combat:"",next:0},{unit:"day",next:87400}]}});
  expect(a.system).toMatchObject({hp:{value:45,max:45},battle:{fort:6,sr:20},initiative:1});
  time.worldTime=1200;
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.duplicate");
  a.system.defenseArray.energy[0].vulnerable=false;
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  a.system.defenseArray.energy[0].vulnerable=true;
  a.raw.system.survival.afflictions[1].next++;
  await wizard();
  expect(confirm.mock.lastCall[0].content).toContain("SBC.conflict");
  expect(create).toHaveBeenCalledTimes(1);
});
