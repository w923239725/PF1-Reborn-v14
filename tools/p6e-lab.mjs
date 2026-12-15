// Developer-only: bundle with Rolldown and serve ONLY in a disposable copy.
import { advance, derive } from "../src/character/rules";
import { casting, validateList } from "../src/character/daily";
import { allSpells, spells } from "../src/spells/catalog";

const scope="pf1-reborn";
const group="P6E · ";
const wait=n=>new Promise(resolve=>setTimeout(resolve,n));
const check=(ok,why)=>{if (!ok) throw new Error(why)};
const scheme={id:"SizeDemoMelee001",name:"星砂 · 近战",ability:"str",style:"main",bonus:0,enhancement:0,
  type:"slashing",count:1,faces:8,flat:3,threshold:19,multiplier:2,reach:5,minimum:5,range:0,tags:[],parts:[]};
const loadout={active:scheme.id,profiles:[scheme,{...scheme,id:"SizeDemoArrow001",name:"星砂 · 远程",
  ability:"dex",style:"bow",type:"piercing",range:100,flat:0,threshold:20,multiplier:3}],bab:0,bypass:"none"};
const equipment=[
  "Backpack","Bedroll","Blanket","Tent","Winter blanket","Hammock","Canvas","Sack","Belt pouch","Belt",
  "Waterskin","Jug","Clay mug","Kettle","Iron pot","Mess kit","Cookware","Trail rations","Honey","Salt",
  "Lantern","Candle","Torch","Oil flask","Flint and steel","Tindertwig","Mirror","Hourglass","Bell","Whistle",
  "Map case","Ink","Inkpen","Paper","Parchment","Sealing wax","Signet ring","Chalk","Journal","Abacus",
  "Compass","Spyglass","Magnifying glass","Scale","Astrolabe","Sextant","Sundial","Ledger","Hour candle","String",
  "Silk rope","Hemp rope","Grappling hook","Ladder","Pitons","Poles","Climber's kit","Crowbar","Shovel","Block and tackle",
  "Lock","Manacles","Chain","Chest","Barrel","Bucket","Basket","Bottle","Vial","Tongs",
  "Healer's kit","Spell component pouch","Spellbook","Antitoxin","Antiplague","Bandages","Soap","Perfume","Balm","Incense",
  "Scholar's outfit","Travel outfit","Cold-weather outfit","Cloak","Boots","Gloves","Scarf","Mask","Hat","Goggles",
  "Artisan's tools","Disguise kit","Musical instrument","Thieves' tools","Fishing net","Fishing hook","Needle","Thread","Whetstone","Sewing kit"
];
const picks=["improvedInitiative","dodge","powerAttack","combatReflexes","mobility","greatFortitude","toughness",
  "ironWill","lightningReflexes","combatExpertise","craftWand","craftWondrous","forgeRing"];
const names=["Improved Initiative","Dodge","Power Attack","Combat Reflexes","Mobility","Great Fortitude","Toughness",
  "Iron Will","Lightning Reflexes","Combat Expertise","Craft Wand","Craft Wondrous Item","Forge Ring"];
const features=["Arcane Bond","Scribe Scroll","Arcane School","Arcane Focus","Bonus Feat (Wizard 5)",
  "Bonus Feat (Wizard 10)","Bonus Feat (Wizard 15)","Bravery","Weapon Proficiency","Armor Proficiency",
  "Shield Proficiency","Fighter Bonus Feat I","Fighter Bonus Feat II","Spell Mastery","Empower Spell","Extend Spell","Quicken Spell"];
