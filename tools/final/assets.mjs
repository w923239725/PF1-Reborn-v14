// Standalone GM fixture builder. Not imported by the game or release package.
import { advance, derive } from "../../src/character/rules";
import { basic, price, quote } from "../../src/economy/pricing";
import { loadout } from "../../src/rules/loadout";
import { technique } from "../../src/rules/technique";
import { slot } from "../../src/spells/books";
import { byId } from "../../src/spells/catalog";
import { timers } from "../../src/time/effects";

const k="pf1-reborn";
const name1="封板 · 骨巷",name2="封板 · 潮井";
const wait=n=>new Promise(r=>setTimeout(r,n));
const assert=(condition,why)=>{if(!condition)throw Error(why)};
const id=()=>foundry.utils.randomID();
const feat=(name,contentId="")=>({type:"feat",name,system:{contentId}});
const buff=(name,fields={})=>({type:"buff",name,system:{enabled:true,...fields}});
const ability=(name,data)=>({type:"feat",name,system:{technique:technique.parse(data)}});
const bonus=(name,type,target,amount)=>buff(name,{house:{entries:[{kind:"bonus",when:"always",target,amount,type,reason:name,ability:"str"}]}});
const part=(type,count=1)=>({type,count,faces:6,flat:0});
const profile=(name,bonus,count,faces,flat,props={})=>({id:id(),name,bonus,ability:"manual",style:"main",
  count,faces,flat,threshold:20,multiplier:2,reach:5,minimum:5,range:0,type:"slashing",enhancement:0,tags:[],parts:[],...props});
