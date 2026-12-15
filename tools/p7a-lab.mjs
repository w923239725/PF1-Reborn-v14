// Load only on the isolated copy. Never import this driver from the system.
import { advance, derive } from "../src/character/rules";
const k="pf1-reborn",title="P7A · 弦歌",sceneName="P7A · 庭院";
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
function check(v,why){if(!v)throw Error(why)}
export async function until(probe,why){
  for(let n=0;n<70;n++){const v=probe();if(v)return v;await wait(80)}
  throw Error(`${why}: ${document.querySelector("#notifications")?.innerText.slice(0,150)}`);
}
export const pc=()=>game.actors.getName(title);
export const dialog=()=>[...document.querySelectorAll("dialog[open]")].at(-1);
export async function click(el){
  check(el && !el.disabled,"Disabled or missing control");
  el.click();await wait(480);
}
export async function ok(values={},action="ok"){
  const d=dialog();
  for(const [key,v] of Object.entries(values)){
    const f=d.querySelector(`[name="${key}"]`);check(f,key);
    if(typeof v==="boolean")f.checked=v;else f.value=v;
    f.dispatchEvent(new Event("change",{bubbles:true}));
  }
  await click(d.querySelector(`[data-action="${action}"]`));
}
export async function prepare(ack){
  check(ack==="ISOLATED-P7A" && game.user.isGM && game.world.id==="reborn-lab" && !pc() &&
    !game.scenes.getName(sceneName) && game.system.version.startsWith("0.16."),"Fresh copy required");
  const packs=[game.packs.get(k+".content"),game.packs.get(k+".spells")];
  const docs=(await Promise.all(packs.map(p=>p.getDocuments()))).flat();
  const keys=new Set(docs.map(d=>d.system.contentId));
  check(new Set(docs.map(d=>d.type)).size===7 && keys.size===docs.length,"packs");
  for(const id of samples)check(keys.has(id),id);
  for(const f of ["p7a.zip","refresh.json"])check((await fetch(`/systems/${k}/${f}`)).ok,f);
  const player=game.users.find(u=>!u.isGM);
  let build={version:1,race:"human",flexible:"cha",scores:{str:14,dex:14,con:14,int:14,wis:12,cha:16},steps:[]};
  for(let i=1;i<=7;i++)build=advance(build,{job:"bard",choice:"",die:i===1?8:5,variants:[],feats:[],ranks:{},
    ...(i===4 && {boost:"cha"})});
  const a=await Actor.create({name:title,type:"character",ownership:{default:0,[player.id]:3},
    system:{build,hp:{value:derive(build).values.hp-6}},prototypeToken:{actorLink:true,hidden:false}});
  const n=await Actor.create({name:"P7A · 石卫",type:"npc",ownership:{default:2},prototypeToken:{actorLink:false,hidden:false},
    system:{creature:{challengeRating:3,level:4,creatureType:"construct",traits:["stone"]},hp:{value:31,max:31},ac:17,
      defenses:{touch:10,flat:17,maneuver:18},battle:{fort:3,will:2,ref:2,threatens:true}}});
  const hidden=await Actor.create({name:"P7A · 隐藏样本",type:"npc",ownership:{default:2},system:{secret:true}});
  await Item.create({type:"gear",name:"P7A · GM 密件",ownership:{default:0}});
  const s=await Scene.create({name:sceneName,width:1600,height:1200,grid:{type:1,size:100,units:"ft",distance:5},
    tokenVision:false,ownership:{default:2}});
  const tokens=[];
  for(const [actor,x,name,link,secret] of [[a,500,title,true,false],[n,600,"P7A · 紫卫",false,false],
    [n,700,"P7A · 红卫",false,false],[hidden,800,"P7A · 暗卫",false,true]]){
    tokens.push((await actor.getTokenDocument({x,y:500,name,actorLink:link,hidden:secret,disposition:link?1:-1})).toObject());
  }
  const ts=await s.createEmbeddedDocuments("Token",tokens);
  await ts[1].actor.update({"system.hp.value":12});
  await ts[2].actor.update({"system.hp.value":24});
  const c=await Combat.create({scene:s.id,active:false});
  await c.createEmbeddedDocuments("Combatant",ts.slice(0,3).map((t,i)=>({actorId:t.actorId,tokenId:t.id,sceneId:s.id,initiative:21-i*3})));
  await c.setFlag(k,"turnTracker",foundry.utils.randomID());
  await game.settings.set(k,"settlement","chat");
  await s.activate();await until(()=>canvas.ready && canvas.scene===s,"canvas");
  await c.activate();await ui.combat.initialize({combat:c});
  check(a.isOwner && a.testUserPermission(player,"OWNER") && n.system.hp.value===31 && ts[1].actor.system.hp.value===12 &&
    ts[2].actor.system.hp.value===24 && a.system.spellSlots["bard-3"]?.capacity>0 && !c.started,"preflight");
  return {pc:a.id,scene:s.id,combat:c.id,ids:ts.map(t=>t.id),hp:ts.map(t=>t.actor.system.hp.value),packs:packs.map(p=>p.index.size)};
}
export const samples=["race-human","class-bard","trait-reactionary","trait-deft-dodger","trait-metamagic-master",
  "skill-perform-dance","skill-craft-alchemy","skill-profession-cook","skill-knowledgeArcana",
  "improvedInitiative","gear-leather","gear-backpack","gear-club","gear-pearl-one","haste"];
export async function drop(id,duplicate=false){
  const a=pc(),p=game.packs.get(`${k}.${id==="haste"?"spells":"content"}`);
  if(!a.sheet.rendered)await a.sheet.render({force:true});
  const i=(await p.getDocuments()).find(i=>i.system.contentId===id);
  const root=await until(()=>a.sheet.element.querySelector(".reborn-card"),"card");
  const before=a.items.size;
  const dt=new DataTransfer();
  dt.setData("text/plain",JSON.stringify({type:"Item",uuid:i.uuid}));
  root.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true}));
  if(!duplicate)await until(()=>a.items.size===before+1,id);
  await wait(430);
  check(a.items.size===before+Number(!duplicate) && a.items.some(x=>x.system.contentId===id),id);
}
export async function control(id,action){
  const a=pc();
  if(!a.sheet.rendered)await a.sheet.render({force:true});
  const root=await until(()=>a.sheet.element.querySelector("[data-catalog-panel]"),"character panel");
  root.open=true;
  await click(root.querySelector(`[data-content-id="${id}"] [data-reborn="${action}"]`));
}
export async function preview(file,code="cn"){
  const url=`/systems/${k}/${file}`;
  const blob=await (await fetch(url)).blob();
  const transfer=new DataTransfer();
  transfer.items.add(new File([blob],file));
  await click(document.querySelector("[data-reborn=translate]"));
  const input=dialog().querySelector("[name=archive]");
  input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));
  await ok({language:code});
  await until(()=>dialog()?.querySelector(".reborn-locale-gaps"),"preview");
  const d=dialog(),text=d.textContent;
  return {heading:text.trim().slice(0,295),rows:d.querySelectorAll(".reborn-locale-gaps li").length};
}
export async function language(language){
  await click(document.querySelector("[data-reborn=language]"));await ok({language});
  return game.settings.get(k,"contentLanguage");
}