function build(n) {
  let b={version:1,race:"human",flexible:"int",scores:{str:16,dex:14,con:14,int:18,wis:12,cha:10},steps:[]};
  let cursor=0;
  for (let i=1;i<=n;i++) {
    const fighter=i<=2,count=(i%2)+Number(i===1)+Number(fighter);
    const feats=picks.slice(cursor,cursor+count);cursor+=count;
    b=advance(b,{job:fighter?"fighter":"wizard",die:i===1?10:fighter?6:4,feats,variants:[],
      ranks:{stealth:1,fly:1,perception:1},choice:i===3?"object":"",...(i%4===0 && {boost:"int"})});
  }
  return b;
}
const wizard=spells.filter(s=>s.bindings.some(b=>b.book==="wizard"));
function book(d) {
  const slots={};
  for (let level=0;level<=9;level++) {
    const row=casting(d,"wizard",level);
    if (!row.unlocked) continue;
    const known=wizard.filter(s=>s.bindings.some(b=>b.book==="wizard" && b.level===level)).map(s=>s.id);
    check(known.length,`No actual spell at level ${level}`);
    const prepared=Array.from({length:row.capacity},(_,i)=>known[i%known.length]);
    validateList("wizard",level,row.capacity,row.limit,known,prepared);
    slots[`wizard-${level}`]={known,prepared,preparedAt:row.capacity,spent:[]};
  }
  return slots;
}
const buffs=["Courage","Insight","Protection","Fortune","Resolve","Agility","Focus","Discipline","Harmony","Vigilance","Grace","Inspiration"];
const feat=(name,contentId)=>({type:"feat",name,system:{contentId}});
function kit(d,spellItems) {
  return [
    ...equipment.map((name,i)=>({name,type:"gear",system:{kind:"gear",quantity:1,weight:(i%5+1)/10,price:(i+1)*10,carried:true}})),
    ...d.taken.map(id=>feat(names[picks.indexOf(id)],id)),
    ...features.filter(v=>d.level>=20 || !v.includes("15")).map(v=>feat(v,"")),
    ...buffs.map((name,i)=>({name,type:"buff",system:{enabled:true,house:{entries:[{kind:"bonus",when:"always",
      target:["attack","damage","ac","save","skill"][i%5],type:["luck","morale","competence"][i%3],
      amount:1+i%3,reason:name,ability:"str"}]}}})),
    ...spellItems
  ];
}
export async function prepare(confirmCopy) {
  check(confirmCopy==="ISOLATED-P6E" && game.user.isGM && game.world.id==="reborn-lab" &&
    !game.actors.some(a=>a.name.startsWith(group)),"Expected fresh isolated lab");
  const pack=game.packs.get(`${scope}.spells`), sizes=game.packs.get(`${scope}.sizes`);
  const docs=await pack.getDocuments(),extra=await sizes.getDocuments();
  check(docs.length+extra.filter(i=>i.type==="spell").length===allSpells.length && extra.length===6,"Incomplete compendia");
  const spellItems=wizard.map(s=>{
    const doc=docs.find(x=>x.id===s.docId);
    check(doc?.system.contentId===s.id,s.name);
    return {name:doc.name,type:"spell",system:{contentId:s.id,summary:doc.system.summary}};
  });
  const player=game.users.find(u=>!u.isGM);
  const own={default:0,[player.id]:3};
  async function create(name,system,items=[],ownership={default:0},type="character"){
    return Actor.create({name:group+name,type,ownership,system,items,prototypeToken:{actorLink:true}});
  }
  const builds=[build(15),build(20)];
  const high=[];
  for (const b of builds) {
    const d=derive(b),items=kit(d,spellItems);
    high.push(await create(`星图 ${d.level}`,{build:b,hp:{value:d.values.hp},loadout,spellSlots:book(d)},items,own));
  }
  const b=build(2),medium=await create("晨光",{build:b,hp:{value:derive(b).values.hp},loadout},[],own);
  const caster=await create("司仪",{hp:{value:50,max:50},battle:{level:2,dc:17},spellSlots:{
    "wizard-1":{capacity:6,prepared:["enlarge-person","reduce-person","enlarge-person","reduce-person","enlarge-person","reduce-person"],spent:[]},
    "ranger-1":{capacity:2,prepared:["lead-blades","gravity-bow"],spent:[]}
  }},[...extra.filter(i=>i.type==="spell"),...docs.filter(i=>["lead-blades","gravity-bow"].includes(i.system.contentId))]
    .map(i=>({name:i.name,type:"spell",system:{contentId:i.system.contentId,summary:i.system.summary}})));
  const target=await create("标尺",{hp:{value:500,max:500},ac:18,defenses:{touch:13,flat:15,flatTouch:10,maneuver:25},
    battle:{fort:5,ref:6,will:3}},[],{default:0},"npc");
  const secret=await create("密封",{secret:true},[],own);
  const template=await Item.createDocuments([feat(group+"自由专长","cleave"),
    {name:group+"旅行囊",type:"gear",system:{quantity:1,weight:2,price:200,carried:true}},
    {name:group+"专注",type:"buff",system:{house:{entries:[{kind:"bonus",target:"attack",type:"luck",when:"always",amount:2,ability:"int",reason:"Focus"}]}}},
    {name:group+"星芒",type:"buff",system:{house:{entries:[]}}}]);
  const scene=game.scenes.active;
  check(!scene.walls.size && scene.grid.size===100,"Expected P3 lab grid");
  const roster=[high[1],target,medium,caster,high[0]];
  const data=[];
  for (const [i,a] of roster.entries()) {
    const [x,y]=[[900,700],[1000,700],[1100,700],[1200,700],[1000,800]][i];
    const t=await a.getTokenDocument({x,y,actorLink:true,disposition:i===1?-1:1,hidden:false});
    data.push(t.toObject());
  }
  const tokens=await scene.createEmbeddedDocuments("Token",data);
  const combat=await Combat.create({scene:scene.id,active:true});
  await combat.createEmbeddedDocuments("Combatant",tokens.map((t,i)=>({actorId:t.actorId,tokenId:t.id,sceneId:scene.id,initiative:24-4*i})));
  await combat.activate();await combat.startCombat();
  await combat.setFlag(scope,"turnTracker",foundry.utils.randomID());
  await ui.combat.initialize({combat});
  return {combat:combat.id,high:high.map(a=>[a.id,a.items.size]),medium:medium.id,caster:caster.id,
    target:target.id,secret:secret.id,templates:template.map(i=>i.id),sizePack:extra.map(i=>i.name)};
}