const bag=(profiles,bab=6,bypass="none",extra={})=>loadout.parse({active:profiles[0].id,profiles,bab,bypass,...extra});
const timed=(...keys)=>({entries:keys.map(key=>({id:id(),key,kind:"spell",level:10,end:game.time.worldTime+600}))});
const gear=(name,quantity,price,system={})=>({type:"gear",name,system:{quantity,price,carried:true,...system}});
const item=(kind,spell,book,cl)=>{
  const recipe={...basic,kind,slot:"none",enhancement:0,cl,spell,book};
  const q=price(recipe);
  return gear(kind==="wand"?"治疗轻伤魔杖":"羽落术卷轴",1,q.market,{product:{recipe,charges:q.charges,dc:11}});
};
function stats(hp,ac,other={}) {
  return {hp:{max:hp,value:hp,temp:0},speed:30,ac,defenses:{touch:13,flat:14,flatTouch:10,maneuver:19},
    battle:{fort:6,will:5,ref:4,threatens:true},attack:{cmb:6},...other};
}
function levels(job,n) {
  const flexible=job==="sorcerer"?"cha":"int";
  let build={version:1,race:"human",flexible,scores:{str:16,dex:14,con:14,int:18,wis:16,cha:18},steps:[]};
  for(let i=1;i<=n;i++) build=advance(build,{job,die:i===1?(job==="druid"?8:6):4,variants:[],ranks:{},
    feats:job==="wizard" && i===5?["craftArms"]:[],choice:i===1?(job==="wizard"?"object":job==="druid"?"animal":""):"",
    ...(i%4===0 && {boost:flexible})});
  return build;
}
export async function addControl(confirmation) {
  const s=game.scenes.getName(name2),c=game.combats.find(v=>v.scene===s);
  assert(confirmation==="COPY ONLY" && game.user.isGM && game.world.id==="reborn-lab" && c && !c.started &&
    !game.actors.getName("焰织·自发对照") && !game.combats.find(v=>v.scene.name===name1)?.started,"Fresh fixtures only");
  const build=levels("sorcerer",10);
  const a=await Actor.create({name:"焰织·自发对照",type:"character",system:{build,hp:{value:derive(build).values.hp},
    spellSlots:{"sorcerer-1":{known:["magic-missile"],prepared:[],spent:[]},
      "sorcerer-3":{known:["fireball"],prepared:[],spent:[]}}},
    items:[...await spells("magic-missile","fireball"),feat("强效超魔"),feat("瞬发超魔")]});
  const t=await a.getTokenDocument({x:1500,y:500,actorLink:true,hidden:false,disposition:1,
    level:s.tokens.getName("焰织").level,elevation:0});
  const [token]=await s.createEmbeddedDocuments("Token",[t.toObject()]);
  await c.createEmbeddedDocuments("Combatant",[{actorId:a.id,tokenId:token.id,sceneId:s.id,initiative:8}]);
  const book=a.system.spellSlots;
  assert(book["sorcerer-5"]?.capacity>=2 && book["sorcerer-1"].known.includes("magic-missile") &&
    book["sorcerer-3"].known.includes("fireball"),"Spontaneous control");
  return {level:a.system.build.steps.length,capacity:book["sorcerer-5"].capacity,items:a.items.size};
}
function wizard() {
  const build=levels("wizard",10),spellSlots={};
  for(const [level,known,prepared,metamagic] of [
    [1,["magic-missile","enlarge-person","feather-fall"],["enlarge-person","enlarge-person","enlarge-person","feather-fall"]],
    [3,["haste","fireball"],["haste","fireball"]],[4,["enervation"],["enervation"]],
    [5,[],[],[{spell:"fireball",meta:["empower"]},{spell:"magic-missile",meta:["quicken"]}]]
  ]) spellSlots[`wizard-${level}`]={known,prepared,spent:[],...(metamagic && {metamagic})};
  return {build,hp:{value:derive(build).values.hp-12},spellSlots,wallet:{gp:5000},timed:timed("heroism")};
}
async function spells(...keys) {
  return Promise.all(keys.map(async key=>{
    const s=byId.get(key);
    const doc=await game.packs.get(`${k}.${s.rule.body?"sizes":"spells"}`).getDocument(s.docId);
    assert(doc?.system.contentId===key,key);
    return {name:doc.name,type:"spell",system:{contentId:key,summary:doc.system.summary}};
  }));
}
const bossBlock=`深渊触手巨蛇 CR 10
中立 中型 魔法兽
先攻 +6
防御
防御等级 27，接触 13，措手不及 24
生命值 160
强韧 +13，反射 +9，意志 +8
伤害减免 10/精金；抗力 火焰 10；法术抗力 21
进攻
速度 30 尺
占据 5 尺，触及 10 尺
近战 触手 +16（1d8+5）
特殊攻击 触手擒抱（DC 23）
属性
力量 24，敏捷 16，体质 20，智力 10，感知 14，魅力 18
基本攻击加值 +12；战技加值 +22；战技防御 35`;
async function importBoss() {
  const dialog=()=>[...document.querySelectorAll("dialog[open]")].at(-1);
  const click=async b=>{assert(b && !b.disabled,"SBC control");b.click();await wait(850)};
  await click(document.querySelector("[data-reborn=sbc]"));
  dialog().querySelector("[name=raw]").value=bossBlock;
  await click(dialog().querySelector("[data-action=ok]"));
  dialog().querySelector("[name=review]").checked=true;
  await click(dialog().querySelector("[data-action=ok]"));
  await click(dialog().querySelector("[data-action=yes]"));
  const a=game.actors.getName("深渊触手巨蛇");
  assert(a?.getFlag(k,"sbc.hash") && a.sheet.element.querySelector(".reborn-compact"),"Boss SBC");
  await a.sheet.close();
  return a;
}
async function map(name,two) {
  const data={name,width:2000,height:1400,padding:.1,grid:{type:1,size:100,distance:5,units:"ft"},navigation:true,
    ownership:{default:2},tokenVision:false};
  if(two)data.levels=game.scenes.getName("P6-B · 星灯塔").toObject().levels;
  const scene=await Scene.create(data);
  if (!two) await scene.createEmbeddedDocuments("Wall",[{c:[1250,675,1250,725],move:20,sight:20}]);
  else {
    const [lower,upper]=[...scene.levels].sort((a,b)=>a.elevation.bottom-b.elevation.bottom);
    const area=(name,x,y,w,h,levels,flags={})=>({name,levels,shapes:[{type:"rectangle",x,y,width:w,height:h}],flags:{[k]:flags}});
    await scene.createEmbeddedDocuments("Region",[
      area("深水",400,400,300,200,[lower.id],{difficult:true}),
      area("石阶",1400,400,100,100,[lower.id],{passage:{auto:true,target:{scene:scene.id,level:upper.id,x:1100,y:700,elevation:20}}}),
      area("楼上祝福",700,400,900,700,[upper.id])
    ]);
  }
  return scene;
}
async function place(scene,list) {
  const levels=[...scene.levels].sort((a,b)=>a.elevation.bottom-b.elevation.bottom);
  const entries=[];
  for(const [a,x,y,side=1,link=true,name=a.name,up=false,flags={}] of list) {
    const doc=await a.getTokenDocument({actorLink:link,name,x,y,level:levels[Number(up)].id,elevation:up?20:0,
      disposition:side,width:1,height:1,hidden:false,flags});
    entries.push(doc.toObject());
  }
  const tokens=await scene.createEmbeddedDocuments("Token",entries);
  const c=await Combat.create({scene:scene.id,active:false});
  await c.createEmbeddedDocuments("Combatant",tokens.map((t,i)=>({actorId:t.actorId,tokenId:t.id,sceneId:scene.id,initiative:30-i*2})));
  await c.setFlag(k,"turnTracker",id());
  return {tokens,c};
}
export async function prepare(confirmation) {
  assert(confirmation==="COPY ONLY" && game.user.isGM && game.world.id==="reborn-lab" &&
    game.system.version==="0.15.0" && !game.scenes.getName(name1) && !game.actors.getName("灰爪"),"Use fresh isolated world");
  const pc=game.users.find(u=>!u.isGM);
  const create=async(name,system,items=[],type="character",ownership={default:0})=>{
    assert(!game.actors.getName(name),`Duplicate ${name}`);
    return Actor.create({name,type,system,items,ownership,prototypeToken:{actorLink:type==="character",hidden:false}});
  };
  const owner={default:0,[pc.id]:3};
  const boss=await importBoss();
  await boss.update({"system.battle.threatens":true,"system.battle.opportunities":1});
  await boss.createEmbeddedDocuments("Item",[
    feat("抓取 · 触手单肢维持"),ability("寒冰凝视",{template:"gaze",save:"fort",dc:19,check:"half",
      parts:[{type:"cold",count:4,faces:6,flat:0}],fail:{condition:"shaken",rounds:2},uses:3})
  ]);
  const druid=await create("灰爪的主人",{build:levels("druid",6),hp:{value:38}},[feat("动物伙伴 · 狼")]);
  const wolf=await create("灰爪",stats(37,17,{hp:{value:37,temp:28,max:37},speed:50,bond:{master:druid.id,rank:6},
    rulings:{values:{hp:37,ac:17,touch:13,flat:14,cmb:6,cmd:19},gm:game.user.id,reason:"脱敏战报：核准动物伙伴当前数值"},
    loadout:bag([profile("咬击",11,1,6,4,{style:"natural",type:"piercing",also:"slashing",parts:[part("precision")],trip:true})])}),
    [feat("精确伤害"),feat("摔绊 · 咬击命中附带")],"npc");
  const needle=await create("银针",stats(47,17,{loadout:bag([profile("细剑",10,1,6,0,{threshold:18,type:"piercing"})])}),[feat("调查与游荡 · 6")],"character",owner);
  const raven=await create("鸦羽",stats(43,11,{defenses:{touch:11,flat:11,flatTouch:10,maneuver:17},
    timed:timed("mage-armor","shield"),loadout:bag([profile("寒铁巨剑",8,2,6,6,{tags:["coldIron"],style:"twoHanded",threshold:19})])}),
    [feat("战系 1"),feat("法师 4"),feat("进阶 1"),...await spells("mage-armor","shield")]);
  const enemy=await create("枯骨刺客",stats(30,17,{defenses:{touch:13,flat:14,flatTouch:10,maneuver:17},dr:5,
    loadout:bag([profile("短镰",7,1,6,2)],5,"bludgeoning",{bypassOr:"coldIron"})}),[],"npc");
  const lin=await create("林猎",stats(132,33,{defenses:{touch:14,flat:29,flatTouch:10,maneuver:30},
    battle:{fort:11,ref:10,will:7,threatens:true,strikes:2,level:10},
    loadout:bag([
      profile("+3 精金破敌长剑",14,2,6,8,{enhancement:3,tags:["magic","adamantine"],threshold:19,parts:[part("physical",2)],routine:[0,-5],group:"pair"}),
      profile("副手盾击",12,1,8,7,{style:"offHand",type:"piercing",group:"pair",routine:[0]}),
      profile("复合长弓",15,1,8,4,{style:"bow",range:110,multiplier:3,type:"piercing"})
    ],10)}),[feat("游侠 10"),feat("双武器战斗"),feat("盾击"),feat("破敌 · 指定敌种"),...await spells("haste","enervation")],"character",owner);
  const iron=await create("铁誓",stats(96,23,{hp:{value:96,max:96,temp:15},dr:5,wallet:{gp:100},energy:{cold:{resistance:10}},
    timed:timed("heroism","divine-favor","shield"),battle:{level:10,fort:12,ref:6,will:11,threatens:true},
    loadout:bag([profile("誓约战锤",11,1,8,5,{type:"bludgeoning"})],8,"adamantine")}),
    [feat("审判 / 牧师 10"),buff("虚假生命 · 临时15"),buff("抵抗能量 · 寒冷10"),buff("铁肤 · DR5/精金"),
      bonus("鼓舞 · 士气","morale","attack",2),bonus("祈祷 · 幸运","luck","attack",1),
      ...await spells("divine-favor","heroism","haste","shield","resist-energy")]);
  const padded={...basic,cl:3,base:15500};
  const flame=await create("焰织",wizard(),[
    ...await spells("haste","enervation","enlarge-person","magic-missile","fireball","feather-fall","cure-light-wounds","heroism"),
    feat("制造魔法武器与防具","craftArms"),feat("强效超魔"),feat("瞬发超魔"),
    item("wand","cure-light-wounds","cleric",1),item("scroll","feather-fall","wizard",1),
    gear("精制布甲 +1",1,price(padded).market,{kind:"armor",defense:2,product:{recipe:padded,charges:0}}),
    feat("缓冲附魔 · Cushioned")],"character",owner);
  const wind=await create("风灵剑士",stats(60,18,{speed:40,loadout:bag([profile("风灵斩",15,1,8,5)])}),[],"npc");
  const tall=await create("试剑者",stats(88,18,{loadout:bag([
    profile("大型巨剑",14,3,6,6,{style:"twoHanded",weaponSize:"large"}),
    profile("超大型巨剑",12,4,6,6,{style:"twoHanded",weaponSize:"huge"}),
    profile("普通长剑",16,1,8,4,{weaponSize:"medium"})
  ],10)}),[feat("跨档持用特许 · 本剧本已计命中减值"),...await spells("lead-blades","enlarge-person"),
    buff("重铅刃",{enabled:false,sizeChange:{kind:"effective",steps:1,filter:"melee"}}),
    buff("冲击 Impact",{enabled:false,sizeChange:{kind:"effective",steps:1,filter:"melee"}})]);
  const priest=await create("楼上守卫",stats(40,15,{battle:{level:10,dc:14,threatens:true},
    spellSlots:{"cleric-1":slot(1,["bless"],"cleric",1)}}),await spells("bless"));
  const chest=await create("宝箱",{venue:"loot",wallet:{cp:1123}},[gear("宝石",5,1000)],"npc",{default:2});
  const shop=await create("商店",{venue:"shop"},[gear("月石",1,1234)],"npc",{default:2});
  const a=await map(name1,false),b=await map(name2,true);
  const one=await place(a,[[wolf,500,600],[needle,600,400],[enemy,700,500,-1,false,"紫"],
    [enemy,600,600,-1,false,"红"],[enemy,500,700,-1,false,"粉"],[enemy,1100,400,-1,false,"蓝"],[raven,500,800]]);
  await one.tokens[2].actor.update({"system.hp.value":11});
  await one.tokens[3].actor.update({"system.hp.value":15});
  const key=id();
  const two=await place(b,[[lin,1000,600],[wind,500,700,1,false,"风灵剑士",false,{[k]:{summon:key}}],
    [iron,1500,700],[boss,1000,700,-1,false],[flame,1300,400],[tall,900,600],[priest,1000,700,1,true,"楼上守卫",true]]);
  await game.settings.set(k,"summons",[...game.settings.get(k,"summons"),{key,scene:b.id,token:two.tokens[1].id,
    owner:iron.id,template:wind.id,expiry:{mode:"seconds",time:game.time.worldTime+30}}]);
  await game.settings.set(k,"settlement","chat");
  const q=quote({...padded,cl:6,enhancement:2,fixed:100000,missing:1},{level:10,feats:["craftArms"],masterwork:true},padded);
  assert(q.hours===32 && q.cost===200000 && chest.system.wallet.cp===1123 && shop.items.getName("月石").system.quantity===1,"Day assets");
  assert(wolf.system.attack.base===11 && wolf.system.ac===17 && wolf.system.attack.cmb===6 && wolf.system.hp.temp===28,"Wolf stats");
  assert(one.tokens.map(t=>t.actor.system.hp.value).join()==="37,47,11,15,30,30,43" && enemy.system.hp.value===30,"Independent delta HP");
  assert([raven,iron,flame].map(a=>timers(a).length).join()==="2,3,1","Buffs");
  assert(boss.system.ac===27 && boss.system.dr===10 && boss.system.battle.sr===21 && boss.system.battle.reach===10 &&
    boss.system.defenses.maneuver===35 && boss.system.energy.fire.resistance===10 && !two.tokens[3].actorLink,"Boss defenses");
  assert(flame.system.spellSlots["wizard-5"].metamagic.length===2 && flame.items.getName("治疗轻伤魔杖").system.product.charges===50,"Spell assets");
  assert(tall.system.loadout.profiles.length===3 && lin.system.loadout.profiles.length===3 && b.regions.size===3 && b.levels.size===2,"Size and map");
  const control=await addControl(confirmation);
  return {control,scenes:[a.id,b.id],combats:[one.c.id,two.c.id],actors:game.actors.size,shop:shop.id,chest:chest.id,
    wizard:flame.id,iron:iron.id,time:game.time.worldTime,slots:flame.system.spellSlots["wizard-5"],boss:boss.id};
}