export async function measure(level,n=20) {
  const c=game.combat,a=game.actors.getName(`${group}星图 ${level}`),target=c.turns[1];
  check(game.user.isGM && c.combatant.actor===a && a.items.size>200 && game.settings.get(scope,"settlement")==="chat","Wrong benchmark");
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const sheet=a.sheet;
  if (sheet.rendered) await sheet.close({animate:false});
  target.token.object.setTarget(true,{releaseOthers:true});
  const samples={open:[],redraw:[],edit:[],preview:[]};
  const hp=a.system.hp.value;
  let nodes;
  for (let i=0;i<n;i++){
    let start=performance.now();
    await sheet.render({force:true});await frame();
    samples.open.push(performance.now()-start);
    check(sheet.element.querySelector(".reborn-card"),"Missing sheet");
    nodes=sheet.element.querySelectorAll("*").length;
    start=performance.now();
    await sheet.render({force:true});await frame();
    samples.redraw.push(performance.now()-start);
    start=performance.now();
    const rendered=new Promise(resolve=>{
      const listener=Hooks.on("renderCreatureSheet",s=>{
        if (s===sheet) {Hooks.off("renderCreatureSheet",listener);resolve();}
      });
    });
    await a.update({"system.hp.value":hp-Number(i%2===0)});
    await Promise.race([rendered,wait(4000).then(()=>{throw Error("Sheet update timeout")})]);
    await frame();samples.edit.push(performance.now()-start);
    await sheet.close({animate:false});
    const btn=document.querySelector('.reborn-turn [data-reborn-turn="Quick"]');
    check(btn && !btn.disabled,"No quick strike");
    const visible=new Promise(resolve=>{
      const obs=new MutationObserver(()=>{
        const el=[...document.querySelectorAll(".reborn-resolution")].at(-1);
        const b=el?.querySelector('[data-reborn="discardCard"]');
        if (b && el.isConnected) {obs.disconnect();resolve(b);}
      });
      obs.observe(document.body,{childList:true,subtree:true});
    });
    start=performance.now();btn.click();
    const discard=await Promise.race([visible,wait(5000).then(()=>{throw Error("Preview timeout")})]);
    await frame();samples.preview.push(performance.now()-start);
    discard.click();
    await frame();
    check(!discard.isConnected,"Card not discarded");
  }
  check(a.system.hp.value===hp,"HP drift");
  const stats=Object.fromEntries(Object.entries(samples).map(([k,v])=>{
    const sorted=[...v].sort((x,y)=>x-y);
    return [k,{first:v[0],median:sorted[Math.ceil(n*.5)-1],p95:sorted[Math.ceil(n*.95)-1],max:sorted.at(-1)}];
  }));
  return {level,n,nodes,stats,samples};
}
